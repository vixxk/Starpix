import React, { useState } from 'react';
import ModalPortal from './ModalPortal';
import { printDocument } from '../utils/print';
import { BRAND } from '../config/brand';
import {
  Receipt,
  Printer,
  X,
  CheckCircle,
  Clock,
  XCircle,
  Crown,
  Sparkle,
  Fingerprint,
  DeviceMobile,
  UserCircle,
} from '@phosphor-icons/react';

const inr = (n) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatDate = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export function formatProvider(provider) {
  const key = String(provider || '').trim().toLowerCase();
  if (key === 'google_play' || key === 'play') return 'Google Play';
  if (key === 'apple' || key === 'app_store' || key === 'apple_iap') return 'Apple App Store';
  if (key === 'development' || key === 'dev' || key === 'mock') return 'Development / Sandbox';
  if (key === 'admin') return 'Admin Grant';
  if (key === 'razorpay') return 'Razorpay';
  if (key === 'upi') return 'UPI';
  return provider ? String(provider).replace(/_/g, ' ') : 'Google Play';
}

export function formatDisplayPhone(rawPhone, countryCode = '+91') {
  if (!rawPhone) return '—';
  const clean = String(rawPhone).trim();
  if (!clean) return '—';
  if (clean.startsWith('+')) return clean;
  return `${countryCode || '+91'} ${clean}`;
}

export function resolveInvoiceMeta(purchase) {
  const productId = String(purchase?.productId || '').trim();
  const type = String(purchase?.purchaseType || '').trim().toLowerCase();
  const isCreditPack =
    type === 'ai_credits_pack' || /^credits_/i.test(productId);
  const isVipSub =
    type === 'vip_subscription' ||
    /^vip_/i.test(productId) ||
    productId === 'starpix_vip_unlock' ||
    productId === 'statuspix_vip_unlock';

  if (isCreditPack) {
    const title = purchase?.planName || 'AI Credits Pack';
    const parts = ['AI Credits Pack'];
    if (purchase?.planId) parts.push(`${purchase.planId} pack`);
    if (productId) parts.push(productId);
    return {
      category: 'credits',
      headerSub: 'AI Credits Pack',
      itemTitle: title,
      itemSub: parts.join(' · '),
      freeLabel: 'COMPLIMENTARY CREDITS · NO CHARGE',
      showAssetPreview: false,
      assetUrl: null,
    };
  }

  if (isVipSub || !purchase?.templateId) {
    const title = purchase?.planName || 'VIP Subscription Pass';
    const parts = ['VIP Subscription Plan'];
    if (purchase?.planId) parts.push(`${purchase.planId} pass`);
    if (productId) parts.push(productId);
    return {
      category: 'vip',
      headerSub: 'VIP Subscription',
      itemTitle: title,
      itemSub: parts.join(' · '),
      freeLabel: 'COMPLIMENTARY VIP · NO CHARGE',
      showAssetPreview: false,
      assetUrl: null,
    };
  }

  const tpl = purchase?.templateId;
  const tplAccessLabel =
    {
      free: 'Free Template',
      premium: 'Premium Template',
      paid: 'Paid Template',
      vip: 'VIP Template',
    }[tpl?.accessType] || 'Legacy Template Purchase';
  const parts = [tplAccessLabel];
  if (productId) parts.push(productId);
  const assetUrl =
    purchase?.finalAssetUrl || tpl?.thumbnail || tpl?.previewAsset || tpl?.mainMedia || null;

  return {
    category: 'template',
    headerSub: 'Digital Template',
    itemTitle: tpl?.name || purchase?.planName || 'Status Template',
    itemSub: parts.join(' · '),
    freeLabel: 'FREE ITEM · NO CHARGE',
    showAssetPreview: Boolean(assetUrl),
    assetUrl,
  };
}

function StatusStamp({ status }) {
  if (status === 'successful') {
    return (
      <span className="inline-flex items-center gap-1.5 bg-emerald-100 text-emerald-900 border-2 border-emerald-700 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider">
        <CheckCircle className="w-3 h-3" weight="fill" /> Successful
      </span>
    );
  }
  if (status === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 bg-amber-100 text-amber-900 border-2 border-amber-600 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider">
        <Clock className="w-3 h-3" weight="fill" /> Pending
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 bg-red-100 text-red-800 border-2 border-red-600 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider">
      <XCircle className="w-3 h-3" weight="fill" /> Failed
    </span>
  );
}

