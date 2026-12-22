import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  Image,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  BackHandler,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';

import { removeBackground, getCachedCutout } from '../src/services/selfieSegmentation';
import { STORAGE_KEYS, getStorageItemWithFallback } from '../src/constants/brand';

import AppBackground from '../src/components/AppBackground';
import PressableScale from '../src/components/PressableScale';
import BackButton from '../src/components/BackButton';
import Toast from '../src/components/Toast';
import ConfirmModal from '../src/components/ConfirmModal';
import { COLORS, FONTS, BRUTAL } from '../src/constants/colors';
import { SCREEN_PAD, CARD_SHADOW, hp, wp, fontScale } from '../src/utils/responsive';
import { useAuthStore } from '../src/store/useAuthStore';
import { useCreationStore } from '../src/store/useCreationStore';
import { resolveMediaUrl } from '../src/utils/media';
import { uploadUserMedia } from '../src/utils/upload';
import { checkHasActiveSubscription } from '../src/utils/subscription';
import { hapticTap, hapticImpact } from '../src/utils/haptics';

export default function EditProfileScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const router = useRouter();
  const { isFirstTime } = useLocalSearchParams();
  const isNewUserFirstTime = isFirstTime === 'true' || isFirstTime === true;

  const { user, updateUserProfile } = useAuthStore();
  const defaultUserPhotoUri = useCreationStore((s) => s.defaultUserPhotoUri);
  const defaultUserNameText = useCreationStore((s) => s.defaultUserNameText);
  const setDefaultUserPhotoUri = useCreationStore((s) => s.setDefaultUserPhotoUri);
  const setDefaultUserNameText = useCreationStore((s) => s.setDefaultUserNameText);
  const setUserPhotoUri = useCreationStore((s) => s.setUserPhotoUri);
  const setUserNameText = useCreationStore((s) => s.setUserNameText);

  const userHasPhoto = Boolean(user?.profilePhoto && user.profilePhoto.trim() !== '');
  const activeInitialPhoto = userHasPhoto ? user.profilePhoto.trim() : null;

  const [initialPhotoUri, setInitialPhotoUri] = useState(activeInitialPhoto);
  const [initialNameText] = useState(user?.name || defaultUserNameText || '');
  const [initialEmailText] = useState(user?.email || '');

  const [originalPhotoUri, setOriginalPhotoUri] = useState(activeInitialPhoto);
  const [cutoutPhotoUri, setCutoutPhotoUri] = useState(null);
  const [isBgRemoved, setIsBgRemoved] = useState(false);
  const [initialIsBgRemoved, setInitialIsBgRemoved] = useState(false);
  const [processingBgRemoval, setProcessingBgRemoval] = useState(false);

  const [photoUri, setPhotoUri] = useState(activeInitialPhoto);
  const [nameText, setNameText] = useState(user?.name || defaultUserNameText || '');
  const [emailText, setEmailText] = useState(user?.email || '');
  const [saving, setSaving] = useState(false);
  const [showDiscardModal, setShowDiscardModal] = useState(false);
  const [showPhotoModal, setShowPhotoModal] = useState(false);

  const [toastMessage, setToastMessage] = useState(null);
  const [toastKey, setToastKey] = useState(0);

  // Restore saved background removal preferences on mount
  useEffect(() => {
    let isMounted = true;
    const loadBgSettings = async () => {
      try {
        const currentUserPhoto = (user?.profilePhoto && user.profilePhoto.trim() !== '') ? user.profilePhoto.trim() : null;

        // If user account has no profile photo, purge any stale cache so nothing is ever revived
        if (!currentUserPhoto) {
          if (!isMounted) return;
          setOriginalPhotoUri(null);
          setCutoutPhotoUri(null);
          setPhotoUri(null);
          setInitialPhotoUri(null);
          setIsBgRemoved(false);
          setInitialIsBgRemoved(false);
          AsyncStorage.multiRemove([
            STORAGE_KEYS.ORIGINAL_PHOTO,
            STORAGE_KEYS.CUTOUT_PHOTO,
            STORAGE_KEYS.CUTOUT_SOURCE,
            STORAGE_KEYS.DEFAULT_USER_PHOTO,
            STORAGE_KEYS.BG_REMOVED_ENABLED,
          ]).catch(() => {});
          return;
        }

        const savedSource = await getStorageItemWithFallback(AsyncStorage, 'user_cutout_source');
        const savedOriginal = await getStorageItemWithFallback(AsyncStorage, 'user_original_photo');
        const savedCutout = await getStorageItemWithFallback(AsyncStorage, 'user_cutout_photo');
        const savedEnabled = await getStorageItemWithFallback(AsyncStorage, 'user_bg_removed_enabled');

        if (!isMounted) return;

        const isEnabled = savedEnabled === 'true';
        // Only use the saved cutout if it was computed for the current profile photo!
        const isCutoutValid = Boolean(
          savedCutout && (savedSource === currentUserPhoto || savedCutout === currentUserPhoto)
        );

        if (isCutoutValid && isEnabled) {
          const base = savedOriginal || currentUserPhoto;
          setOriginalPhotoUri(base);
          setCutoutPhotoUri(savedCutout);
          setIsBgRemoved(true);
          setInitialIsBgRemoved(true);
          setPhotoUri(savedCutout);
          setInitialPhotoUri(savedCutout);
        } else {
          // Latest user profile photo from backend is ALWAYS the source of truth
          setOriginalPhotoUri(currentUserPhoto);
          setCutoutPhotoUri(null);
          setIsBgRemoved(false);
          setInitialIsBgRemoved(false);
          setPhotoUri(currentUserPhoto);
          setInitialPhotoUri(currentUserPhoto);

          if (savedSource && savedSource !== currentUserPhoto) {
            AsyncStorage.multiRemove([
              STORAGE_KEYS.ORIGINAL_PHOTO,
              STORAGE_KEYS.CUTOUT_PHOTO,
              STORAGE_KEYS.CUTOUT_SOURCE,
            ]).catch(() => {});
          }
        }
      } catch (e) {
        console.warn('Error loading background removal settings:', e);
      }
    };
    loadBgSettings();
    return () => {
      isMounted = false;
    };
  }, []);

  const hasUnsavedChanges =
    photoUri !== initialPhotoUri ||
    isBgRemoved !== initialIsBgRemoved ||
    nameText.trim() !== initialNameText.trim() ||
    emailText.trim() !== initialEmailText.trim();

  const handleBackPress = () => {
    if (isNewUserFirstTime) return;
    hapticTap();
    if (hasUnsavedChanges) {
      setShowDiscardModal(true);
    } else {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(tabs)/profile');
      }
    }
  };

  const handleConfirmDiscard = () => {
    setShowDiscardModal(false);
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/profile');
    }
  };

  useEffect(() => {
    const onBackPress = () => {
      if (isNewUserFirstTime) {
        showToast(t('complete_profile_first') || 'Please set up your profile to continue');
        return true;
      }
      if (hasUnsavedChanges) {
        setShowDiscardModal(true);
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub.remove();
  }, [hasUnsavedChanges, isNewUserFirstTime]);

  const showToast = (msg) => {
    setToastMessage(msg);
    setToastKey((k) => k + 1);
  };

  // Remove Background Service (Google ML Kit / MediaPipe Selfie Segmentation)
  const handleRemoveBackgroundAction = async () => {
    hapticTap();
    const currentPhoto = photoUri || originalPhotoUri;
    if (!currentPhoto) {
      showToast(t('please_select_photo_first') || 'Please select a photo first');
      return;
    }

    if (processingBgRemoval) return;

    if (!originalPhotoUri) {
      setOriginalPhotoUri(currentPhoto);
    }

    // Check if cutout is already cached or previously computed for this photo
    const cached = cutoutPhotoUri || (await getCachedCutout(currentPhoto));
    if (cached && cached !== currentPhoto) {
      setCutoutPhotoUri(cached);
      setIsBgRemoved(true);
      setPhotoUri(cached);
      showToast(t('background_removed_success') || 'Background removed successfully!');
      hapticImpact();
      return;
    }

    setProcessingBgRemoval(true);
    try {
      const cutout = await removeBackground(currentPhoto);
      if (cutout) {
        setCutoutPhotoUri(cutout);
        setIsBgRemoved(true);
        setPhotoUri(cutout);
        showToast(t('background_removed_success') || 'Background removed successfully!');
        hapticImpact();
      }
    } catch (err) {
      console.error('Error removing background service:', err);
      showToast(t('failed_remove_background') || 'Failed to remove background');
    } finally {
      setProcessingBgRemoval(false);
    }
  };

  // Option 1: Take Photo with device camera
  const handleTakePhoto = async () => {
    setShowPhotoModal(false);
    hapticTap();
    try {
      const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
      if (!permissionResult.granted) {
        showToast(t('camera_permission_required') || 'Camera permission is required!');
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      });

      if (!result.canceled && result.assets && result.assets[0]?.uri) {
        const newUri = result.assets[0].uri;
        setOriginalPhotoUri(newUri);
        setCutoutPhotoUri(null);
        setIsBgRemoved(false);
        setPhotoUri(newUri);
        showToast(t('photo_selected') || 'Photo selected! Tap Save to apply.');
      }
    } catch (err) {
      console.error('Error taking photo:', err);
      showToast(t('failed_pick_image') || 'Failed to capture photo');
    }
  };

  // Option 2: Choose from Gallery
  const handleChooseFromGallery = async () => {
    setShowPhotoModal(false);
    hapticTap();
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        showToast(t('gallery_permission_required') || 'Gallery access permission is required!');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      });

      if (!result.canceled && result.assets && result.assets[0]?.uri) {
        const newUri = result.assets[0].uri;
        setOriginalPhotoUri(newUri);
        setCutoutPhotoUri(null);
        setIsBgRemoved(false);
        setPhotoUri(newUri);
        showToast(t('photo_selected') || 'Photo selected! Tap Save to apply.');
      }
    } catch (err) {
      console.error('Error picking photo from gallery:', err);
      showToast(t('failed_pick_image') || 'Failed to choose image from gallery');
    }
  };

  // Option 3: Remove Photo
  const handleRemovePhoto = () => {
    setShowPhotoModal(false);
    hapticTap();
    setPhotoUri(null);
    setOriginalPhotoUri(null);
    setCutoutPhotoUri(null);
    setIsBgRemoved(false);
    showToast(t('photo_cleared') || 'Photo cleared.');
  };

  const handleSave = async () => {
    hapticTap();
    setSaving(true);
    try {
      const trimmedName = nameText.trim();
      const isPhotoRemoved = !photoUri || String(photoUri).trim() === '';
      let uploadedPhotoUrl = isPhotoRemoved ? null : photoUri;

      if (
        !isPhotoRemoved &&
        photoUri &&
        (photoUri.startsWith('file://') ||
          photoUri.startsWith('content://') ||
          photoUri.startsWith('ph://'))
      ) {
        try {
          const remoteUrl = await uploadUserMedia(photoUri, 'user-profiles');
          if (remoteUrl && (remoteUrl.startsWith('http://') || remoteUrl.startsWith('https://'))) {
            uploadedPhotoUrl = remoteUrl;
          }
        } catch (upErr) {
          console.warn('uploadUserMedia direct error:', upErr);
        }
      }

      // If photoUri is local and remote upload couldn't produce an http url,
      // prepare base64 for backend upload to S3 without bloating local state
      let profilePhotoForBackend = uploadedPhotoUrl || '';
      if (
        !isPhotoRemoved &&
        uploadedPhotoUrl &&
        (uploadedPhotoUrl.startsWith('file://') || uploadedPhotoUrl.startsWith('content://'))
      ) {
        try {
          const base64 = await FileSystem.readAsStringAsync(uploadedPhotoUrl, {
            encoding: FileSystem.EncodingType?.Base64 || 'base64',
          });
          const mimeType = uploadedPhotoUrl.endsWith('.png') ? 'image/png' : 'image/jpeg';
          profilePhotoForBackend = `data:${mimeType};base64,${base64}`;
        } catch (b64Err) {
          console.warn('Base64 encoding fallback error:', b64Err);
        }
      }

      if (isPhotoRemoved) {
        profilePhotoForBackend = '';
        uploadedPhotoUrl = null;
      }

      // Update global creation store with clean URI (local file URI or S3 URL, NOT raw base64!)
      setDefaultUserPhotoUri(uploadedPhotoUrl);
      setDefaultUserNameText(trimmedName);
      setUserPhotoUri(uploadedPhotoUrl);
      setUserNameText(trimmedName);

      // Persist or completely purge background removal preference and photos in AsyncStorage
      try {
        if (isPhotoRemoved) {
          await AsyncStorage.multiRemove([
            STORAGE_KEYS.ORIGINAL_PHOTO,
            STORAGE_KEYS.CUTOUT_PHOTO,
            STORAGE_KEYS.CUTOUT_SOURCE,
            STORAGE_KEYS.DEFAULT_USER_PHOTO,
            STORAGE_KEYS.BG_REMOVED_ENABLED,
          ]);
        } else {
          await AsyncStorage.setItem(STORAGE_KEYS.BG_REMOVED_ENABLED, isBgRemoved ? 'true' : 'false');
          if (uploadedPhotoUrl) {
            await AsyncStorage.setItem(STORAGE_KEYS.CUTOUT_SOURCE, uploadedPhotoUrl);
          }
          if (uploadedPhotoUrl) {
            await AsyncStorage.setItem(STORAGE_KEYS.ORIGINAL_PHOTO, uploadedPhotoUrl);
          }
          if (isBgRemoved && uploadedPhotoUrl) {
            await AsyncStorage.setItem(STORAGE_KEYS.CUTOUT_PHOTO, uploadedPhotoUrl);
          } else {
            await AsyncStorage.removeItem(STORAGE_KEYS.CUTOUT_PHOTO);
          }
        }
      } catch (storageErr) {
        console.warn('Error saving background removal cache to AsyncStorage:', storageErr);
      }

      // Sync with user auth profile in backend
      let serverUser = null;
      if (updateUserProfile) {
        serverUser = await updateUserProfile({
          name: trimmedName,
          email: emailText.trim(),
          profilePhoto: profilePhotoForBackend,
          removeProfilePhoto: isPhotoRemoved,
        });
      }

      const finalSavedPhoto = isPhotoRemoved ? null : (serverUser?.profilePhoto || uploadedPhotoUrl);

      // Reset initial values so hasUnsavedChanges immediately becomes false
      setInitialPhotoUri(finalSavedPhoto);
      setPhotoUri(finalSavedPhoto);
      setOriginalPhotoUri(finalSavedPhoto);
      setInitialIsBgRemoved(isPhotoRemoved ? false : isBgRemoved);

      showToast(t('profile_updated') || 'Profile updated successfully!');
      setTimeout(() => {
        if (isNewUserFirstTime) {
          router.replace('/(tabs)');
        } else if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/(tabs)/profile');
        }
      }, 600);
    } catch (err) {
      console.error('Error saving profile:', err);
      showToast(t('error_saving_profile') || 'Error Saving changes');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppBackground>
      <StatusBar style="dark" />
      <View style={[styles.safeArea, { paddingTop: Math.max(insets.top, 12) }]}>
        {/* Top Header Bar with Standardized VIP-style Back Button on Top Left */}
        <View style={styles.headerBar}>
          {!isNewUserFirstTime ? (
            <BackButton onPress={handleBackPress} />
          ) : (
            <View style={{ width: 42 }} />
          )}
          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle}>
              {isNewUserFirstTime
                ? (t('complete_profile_title') || 'Complete Your Profile')
                : (t('edit_profile_title') || 'Edit Profile')}
            </Text>
          </View>
          <View style={{ width: wp(0.1) }} />
        </View>

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1 }}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Photo Upload Section */}
            <View style={[styles.sectionCard, CARD_SHADOW]}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.iconChip}>
                  <Ionicons name="camera-outline" size={18} color="#E11D48" />
                </View>
                <View>
                  <Text style={styles.sectionTitle}>{t('photo') || 'Photo'}</Text>
                </View>
              </View>

              <View style={styles.avatarPickerWrap}>
                <PressableScale
                  onPress={() => setShowPhotoModal(true)}
                  scaleTo={0.95}
                  style={styles.avatarGlowBorder}
                >
                  {photoUri ? (
                    <Image
                      key={photoUri}
                      source={{ uri: resolveMediaUrl(photoUri) }}
                      style={styles.heroAvatarImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.heroAvatarPlaceholder}>
                      <Ionicons name="person-add" size={38} color="#E11D48" />
                      <Text style={styles.addPhotoTag}>{t('add_photo') || 'Add Photo'}</Text>
                    </View>
                  )}
                  <View style={styles.cameraFloatingBadge}>
                    <Ionicons name="camera" size={13} color="#FFFFFF" />
                  </View>
                </PressableScale>

                {/* Remove Background Action Button */}
                <View style={styles.removeBgActionWrap}>
                  <PressableScale
                    onPress={handleRemoveBackgroundAction}
                    disabled={processingBgRemoval || !photoUri}
                    scaleTo={0.96}
                    style={[
                      styles.removeBgBtn,
                      isBgRemoved && styles.removeBgBtnActive,
                      (!photoUri || processingBgRemoval) && styles.removeBgBtnDisabled,
                    ]}
                  >
                    {processingBgRemoval ? (
                      <View style={styles.removeBgBtnContent}>
                        <ActivityIndicator size="small" color="#E11D48" />
                        <Text style={styles.removeBgBtnText}>
                          {t('removing_background') || 'Removing background...'}
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.removeBgBtnContent}>
                        <View style={[styles.removeBgIconBadge, isBgRemoved && styles.removeBgIconBadgeActive]}>
                          <Ionicons
                            name={isBgRemoved ? 'checkmark' : 'cut-outline'}
                            size={13}
                            color={isBgRemoved ? '#FFFFFF' : '#E11D48'}
                          />
                        </View>
                        <Text
                          style={[
                            styles.removeBgBtnText,
                            isBgRemoved && styles.removeBgBtnTextActive,
                          ]}
                          numberOfLines={1}
                        >
                          {isBgRemoved
                            ? (t('background_removed_success') ? (t('remove_background') || 'Remove Background') + ' ✓' : 'Background Removed')
                            : (t('remove_background') || 'Remove Background')}
                        </Text>
                      </View>
                    )}
                  </PressableScale>
                </View>
              </View>
            </View>

            {/* Name Input Section */}
            <View style={[styles.sectionCard, CARD_SHADOW, { marginTop: 16 }]}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.iconChip}>
                  <Ionicons name="text-outline" size={18} color="#E11D48" />
                </View>
                <View>
                  <Text style={styles.sectionTitle}>{t('full_name') || 'Full Name'}</Text>
                </View>
              </View>

              <View style={styles.inputContainer}>
                <Ionicons name="person" size={18} color="#E11D48" style={{ marginRight: 10 }} />
                <TextInput
                  value={nameText}
                  onChangeText={setNameText}
                  placeholder={t('enter_name_placeholder') || 'Enter your name'}
                  placeholderTextColor="#9CA3AF"
                  style={styles.textInput}
                  maxLength={36}
                  autoCapitalize="words"
                />
                {nameText.length > 0 && (
                  <PressableScale onPress={() => setNameText('')} scaleTo={0.88}>
                    <Ionicons name="close-circle" size={18} color="#9CA3AF" />
                  </PressableScale>
                )}
              </View>
              <Text style={styles.charCountText}>{nameText.length}/36</Text>
            </View>

            {/* Email (Optional) Input Section */}
            <View style={[styles.sectionCard, CARD_SHADOW, { marginTop: 16 }]}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.iconChip}>
                  <Ionicons name="mail-outline" size={18} color="#E11D48" />
                </View>
                <View>
                  <Text style={styles.sectionTitle}>{t('auth_email_optional') || 'Email (Optional)'}</Text>
                </View>
              </View>

              <View style={styles.inputContainer}>
                <Ionicons name="mail" size={18} color="#E11D48" style={{ marginRight: 10 }} />
                <TextInput
                  value={emailText}
                  onChangeText={setEmailText}
                  placeholder={t('auth_email_placeholder') || 'Enter your email address'}
                  placeholderTextColor="#9CA3AF"
                  style={styles.textInput}
                  maxLength={64}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
                {emailText.length > 0 && (
                  <PressableScale onPress={() => setEmailText('')} scaleTo={0.88}>
                    <Ionicons name="close-circle" size={18} color="#9CA3AF" />
                  </PressableScale>
                )}
              </View>
            </View>

            {/* Save Changes Button */}
            <PressableScale
              onPress={handleSave}
              disabled={saving}
              scaleTo={0.97}
              style={styles.primarySaveBtn}
              contentStyle={styles.btnContent}
            >
              <Text style={styles.primarySaveBtnText}>
                {saving ? (t('saving') || 'Saving...') : (t('save_changes') || 'Save Changes')}
              </Text>
            </PressableScale>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>

      {/* 3-Options "Add Photo" Bottom Sheet Modal Matching Reference */}
      <Modal
        visible={showPhotoModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPhotoModal(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setShowPhotoModal(false)}
          style={styles.modalOverlay}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={[styles.photoSheet, { paddingBottom: Math.max(insets.bottom, 16) + 10 }]}
          >
            {/* Top Pill Handle Indicator */}
            <View style={styles.sheetHandle} />

            {/* Modal Title */}
            <Text style={styles.sheetTitle}>{t('add_photo') || 'Add Photo'}</Text>

            {/* 3 Options Group */}
            <View style={styles.sheetOptionsGroup}>
              {/* Option 1: Take Photo */}
              <TouchableOpacity
                style={styles.sheetOptionRow}
                activeOpacity={0.7}
                onPress={handleTakePhoto}
              >
                <View style={styles.sheetOptionIconCircle}>
                  <Ionicons name="camera" size={20} color="#E11D48" />
                </View>
                <Text style={styles.sheetOptionText}>{t('take_photo') || 'Take Photo'}</Text>
                <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
              </TouchableOpacity>

              {/* Option 2: Choose from Gallery */}
              <TouchableOpacity
                style={styles.sheetOptionRow}
                activeOpacity={0.7}
                onPress={handleChooseFromGallery}
              >
                <View style={styles.sheetOptionIconCircle}>
                  <Ionicons name="image" size={20} color="#E11D48" />
                </View>
                <Text style={styles.sheetOptionText}>{t('choose_from_gallery') || 'Choose from Gallery'}</Text>
                <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
              </TouchableOpacity>

              {/* Option 3: Remove Photo */}
              <TouchableOpacity
                style={[styles.sheetOptionRow, { borderBottomWidth: 0 }]}
                activeOpacity={0.7}
                onPress={handleRemovePhoto}
              >
                <View style={styles.sheetOptionIconCircle}>
                  <Ionicons name="trash" size={20} color="#E11D48" />
                </View>
                <Text style={styles.sheetOptionText}>{t('remove_photo') || 'Remove Photo'}</Text>
                <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
              </TouchableOpacity>
            </View>

            {/* Cancel Button */}
            <TouchableOpacity
              style={styles.sheetCancelBtn}
              activeOpacity={0.8}
              onPress={() => setShowPhotoModal(false)}
            >
              <Text style={styles.sheetCancelText}>{t('cancel') || 'Cancel'}</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Discard Confirmation Modal */}
      <ConfirmModal
        visible={showDiscardModal}
        title={t('discard_changes_title') || 'Discard Changes?'}
        message={t('discard_changes_msg') || 'You have unsaved changes. Are you sure you want to discard them?'}
        confirmText={t('discard') || 'Discard'}
        cancelText={t('keep_editing') || 'Keep Editing'}
        icon="alert-circle-outline"
        iconColor="#EF4444"
        onCancel={() => setShowDiscardModal(false)}
        onConfirm={handleConfirmDiscard}
      />

      <Toast message={toastMessage} toastKey={toastKey} onDone={() => setToastMessage(null)} />
    </AppBackground>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: wp(0.04),
    paddingBottom: hp(0.012),
  },
  headerTitleWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: fontScale(17),
    fontFamily: FONTS.bold,
    color: '#111827',
  },
  scrollContent: {
    paddingHorizontal: SCREEN_PAD,
    paddingTop: hp(0.01),
    paddingBottom: hp(0.06),
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    padding: 16,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  iconChip: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#FFF1F2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: fontScale(15),
    fontFamily: FONTS.bold,
    color: '#111827',
  },
  avatarPickerWrap: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  avatarGlowBorder: {
    position: 'relative',
    borderRadius: 55,
    padding: 3,
  },
  heroAvatarImage: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 2.5,
    borderColor: '#E11D48',
  },
  heroAvatarPlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#FFF1F2',
    borderWidth: 2,
    borderColor: '#FDA4AF',
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
  },
  addPhotoTag: {
    fontSize: fontScale(11),
    fontFamily: FONTS.bold,
    color: '#E11D48',
    marginTop: 4,
  },
  cameraFloatingBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E11D48',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeBgActionWrap: {
    alignItems: 'center',
    marginTop: 14,
    width: '100%',
  },
  removeBgBtn: {
    backgroundColor: '#FFF1F2',
    borderWidth: 1.2,
    borderColor: '#FECDD3',
    borderRadius: 22,
    paddingVertical: 7,
    paddingHorizontal: 16,
    shadowColor: '#E11D48',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 1,
    maxWidth: '92%',
  },
  removeBgBtnActive: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  removeBgBtnDisabled: {
    opacity: 0.65,
  },
  removeBgBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  removeBgIconBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFE4E6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBgIconBadgeActive: {
    backgroundColor: '#16A34A',
  },
  removeBgBtnText: {
    fontSize: fontScale(12.5),
    fontFamily: FONTS.bold,
    color: '#E11D48',
  },
  removeBgBtnTextActive: {
    color: '#16A34A',
  },
  tapToChangeWrap: {
    marginTop: 6,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  tapToChangeText: {
    fontSize: fontScale(11.5),
    fontFamily: FONTS.medium,
    color: '#94A3B8',
    textAlign: 'center',
  },
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    gap: 8,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#F1F5F9',
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 52,
  },
  textInput: {
    flex: 1,
    color: '#111827',
    fontSize: fontScale(14.5),
    fontFamily: FONTS.medium,
  },
  charCountText: {
    color: '#9CA3AF',
    fontSize: fontScale(11),
    fontFamily: FONTS.medium,
    textAlign: 'right',
    marginTop: 6,
  },
  primarySaveBtn: {
    backgroundColor: '#EE1D24',
    marginTop: 24,
    height: 50,
    borderRadius: 25,
    shadowColor: '#EE1D24',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  primarySaveBtnText: {
    color: '#FFFFFF',
    fontSize: fontScale(15),
    fontFamily: FONTS.bold,
    textAlign: 'center',
  },

  /* "Add Photo" Bottom Sheet Modal Styles */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  photoSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 10,
    alignItems: 'center',
  },
  sheetHandle: {
    width: 44,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: '#D1D5DB',
    marginBottom: 16,
  },
  sheetTitle: {
    fontSize: fontScale(17),
    fontFamily: FONTS.bold,
    color: '#111827',
    marginBottom: 16,
    textAlign: 'center',
  },
  sheetOptionsGroup: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    overflow: 'hidden',
  },
  sheetOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  sheetOptionIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFF1F2',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  sheetOptionText: {
    flex: 1,
    fontSize: fontScale(15),
    fontFamily: FONTS.semiBold,
    color: '#1F2937',
  },
  sheetCancelBtn: {
    width: '100%',
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFF1F2',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 16,
  },
  sheetCancelText: {
    fontSize: fontScale(15),
    fontFamily: FONTS.bold,
    color: '#E11D48',
  },
});
