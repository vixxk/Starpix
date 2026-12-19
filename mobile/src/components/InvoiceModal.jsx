import React, { useEffect, useState } from 'react';
import { View, Text, Modal, StyleSheet, ScrollView, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import { BRUTAL, FONTS, COLORS } from '../constants/colors';
import { fontScale, wp, hp } from '../utils/responsive';
import { hapticImpact, hapticTap } from '../utils/haptics';
import PressableScale from './PressableScale';
import BrutalCard from './BrutalCard';
import ConfirmModal from './ConfirmModal';
import { useTranslation } from 'react-i18next';
import { BRAND } from '../constants/brand';

import {
  inr,
  fmtDate,
  generateInvoiceHtml,
  styles,
} from '../modules/invoice';

function StatusStamp({ status }) {
  const map = {
    successful: { bg: '#DCFCE7', border: '#15803D', fg: '#14532D', label: 'Successful', icon: 'checkmark-circle' },
    pending: { bg: '#FEF3C7', border: '#D97706', fg: '#78350F', label: 'Pending', icon: 'time' },
    failed: { bg: '#FEE2E2', border: '#DC2626', fg: '#7F1D1D', label: 'Failed', icon: 'close-circle' },
  };
  const s = map[status] || map.successful;
  return (
    <View style={[styles.statusStamp, { backgroundColor: s.bg, borderColor: s.border }]}>
      <Ionicons name={s.icon} size={11} color={s.fg} />
      <Text style={[styles.statusStampText, { color: s.fg }]}>{s.label}</Text>
    </View>
  );
}

/**
 * Brutalist invoice for a user's own purchase — mirrors the admin invoice
 * and the app's auth-splash styling (bone paper, ink slabs, flame accents).
 */
export default function InvoiceModal({ visible, purchase, user, onClose }) {
  const { t } = useTranslation();
  const [alertInfo, setAlertInfo] = useState(null);

  useEffect(() => {
    if (visible) hapticImpact();
  }, [visible]);

  const amount = Math.max(0, Number(purchase?.amount) || 0);
  const taxable = Math.round((amount / 1.18) * 100) / 100;
  const gst = Math.round((amount - taxable) * 100) / 100;
  const cgst = Math.round((gst / 2) * 100) / 100;
  const sgst = Math.round((gst - cgst) * 100) / 100;

  const productId = String(purchase?.productId || '').trim();
  const purchaseType = String(purchase?.purchaseType || '').trim().toLowerCase();
  const isCreditPack = purchaseType === 'ai_credits_pack' || /^credits_/i.test(productId);
  const isVipSub =
    purchaseType === 'vip_subscription' ||
    /^vip_/i.test(productId) ||
    productId === 'starpix_vip_unlock' ||
    productId === 'statuspix_vip_unlock';

  const template = purchase?.templateId;
  const headerSub = isCreditPack
    ? 'AI CREDITS PACK'
    : isVipSub || !template
    ? 'VIP SUBSCRIPTION'
    : 'DIGITAL TEMPLATE';
  const itemTitle = isCreditPack
    ? purchase?.planName || 'AI Credits Pack'
    : isVipSub || !template
    ? purchase?.planName || 'VIP Subscription Pass'
    : template?.name || purchase?.planName || 'Status Template';
  const itemSub = isCreditPack
    ? ['AI Credits Pack', purchase?.planId ? `${purchase.planId} pack` : '', productId].filter(Boolean).join(' · ')
    : isVipSub || !template
    ? ['VIP Subscription Plan', purchase?.planId ? `${purchase.planId} pass` : '', productId].filter(Boolean).join(' · ')
    : [template?.accessType || 'Template', productId].filter(Boolean).join(' · ');
  const freeLabel = isCreditPack
    ? 'COMPLIMENTARY CREDITS · NO CHARGE'
    : isVipSub || !template
    ? 'COMPLIMENTARY VIP · NO CHARGE'
    : 'FREE ITEM · NO CHARGE';
  const assetUrl =
    !isCreditPack && !isVipSub && template
      ? purchase?.finalAssetUrl || template?.thumbnail || template?.previewAsset || template?.mainMedia || null
      : null;

  const formatProviderLabel = (provider) => {
    const k = String(provider || '').trim().toLowerCase();
    if (k === 'google_play' || k === 'play') return 'Google Play';
    if (k === 'apple' || k === 'app_store' || k === 'apple_iap') return 'Apple App Store';
    if (k === 'development' || k === 'dev' || k === 'mock') return 'Development / Sandbox';
    if (k === 'admin') return 'Admin Grant';
    if (k === 'razorpay') return 'Razorpay';
    if (k === 'upi') return 'UPI';
    return provider ? String(provider).replace(/_/g, ' ') : 'Google Play';
  };

  const transactionId = purchase?.transactionId || '—';
  const orderId = purchase?.orderId && purchase.orderId !== purchase.transactionId ? purchase.orderId : null;
  const invoiceNo = `INV/${purchase?.orderId || transactionId}`;
  const rawPhone = user?.phoneNumber || (typeof purchase?.userId === 'object' ? purchase?.userId?.phoneNumber : null) || '—';
  const countryCode = user?.countryCode || '+91';
  const userEmail = user?.email || (typeof purchase?.userId === 'object' ? purchase?.userId?.email : '') || '';
  const providerLabel = formatProviderLabel(purchase?.paymentProvider);

  let displayPhone = rawPhone;
  if (displayPhone !== '—' && !displayPhone.startsWith('+')) {
    displayPhone = `${countryCode} ${displayPhone}`;
  }

  const userId = user?._id || (typeof purchase?.userId === 'object' ? purchase?.userId?._id : purchase?.userId) || '—';

  const handleDownloadInvoice = async () => {
    try {
      hapticTap();
      
      const htmlContent = generateInvoiceHtml({
        user,
        purchase,
        template,
        templateName: itemTitle,
        headerSub,
        itemSub,
        providerLabel,
        orderId,
        assetUrl,
        freeLabel,
        userEmail,
        transactionId,
        invoiceNo,
        displayPhone,
        userId,
        amount,
        taxable,
        cgst,
        sgst,
      });
      const { uri } = await Print.printToFileAsync({ html: htmlContent });

      const pdfFileName = `Invoice_${transactionId.replace(/[^a-zA-Z0-9]/g, '_').slice(-12)}.pdf`;
      const pdfFileUri = `${FileSystem.documentDirectory}${pdfFileName}`;
      
      await FileSystem.copyAsync({ from: uri, to: pdfFileUri });

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(pdfFileUri, {
          mimeType: 'application/pdf',
          UTI: 'com.adobe.pdf',
          dialogTitle: `Tax Invoice PDF ${invoiceNo}`,
        });
      } else {
        setAlertInfo({
          title: 'Invoice PDF Saved',
          message: `Tax invoice PDF saved to app documents: ${pdfFileName}`,
          icon: 'document-text-outline',
          iconColor: COLORS.orange,
        });
      }
    } catch (err) {
      console.error('Invoice download error:', err);
      setAlertInfo({
        title: 'Unable to Generate Invoice PDF',
        message: 'Could not generate or share the tax invoice PDF on this device. Please try again.',
        icon: 'alert-circle-outline',
        iconColor: COLORS.orange,
      });
    }
  };

  const Row = ({ label, value, strong }) => (
    <View style={styles.metaRow}>
      <Text style={styles.metaLabel}>{label}</Text>
      <Text style={[styles.metaValue, strong && styles.metaValueStrong]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaView style={styles.backdrop} edges={['top', 'bottom']}>
        <BrutalCard style={styles.sheet} offset={wp(0.022)} contentStyle={styles.sheetFace}>

          {/* Ink toolbar */}
          <View style={styles.toolbar}>
            <View style={styles.flameCorner} pointerEvents="none" />
            <Text style={styles.toolbarTitle}>TAX INVOICE</Text>
            <PressableScale onPress={onClose} scaleTo={0.9} haptic="tap" style={styles.closeBtn} contentStyle={styles.closeContent}>
              <Ionicons name="close" size={20} color={BRUTAL.paper} />
            </PressableScale>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            {/* Masthead */}
            <View style={styles.masthead}>
              <View style={styles.brandRow}>
                <View style={styles.brandBadge}>
                  <Text style={styles.brandBadgeLetter}>S</Text>
                </View>
                <View>
                  <Text style={styles.brandName}>{BRAND.upper}</Text>
                  <Text style={styles.brandSub}>DIGITAL STATUS PLATFORM</Text>
                </View>
              </View>
              <View style={styles.invoiceTag}>
                <Text style={styles.invoiceTagText}>INVOICE</Text>
                <Text style={styles.invoiceTagSub}>{headerSub}</Text>
              </View>
            </View>

            {/* Billed blocks */}
            <View style={styles.metaGrid}>
              <View style={styles.billedCol}>
                <Text style={styles.sectionLabel}>BILLED BY</Text>
                <Text style={styles.metaTitle}>{BRAND.digitalMediaName}</Text>
                <Text style={styles.metaSmall}>Mobile Status Platform</Text>
                <Text style={styles.metaSmall}>{BRAND.supportEmail}</Text>
              </View>
              <View style={styles.billedCol}>
                <Text style={styles.sectionLabel}>BILLED TO</Text>
                <Text style={styles.metaTitle}>{user?.name || BRAND.defaultUserName}</Text>
                <Text style={styles.metaSmallMono}>
                  {displayPhone}
                </Text>
                {userEmail ? (
                  <Text style={styles.metaSmall} numberOfLines={1}>{userEmail}</Text>
                ) : null}
              </View>
            </View>

            {/* Dedicated UID Pill (full width, never truncated) */}
            <View style={styles.uidBox}>
              <Text style={styles.uidLabel}>USER ID (UID)</Text>
              <Text style={styles.uidValue} numberOfLines={1} selectable>
                {userId}
              </Text>
            </View>

            {/* Invoice meta */}
            <View style={styles.invoiceMetaRow}>
              <Row label="INVOICE NO." value={invoiceNo} strong />
              <Row label="ISSUE DATE" value={fmtDate(purchase?.createdAt)} />
              <Row label="STATUS" value={<StatusStamp status={purchase?.status || 'successful'} />} />
            </View>

            {/* Item line */}
            <Text style={styles.sectionLabel}>ITEM DETAILS</Text>
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderCell, styles.cellDesc]}>Description</Text>
              <Text style={[styles.tableHeaderCell, styles.cellQty]}>Qty</Text>
              <Text style={[styles.tableHeaderCell, styles.cellAmt]}>Amount</Text>
            </View>
            <View style={styles.tableRow}>
              <View style={[styles.cellDesc]}>
                <Text style={styles.itemName} numberOfLines={1}>{itemTitle}</Text>
                <Text style={styles.itemSub} numberOfLines={2}>
                  {itemSub}
                </Text>
              </View>
              <Text style={[styles.cellQty, styles.itemQty]}>1</Text>
              <Text style={[styles.cellAmt, styles.itemAmt]}>{inr(amount > 0 ? taxable : 0)}</Text>
            </View>

            {/* Asset preview only for legacy template purchases that have a real asset */}
            {amount > 0 && assetUrl && (
              <View style={styles.aiAssetCard}>
                <Image
                  source={{ uri: assetUrl }}
                  style={styles.aiAssetThumb}
                  resizeMode="cover"
                />
                <View style={styles.aiAssetInfo}>
                  <View style={styles.aiAssetBadge}>
                    <Text style={styles.aiAssetBadgeText}>DIGITAL TEMPLATE ASSET</Text>
                  </View>
                  <Text style={styles.aiAssetTitle} numberOfLines={1}>{itemTitle}</Text>
                  <Text style={styles.aiAssetSub} numberOfLines={1}>Ref: {transactionId}</Text>
                </View>
              </View>
            )}

            {/* Totals */}
            <View style={styles.totalsBlock}>
              {amount > 0 ? (
                <>
                  <Row label="TAXABLE VALUE" value={inr(taxable)} />
                  <Row label="CGST @ 9%" value={inr(cgst)} />
                  <Row label="SGST @ 9%" value={inr(sgst)} />
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>{purchase?.status === 'successful' ? 'TOTAL PAID' : 'ORDER TOTAL'}</Text>
                    <Text style={styles.totalValue}>{inr(amount)}</Text>
                  </View>
                  <Text style={styles.taxNote}>Inclusive of 18% GST · {purchase?.currency || 'INR'}</Text>
                </>
              ) : (
                <View style={styles.freeStamp}>
                  <Ionicons name="gift" size={14} color="#14532D" />
                  <Text style={styles.freeStampText}>{freeLabel}</Text>
                </View>
              )}
            </View>

            {/* Payment trail */}
            <View style={styles.trailRow}>
              <Row label="PROVIDER" value={providerLabel} />
              <Row label="PAYMENT" value={purchase?.status || 'successful'} />
              <View style={styles.trailRef}>
                <Text style={styles.metaLabel}>TRANSACTION REF</Text>
                <Text style={styles.metaValueMono} numberOfLines={2}>{transactionId}</Text>
                {orderId ? (
                  <Text style={styles.metaSmallMono} numberOfLines={1}>Order: {orderId}</Text>
                ) : null}
              </View>
            </View>

            {/* Footer */}
            <View style={styles.footer}>
              <Text style={styles.footerText}>
                This is a computer-generated invoice for the {BRAND.name} digital status platform.
              </Text>
              <Text style={styles.footerText}>
                Generated {fmtDate(new Date().toISOString())}
              </Text>
            </View>

            {/* Actions */}
            <View style={styles.buttonRow}>
              <PressableScale
                onPress={handleDownloadInvoice}
                scaleTo={0.96}
                style={styles.downloadBtn}
                contentStyle={styles.downloadContent}
              >
                <Ionicons name="download-outline" size={16} color={BRUTAL.paper} />
                <Text style={styles.downloadBtnText}>{t('download')}</Text>
              </PressableScale>

              <PressableScale
                onPress={() => {
                  hapticTap();
                  onClose();
                }}
                scaleTo={0.96}
                style={styles.doneBtn}
                contentStyle={styles.doneContent}
              >
                <Ionicons name="checkmark" size={16} color={BRUTAL.ink} />
                <Text style={styles.doneBtnText}>{t('got_it')}</Text>
              </PressableScale>
            </View>
          </ScrollView>
        </BrutalCard>
      </SafeAreaView>

      {/* Themed Alert Modal matching Logout confirmation design */}
      <ConfirmModal
        visible={!!alertInfo}
        title={alertInfo?.title || t('invoice')}
        message={alertInfo?.message || ''}
        icon={alertInfo?.icon || 'alert-circle-outline'}
        iconColor={alertInfo?.iconColor || COLORS.orange}
        confirmText={t('got_it')}
        hideCancel
        onConfirm={() => setAlertInfo(null)}
      />
    </Modal>
  );
}