function InvoiceDocumentContent({ purchase, isPrintArea = false }) {
  const amount = Math.max(0, Number(purchase?.amount) || 0);
  const taxable = Math.round((amount / 1.18) * 100) / 100;
  const gst = Math.round((amount - taxable) * 100) / 100;
  const cgst = Math.round((gst / 2) * 100) / 100;
  const sgst = Math.round((gst - cgst) * 100) / 100;

  const meta = resolveInvoiceMeta(purchase);
  const txId = purchase?.transactionId || '—';
  const orderId = purchase?.orderId && purchase.orderId !== purchase.transactionId ? purchase.orderId : null;
  const invoiceNo = `INV/${purchase?.orderId || purchase?.transactionId || '—'}`;
  const userObj = typeof purchase?.userId === 'object' && purchase?.userId !== null ? purchase.userId : null;
  const displayPhone = formatDisplayPhone(userObj?.phoneNumber, userObj?.countryCode);
  const userEmail = userObj?.email || '';
  const uid = userObj?._id || (typeof purchase?.userId === 'string' ? purchase.userId : '—');
  const issuedAt = purchase?.createdAt || Date.now();
  const providerLabel = formatProvider(purchase?.paymentProvider);
  const currency = purchase?.currency || 'INR';
  const status = purchase?.status || 'successful';

  return (
    <div id={isPrintArea ? 'invoice-print-area' : undefined} className="bg-white text-ink">
      {/* Masthead */}
      <div className="invoice-ink-slab break-inside-avoid bg-ink text-paper-50 px-[5vw] py-[4vw] sm:px-7 sm:py-5 flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink">
        <div className="flex items-center gap-[3vw] sm:gap-3 min-w-0">
          <div className="w-[11vw] h-[11vw] max-w-11 max-h-11 min-w-10 min-h-10 sm:w-11 sm:h-11 bg-flame-500 border-2 border-paper-100 flex items-center justify-center shrink-0">
            {meta.category === 'credits' ? (
              <Sparkle className="w-5 h-5 text-ink" weight="fill" />
            ) : (
              <Crown className="w-5 h-5 text-ink" weight="fill" />
            )}
          </div>
          <div className="min-w-0">
            <h4 className="display text-[clamp(18px,6vw,24px)] sm:text-2xl text-white leading-none tracking-wide">{BRAND.upper}</h4>
            <p className="font-mono text-[clamp(8px,2.4vw,9px)] sm:text-[9px] text-flame-400 font-bold tracking-[0.22em] uppercase mt-1">
              Digital Status Platform
            </p>
          </div>
        </div>
        <div className="text-right min-w-0">
          <p className="display text-[clamp(20px,7vw,30px)] sm:text-3xl text-white tracking-wide">TAX INVOICE</p>
          <p className="font-mono text-[10px] text-paper-100/80 uppercase tracking-widest mt-1">
            {meta.headerSub}
          </p>
        </div>
      </div>

      {/* Meta grid */}
      <div className="px-[5vw] py-[5vw] sm:px-7 sm:py-6 grid grid-cols-2 gap-[4vw] sm:gap-6 border-b-2 border-ink/15 break-inside-avoid grid-meta-billed [&>*]:min-w-0">
        {/* Billed by */}
        <div>
          <p className="label !text-ink/60 mb-2">Billed By</p>
          <p className="font-bold text-ink text-sm">{BRAND.digitalMediaName}</p>
          <p className="text-xs text-ink-mute mt-1">Mobile Status &amp; AI Creative Platform</p>
          <p className="text-xs text-ink-mute">{BRAND.supportEmail}</p>
        </div>

        {/* Billed to */}
        <div>
          <p className="label !text-ink/60 mb-2 flex items-center gap-1.5">
            <UserCircle className="w-3.5 h-3.5" /> Billed To
          </p>
          <p className="font-bold text-ink text-sm">{userObj?.name || BRAND.defaultUserName}</p>
          <p className="font-mono text-xs text-ink-mute mt-1">{displayPhone}</p>
          {userEmail && <p className="text-xs text-ink-mute mt-0.5 break-all">{userEmail}</p>}
          <p className="font-mono text-[10px] text-ink-mute mt-0.5 break-all">UID · {uid}</p>
        </div>

        {/* Invoice meta */}
        <div className="col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-[3vw] sm:gap-4 pt-1 grid-meta-info [&>*]:min-w-0">
          <div className="min-w-0">
            <p className="label !text-ink/60 mb-1">Invoice No.</p>
            <p className="font-mono text-xs font-bold text-ink break-all">{invoiceNo}</p>
          </div>
          <div className="min-w-0">
            <p className="label !text-ink/60 mb-1">Issue Date</p>
            <p className="font-mono text-xs font-semibold text-ink-soft">{formatDate(issuedAt)}</p>
          </div>
          <div className="min-w-0">
            <p className="label !text-ink/60 mb-1">{orderId ? 'Order ID' : 'Transaction ID'}</p>
            <p className="font-mono text-xs font-bold text-ink break-all">{orderId || txId}</p>
          </div>
          <div>
            <p className="label !text-ink/60 mb-1">Status</p>
            <StatusStamp status={status} />
          </div>
        </div>
      </div>

      {/* Item line */}
      <div className="px-[5vw] py-[5vw] sm:px-7 sm:py-6 min-w-0">
        <p className="label !text-ink/60 mb-3">Item Details</p>
        <table className="w-full text-[clamp(12px,3.6vw,14px)] sm:text-sm border-collapse">
          <thead>
            <tr>
              <th className="text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink bg-paper-100 px-[2.5vw] py-[2.2vw] sm:px-3 sm:py-2.5 border-2 border-ink">
                Description
              </th>
              <th className="text-center font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink bg-paper-100 px-[2.5vw] py-[2.2vw] sm:px-3 sm:py-2.5 border-2 border-ink w-[13vw] sm:w-16">
                Qty
              </th>
              <th className="text-right font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink bg-paper-100 px-[2.5vw] py-[2.2vw] sm:px-3 sm:py-2.5 border-2 border-ink w-[21vw] sm:w-32">
                Rate
              </th>
              <th className="text-right font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink bg-paper-100 px-[2.5vw] py-[2.2vw] sm:px-3 sm:py-2.5 border-2 border-ink w-[21vw] sm:w-32">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="px-[2.5vw] py-3 sm:px-3 border-2 border-ink/20">
                <p className="font-semibold text-ink">{meta.itemTitle}</p>
                <p className="text-[11px] text-ink-mute mt-0.5 break-all">{meta.itemSub}</p>
              </td>
              <td className="text-center px-[2.5vw] py-3 sm:px-3 border-2 border-ink/20 font-bold text-ink">1</td>
              <td className="text-right px-[2.5vw] py-3 sm:px-3 border-2 border-ink/20 font-semibold text-ink tabular-nums whitespace-nowrap">
                {inr(amount > 0 ? taxable : 0)}
              </td>
              <td className="text-right px-[2.5vw] py-3 sm:px-3 border-2 border-ink/20 font-semibold text-ink tabular-nums whitespace-nowrap">
                {inr(amount > 0 ? taxable : 0)}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Preview block only for legacy template purchases that actually carry a real asset */}
        {amount > 0 && meta.showAssetPreview && meta.assetUrl && (
          <div className="mt-4 p-[3vw] sm:p-3 bg-paper-50 border-2 border-ink rounded-[2px] flex items-center gap-[3vw] sm:gap-3.5 min-w-0">
            <div className="w-[13vw] max-w-14 min-w-11 sm:w-14 aspect-[9/14] bg-ink border-2 border-ink overflow-hidden shrink-0 flex items-center justify-center">
              <img
                src={meta.assetUrl}
                alt={meta.itemTitle}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0">
              <span className="inline-block px-1.5 py-0.5 bg-flame-500 text-ink font-mono text-[9px] font-bold uppercase tracking-wider border border-ink">
                Digital Template Asset
              </span>
              <p className="font-bold text-ink text-xs truncate mt-1">{meta.itemTitle}</p>
              <p className="text-[10px] text-ink-mute font-mono truncate mt-0.5">
                Ref: {txId}
              </p>
            </div>
          </div>
        )}

        {/* Totals */}
        <div className="flex justify-end mt-5">
          <div className="w-full max-w-72 sm:w-72 space-y-2 text-sm break-inside-avoid totals-box">
            {amount > 0 ? (
              <>
                <div className="flex items-center justify-between text-ink-soft">
                  <span className="text-xs font-medium">Taxable Value</span>
                  <span className="font-semibold tabular-nums">{inr(taxable)}</span>
                </div>
                <div className="flex items-center justify-between text-ink-soft">
                  <span className="text-xs font-medium">CGST @ 9%</span>
                  <span className="font-semibold tabular-nums">{inr(cgst)}</span>
                </div>
                <div className="flex items-center justify-between text-ink-soft">
                  <span className="text-xs font-medium">SGST @ 9%</span>
                  <span className="font-semibold tabular-nums">{inr(sgst)}</span>
                </div>
                <div className="flex items-center justify-between !bg-ink !text-white px-4 py-3 border-2 border-ink mt-1">
                  <span className="font-bold text-sm tracking-wide !text-white uppercase">
                    {status === 'successful' ? 'Total Paid' : 'Order Total'}
                  </span>
                  <span className="font-mono text-lg font-bold tracking-wide !text-white tabular-nums">{inr(amount)}</span>
                </div>
                <p className="text-[10px] text-ink-mute text-right pt-0.5">
                  Inclusive of 18% GST · {currency}
                </p>
              </>
            ) : (
              <div className="flex items-center justify-center bg-emerald-100 text-emerald-900 border-2 border-emerald-700 px-4 py-3">
                <span className="display text-xs tracking-wide text-center">{meta.freeLabel}</span>
              </div>
            )}
          </div>
        </div>

        {/* Payment trail */}
        <div className="mt-6 pt-4 border-t-2 border-ink/15 grid grid-cols-2 sm:grid-cols-4 gap-[3vw] sm:gap-4 grid-trail [&>*]:min-w-0">
          <div>
            <p className="label !text-ink/60 mb-1">Provider</p>
            <p className="text-xs font-semibold text-ink-soft">{providerLabel}</p>
          </div>
          <div>
            <p className="label !text-ink/60 mb-1">Payment Status</p>
            <p className="font-mono text-xs font-semibold text-ink-soft capitalize">{status}</p>
          </div>
          <div className="col-span-2">
            <p className="label !text-ink/60 mb-1 flex items-center gap-1.5">
              <Fingerprint className="w-3 h-3" /> Transaction Ref
            </p>
            <p className="font-mono text-xs font-semibold text-ink-soft break-all">{txId}</p>
            {orderId && (
              <p className="font-mono text-[10px] text-ink-mute break-all mt-0.5">
                Order: {orderId}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="px-[5vw] py-[4vw] sm:px-7 sm:py-5 bg-paper-50 border-t-2 border-ink flex flex-wrap items-center justify-between gap-3">
        <p className="text-[10px] text-ink-mute">
          This is a computer-generated invoice for the {BRAND.name} digital status platform.
        </p>
        <p className="text-[10px] text-ink-mute shrink-0 flex items-center gap-1">
          <DeviceMobile className="w-3 h-3" /> Generated {formatDate(Date.now())}
        </p>
      </div>
    </div>
  );
}

export default function InvoiceModal({ purchase, onClose }) {
  const [copied, setCopied] = useState(false);

  const copyId = () => {
    const ref = purchase?.transactionId || purchase?.orderId;
    if (!ref) return;
    navigator.clipboard?.writeText(ref).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };

  const handlePrint = () => printDocument();

  return (
    <ModalPortal>
      {/* Desktop Viewport Modal Overlay (Screen-only; print:hidden prevents duplication) */}
      <div
        className="fixed inset-0 z-[120] bg-ink/70 flex items-center justify-center p-[2.5vw] sm:p-4 overflow-y-auto print:hidden"
        onClick={onClose}
      >
        <div
          id="invoice-modal-card"
          className="modal-card max-w-3xl max-lg:max-h-[95dvh]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Toolbar */}
          <div className="px-[4.5vw] py-[3.5vw] sm:px-6 sm:py-4 border-b-2 border-ink flex flex-wrap items-center justify-between gap-3 bg-ink shrink-0">
            <h3 className="display text-[clamp(16px,4.8vw,18px)] sm:text-lg text-paper-50 flex items-center gap-2.5 min-w-0">
              <Receipt className="w-5 h-5 text-flame-400 shrink-0" weight="duotone" /> Tax Invoice
            </h3>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className="btn-primary !py-2 !px-4 !text-xs whitespace-nowrap"
              >
                <Printer className="w-4 h-4" weight="bold" /> Print Invoice
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close invoice"
                className="p-[2.4vw] sm:p-2 text-paper-100 hover:text-white hover:bg-paper-100/10 rounded-[2px] transition-colors shrink-0"
              >
                <X className="w-5 h-5" weight="bold" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto min-h-0 min-w-0">
            <InvoiceDocumentContent purchase={purchase} isPrintArea={false} />
          </div>

          {/* Quick actions toolbar */}
          <div className="px-[4.5vw] py-[3vw] sm:px-6 sm:py-3.5 border-t-2 border-ink bg-paper-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={copyId}
              className="link-chip !text-[11px]"
            >
              {copied ? '✓ Transaction ID copied' : 'Copy transaction ID'}
            </button>
            <p className="text-[10px] font-mono text-ink-mute">
              Tip · use <span className="font-bold">Print</span> to save as PDF
            </p>
          </div>
        </div>
      </div>

      {/* Single Unified Print Container */}
      <div className="fixed top-0 -left-[9999px] w-[768px] bg-white pointer-events-none print:static print:left-auto print:top-auto print:w-full print:pointer-events-auto">
        <InvoiceDocumentContent purchase={purchase} isPrintArea={true} />
      </div>
    </ModalPortal>
  );
}
