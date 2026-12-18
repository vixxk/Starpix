const path = require('path');

/**
 * ============================================================================
 * CENTRAL BRAND CONFIGURATION (Starpix <-> StatusPix)
 * ============================================================================
 * Switch brands across Backend, Web Legal Pages, and Google Play Verification:
 *   1. Preferred: Set APP_BRAND=statuspix (or APP_BRAND=starpix) in backend/.env
 *   2. Or change DEFAULT_BRAND below and restart the server.
 * For full repo-wide switching (including app.json, eas.json, admin HTML):
 *   Run `npm run brand:statuspix` or `npm run brand:starpix` from repo root.
 * ============================================================================
 */
const DEFAULT_BRAND = 'starpix'; // BRAND_SWITCH: 'starpix' | 'statuspix'

const BRAND_PRESETS = {
  starpix: {
    id: 'starpix',
    name: 'Starpix',
    upper: 'STARPIX',
    slug: 'starpix',
    packageName: 'com.starpix.app',
    scheme: 'starpix://',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.starpix.app',
    supportEmail: 'support@starpix.co',
    contactEmail: 'support@starpix.com',
    companyName: 'Starpix Technologies',
    digitalMediaName: 'Starpix Digital Media',
    defaultUserName: 'Starpix User',
    dbName: 'starpix',
    s3BucketFallback: 'starpix-media-bucket',
    renderUserAgent: 'StarpixMediaRenderer/1.0',
    tmpRenderPrefix: 'starpix-render-',
    logoFile: 'starpix-logo.png',
    fallbackLogoUrl: '/uploads/starpix.png',
    signedTokenPrefix: 'starpix_signed_',
  },
  statuspix: {
    id: 'statuspix',
    name: 'StatusPix',
    upper: 'STATUSPIX',
    slug: 'statuspix',
    packageName: 'com.statuspix.app',
    scheme: 'statuspix://',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.statuspix.app',
    supportEmail: 'support@statuspix.co',
    contactEmail: 'support@statuspix.com',
    companyName: 'StatusPix Technologies',
    digitalMediaName: 'StatusPix Digital Media',
    defaultUserName: 'StatusPix User',
    dbName: 'statuspix',
    s3BucketFallback: 'statuspix-media-bucket',
    renderUserAgent: 'StatusPixMediaRenderer/1.0',
    tmpRenderPrefix: 'statuspix-render-',
    logoFile: 'statuspix-logo.png',
    fallbackLogoUrl: '/uploads/statuspix.png',
    signedTokenPrefix: 'statuspix_signed_',
  },
};

function getActiveBrandKey() {
  const envBrand = typeof process.env.APP_BRAND === 'string' ? process.env.APP_BRAND.trim().toLowerCase() : '';
  if (envBrand && BRAND_PRESETS[envBrand]) {
    return envBrand;
  }
  return BRAND_PRESETS[DEFAULT_BRAND] ? DEFAULT_BRAND : 'starpix';
}

const activeKey = getActiveBrandKey();
const BRAND = BRAND_PRESETS[activeKey];

module.exports = {
  BRAND,
  BRAND_PRESETS,
  DEFAULT_BRAND,
  getActiveBrandKey,
};

