/**
 * ============================================================================
 * CENTRAL ADMIN PORTAL BRAND CONFIGURATION (Starpix <-> StatusPix)
 * ============================================================================
 * Switch ALL admin dashboard titles, sidebar branding, invoices & auth keys:
 *   1. Change ACTIVE_BRAND below between 'starpix' and 'statuspix' (or set VITE_APP_BRAND).
 *   2. For admin/index.html title & icon, run `npm run brand:statuspix` or `npm run brand:starpix`.
 * ============================================================================
 */
const ACTIVE_BRAND = 'starpix'; // BRAND_SWITCH: 'starpix' | 'statuspix'

export const BRAND_PRESETS = {
  starpix: {
    id: 'starpix',
    name: 'Starpix',
    upper: 'STARPIX',
    supportEmail: 'support@starpix.com',
    defaultAdminEmail: 'admin@starpix.com',
    logoPath: '/starpix-logo.png',
    digitalMediaName: 'Starpix Digital Media',
    defaultUserName: 'Starpix User',
    defaultMobileUserName: 'Starpix Mobile User',
    singleUnlockFallbackId: 'starpix_single_unlock',
    storagePrefix: 'starpix_',
    legacyStoragePrefix: 'statuspix_',
  },
  statuspix: {
    id: 'statuspix',
    name: 'StatusPix',
    upper: 'STATUSPIX',
    supportEmail: 'support@statuspix.com',
    defaultAdminEmail: 'admin@statuspix.com',
    logoPath: '/statuspix-logo.png',
    digitalMediaName: 'StatusPix Digital Media',
    defaultUserName: 'StatusPix User',
    defaultMobileUserName: 'StatusPix Mobile User',
    singleUnlockFallbackId: 'statuspix_single_unlock',
    storagePrefix: 'statuspix_',
    legacyStoragePrefix: 'starpix_',
  },
};

const envBrand =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_APP_BRAND
    ? String(import.meta.env.VITE_APP_BRAND).trim().toLowerCase()
    : '';

export const BRAND = BRAND_PRESETS[envBrand] || BRAND_PRESETS[ACTIVE_BRAND] || BRAND_PRESETS.starpix;

