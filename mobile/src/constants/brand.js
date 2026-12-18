/**
 * ============================================================================
 * CENTRAL MOBILE BRAND CONFIGURATION (Starpix <-> StatusPix)
 * ============================================================================
 * Switch ALL mobile UI labels, watermarks, invoices, share messages, all 10
 * i18n language packs, and Play Billing package defaults in one place:
 *   1. Change ACTIVE_BRAND below between 'starpix' and 'statuspix' (or set EXPO_PUBLIC_APP_BRAND).
 *   2. For native app name, icons/scheme & Android applicationId in app.json/eas.json:
 *      run `npm run brand:statuspix` or `npm run brand:starpix` from the repo root.
 * ============================================================================
 */
const ACTIVE_BRAND = 'starpix'; // BRAND_SWITCH: 'starpix' | 'statuspix'

export const BRAND_PRESETS = {
  starpix: {
    id: 'starpix',
    name: 'Starpix',
    upper: 'STARPIX',
    slug: 'starpix',
    androidPackage: 'com.starpix.app',
    scheme: 'starpix://',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.starpix.app',
    supportEmail: 'support@starpix.com',
    digitalMediaName: 'Starpix Digital Media',
    defaultUserName: 'Starpix User',
    singleUnlockFallbackId: 'starpix_single_unlock',
    storagePrefix: 'starpix_',
    legacyStoragePrefix: 'statuspix_',
    filePrefix: 'starpix_',
    defaultDisplayNameFallback: 'Starpix',
    apiLogTag: 'Starpix Mobile API',
  },
  statuspix: {
    id: 'statuspix',
    name: 'StatusPix',
    upper: 'STATUSPIX',
    slug: 'statuspix',
    androidPackage: 'com.statuspix.app',
    scheme: 'statuspix://',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.statuspix.app',
    supportEmail: 'support@statuspix.com',
    digitalMediaName: 'StatusPix Digital Media',
    defaultUserName: 'StatusPix User',
    singleUnlockFallbackId: 'statuspix_single_unlock',
    storagePrefix: 'statuspix_',
    legacyStoragePrefix: 'starpix_',
    filePrefix: 'statuspix_',
    defaultDisplayNameFallback: 'StatusPix',
    apiLogTag: 'StatusPix Mobile API',
  },
};

const envBrand =
  typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_APP_BRAND
    ? String(process.env.EXPO_PUBLIC_APP_BRAND).trim().toLowerCase()
    : '';

export const BRAND = BRAND_PRESETS[envBrand] || BRAND_PRESETS[ACTIVE_BRAND] || BRAND_PRESETS.starpix;

export const STORAGE_KEYS = {
  USER_TOKEN: `${BRAND.storagePrefix}user_token`,
  USER_DATA: `${BRAND.storagePrefix}user_data`,
  USER_LANGUAGE: `${BRAND.storagePrefix}user_language`,
  UNLOCKED_TEMPLATES: `${BRAND.storagePrefix}unlocked_templates`,
  DOWNLOADED_CREATIONS: `${BRAND.storagePrefix}downloaded_creations`,
  DEFAULT_USER_PHOTO: `${BRAND.storagePrefix}default_user_photo`,
  DEFAULT_USER_NAME: `${BRAND.storagePrefix}default_user_name`,
  ORIGINAL_PHOTO: `${BRAND.storagePrefix}user_original_photo`,
  CUTOUT_PHOTO: `${BRAND.storagePrefix}user_cutout_photo`,
  CUTOUT_SOURCE: `${BRAND.storagePrefix}user_cutout_source`,
  BG_REMOVED_ENABLED: `${BRAND.storagePrefix}user_bg_removed_enabled`,
  PENDING_IAP_CONTEXT: `${BRAND.storagePrefix}pending_iap_context`,
};

export async function getStorageItemWithFallback(AsyncStorage, keySuffix) {
  const primary = `${BRAND.storagePrefix}${keySuffix}`;
  const legacy = `${BRAND.legacyStoragePrefix}${keySuffix}`;
  const val = await AsyncStorage.getItem(primary);
  if (val !== null) return val;
  return AsyncStorage.getItem(legacy);
}

export async function removeStorageItemBoth(AsyncStorage, keySuffix) {
  await AsyncStorage.removeItem(`${BRAND.storagePrefix}${keySuffix}`);
  await AsyncStorage.removeItem(`${BRAND.legacyStoragePrefix}${keySuffix}`);
}
