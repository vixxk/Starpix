import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ExpoIap from 'expo-iap';
import API from '../utils/api';
import { BRAND, STORAGE_KEYS } from '../constants/brand';

export const ANDROID_PACKAGE_NAME = BRAND.androidPackage; // BRAND_SWITCH: 'com.starpix.app' <-> 'com.statuspix.app'
export const DEFAULT_VIP_SKUS = ['vip_pack_7days', 'vip_pack_30days', 'vip_pack_1year'];
export const DEFAULT_CREDIT_SKUS = [
  'credits_starter',
  'credits_value',
  'credits_creator',
  'credits_pro',
  'credits_power',
  'credits_ultimate',
];

const PENDING_CONTEXT_STORAGE_KEY = STORAGE_KEYS.PENDING_IAP_CONTEXT;

let connected = false;
let connectPromise = null;
let listenersAttached = false;
let purchaseUpdateSub = null;
let purchaseErrorSub = null;
let recoveryInFlight = null;

// Active interactive checkout state (single purchase at a time)
let activeCheckout = null;
const processingTokens = new Set();
const productCache = new Map();

export function isPlayBillingSupported() {
  return Platform.OS === 'android';
}

export function getVipProductId(plan) {
  if (!plan) return '';
  if (typeof plan.googlePlayProductId === 'string' && plan.googlePlayProductId.trim()) {
    return plan.googlePlayProductId.trim();
  }
  return plan.id ? `vip_pack_${plan.id}` : '';
}

export function getCreditProductId(pack) {
  if (!pack) return '';
  if (typeof pack.googlePlayProductId === 'string' && pack.googlePlayProductId.trim()) {
    return pack.googlePlayProductId.trim();
  }
  return pack.id ? `credits_${pack.id}` : '';
}

export function getCachedPlayProduct(sku) {
  return sku ? productCache.get(sku) || null : null;
}

export function getCachedPlayPrice(sku) {
  const product = getCachedPlayProduct(sku);
  return product?.displayPrice || null;
}

export function isUserCancelledPlayError(error) {
  if (!error) return false;
  if (error.cancelled === true || error.code === 'USER_CANCELLED') return true;
  if (typeof ExpoIap.isUserCancelledError === 'function' && ExpoIap.isUserCancelledError(error)) {
    return true;
  }
  const msg = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '').toLowerCase();
  return code.includes('cancel') || msg.includes('cancel') || error?.responseCode === 1;
}

export function formatPlayBillingError(error, t) {
  const tr = (key, fallback) => {
    if (typeof t !== 'function') return fallback;
    const translated = t(key);
    return translated && translated !== key ? translated : fallback;
  };

  if (!error) return tr('play_purchase_failed', 'Unable to complete payment. Please try again.');
  if (isUserCancelledPlayError(error)) {
    return tr('play_purchase_cancelled', 'Purchase cancelled.');
  }

  const code = error.code || error?.response?.data?.code;
  if (code === 'EXPO_GO_UNSUPPORTED' || code === 'PLAY_BILLING_UNSUPPORTED') {
    return tr(
      'play_billing_requires_play_build',
      'Google Play Billing requires the official Google Play build on an Android device.'
    );
  }
  if (code === 'PRODUCT_NOT_FOUND') {
    return tr(
      'play_product_unavailable',
      'This product is not active on Google Play yet. Please check Play Console setup or try again later.'
    );
  }
  if (code === 'PAYMENT_PENDING') {
    return tr(
      'play_payment_pending',
      'Your payment is pending confirmation in Google Play. Your purchase will unlock automatically once payment settles.'
    );
  }
  if (code === 'GOOGLE_PLAY_NOT_CONFIGURED' || code === 'GOOGLE_PLAY_INVALID_CONFIG') {
    return tr(
      'play_verification_not_configured',
      'Server-side Google Play verification is not configured yet. Please contact support.'
    );
  }

  return (
    error?.response?.data?.message ||
    (typeof ExpoIap.getUserFriendlyErrorMessage === 'function' && error?.code
      ? ExpoIap.getUserFriendlyErrorMessage(error)
      : null) ||
    error.message ||
    tr('play_purchase_failed', 'Unable to complete payment. Please try again.')
  );
}

function isMissingNativeIapError(error) {
  const msg = String(error?.message || '');
  return (
    msg.includes("Cannot find native module 'ExpoIap'") ||
    msg.includes('ExpoIap') && msg.includes('unavailable') ||
    error?.name === 'UnavailabilityError'
  );
}

function reportPlayAttemptFailure({ sku, context = {}, orderId = '', purchaseToken = '', code = '', message = '', status = 'failed' }) {
  try {
    const inferredType =
      context?.packId || String(sku || '').startsWith('credits_')
        ? 'ai_credits_pack'
        : 'vip_subscription';
    API.post('/payments/log-attempt', {
      purchaseType: inferredType,
      planId: context?.planId || '',
      packId: context?.packId || '',
      productId: sku || '',
      orderId: orderId || '',
      purchaseToken: purchaseToken || '',
      packageName: ANDROID_PACKAGE_NAME,
      status,
      failureCode: String(code || '').slice(0, 64),
      failureReason: String(message || '').slice(0, 300),
    }).catch(() => {});
  } catch (_) {}
}

function attachListeners() {
  if (listenersAttached) return;

  purchaseUpdateSub = ExpoIap.purchaseUpdatedListener(async (purchase) => {
    await handleIncomingPurchase(purchase);
  });

  purchaseErrorSub = ExpoIap.purchaseErrorListener((error) => {
    if (activeCheckout) {
      const pending = activeCheckout;
      activeCheckout = null;
      clearTimeout(pending.timeoutId);
      if (isUserCancelledPlayError(error)) {
        reportPlayAttemptFailure({
          sku: pending.sku,
          context: pending.context,
          code: 'USER_CANCELLED',
          message: 'User cancelled the Google Play billing sheet.',
        });
        const cancelErr = new Error('Purchase cancelled');
        cancelErr.code = 'USER_CANCELLED';
        cancelErr.cancelled = true;
        pending.reject(cancelErr);
        return;
      }
      reportPlayAttemptFailure({
        sku: pending.sku,
        context: pending.context,
        code: error?.code || 'PLAY_BILLING_ERROR',
        message: error?.message || 'Google Play billing error.',
      });
      pending.reject(error);
    }
  });

  listenersAttached = true;
}

let billingGeneration = 0;

export async function ensurePlayBillingConnected() {
  if (Platform.OS !== 'android') {
    const err = new Error('Google Play Billing is only available on Android devices.');
    err.code = 'PLAY_BILLING_UNSUPPORTED';
    throw err;
  }

  if (connected) {
    attachListeners();
    return true;
  }

  if (!connectPromise) {
    const gen = billingGeneration;
    connectPromise = (async () => {
      try {
        const ok = await ExpoIap.initConnection();
        if (!ok) {
          throw new Error('Could not connect to Google Play Billing.');
        }
        if (gen !== billingGeneration) {
          return false;
        }
        attachListeners();
        connected = true;
        return true;
      } catch (err) {
        connected = false;
        if (isMissingNativeIapError(err)) {
          const wrapped = new Error('Native Google Play Billing module is unavailable in this runtime.');
          wrapped.code = 'EXPO_GO_UNSUPPORTED';
          throw wrapped;
        }
        throw err;
      } finally {
        connectPromise = null;
      }
    })();
  }

  return connectPromise;
}

export async function initPlayBilling() {
  if (Platform.OS !== 'android') return false;
  try {
    return await ensurePlayBillingConnected();
  } catch (err) {
    console.warn('[PlayBilling] initPlayBilling warning:', err?.message || err);
    return false;
  }
}

export async function endPlayBilling() {
  billingGeneration += 1;
  try {
    purchaseUpdateSub?.remove?.();
  } catch (_) {}
  try {
    purchaseErrorSub?.remove?.();
  } catch (_) {}
  purchaseUpdateSub = null;
  purchaseErrorSub = null;
  listenersAttached = false;
  connected = false;
  if (Platform.OS === 'android') {
    try {
      await ExpoIap.endConnection();
    } catch (_) {}
  }
}

/**
 * Query Google Play for localized pricing and offer metadata.
 * Queries both 'in-app' and 'subs' gracefully and logs/surfaces connection errors instead of masking them as PRODUCT_NOT_FOUND.
 */
export async function fetchPlayProducts(skus = [], preferredType = 'all') {
  const uniqueSkus = Array.from(new Set((skus || []).filter((s) => typeof s === 'string' && s.trim() !== '')));
  if (uniqueSkus.length === 0 || Platform.OS !== 'android') {
    return {};
  }

  await ensurePlayBillingConnected();

  const found = {};
  let lastError = null;

  if (preferredType === 'in-app' || preferredType === 'all') {
    try {
      const inAppItems = await ExpoIap.fetchProducts({ skus: uniqueSkus, type: 'in-app' });
      for (const item of inAppItems || []) {
        if (item?.id) {
          found[item.id] = item;
          productCache.set(item.id, item);
        }
      }
    } catch (err) {
      lastError = err;
      console.warn('[PlayBilling] fetchProducts(in-app) error:', err?.message || err);
      if (/disconnected|service.?unavailable/i.test(String(err?.message || err?.code || ''))) {
        connected = false;
      }
    }
  }

  const missingForSubs =
    preferredType === 'subs'
      ? uniqueSkus
      : preferredType === 'all'
        ? uniqueSkus.filter((s) => !found[s])
        : [];

  if (missingForSubs.length > 0) {
    try {
      const subItems = await ExpoIap.fetchProducts({ skus: missingForSubs, type: 'subs' });
      for (const item of subItems || []) {
        if (item?.id) {
          found[item.id] = item;
          productCache.set(item.id, item);
        }
      }
    } catch (err) {
      lastError = err;
      console.warn('[PlayBilling] fetchProducts(subs) error:', err?.message || err);
      if (/disconnected|service.?unavailable/i.test(String(err?.message || err?.code || ''))) {
        connected = false;
      }
    }
  }

  if (Object.keys(found).length === 0 && lastError) {
    throw lastError;
  }

  return found;
}

function resolvePurchaseType(purchase, sku, fallbackType = 'in-app') {
  const cached = getCachedPlayProduct(sku);
  if (cached?.type === 'subs') return 'subs';
  if (cached?.type === 'in-app' || cached?.type === 'inapp') return 'in-app';
  if (purchase?.autoRenewingAndroid === true || purchase?.isAutoRenewing === true) return 'subs';
  return fallbackType === 'subs' ? 'subs' : 'in-app';
}

function buildGooglePlayVerificationPayload(purchase, resolvedType) {
  return {
    purchaseToken: purchase?.purchaseToken || '',
    productId: purchase?.productId || '',
    orderId: purchase?.transactionId || purchase?.id || '',
    packageName: purchase?.packageNameAndroid || ANDROID_PACKAGE_NAME,
    purchaseType: resolvedType === 'subs' ? 'subs' : 'inapp',
  };
}

async function savePendingContext(context) {
  try {
    await AsyncStorage.setItem(
      PENDING_CONTEXT_STORAGE_KEY,
      JSON.stringify({ ...context, savedAt: Date.now() })
    );
  } catch (_) {}
}

async function readPendingContext() {
  try {
    const raw = await AsyncStorage.getItem(PENDING_CONTEXT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

async function clearPendingContext() {
  try {
    await AsyncStorage.removeItem(PENDING_CONTEXT_STORAGE_KEY);
  } catch (_) {}
}

async function handleIncomingPurchase(purchase) {
  if (!purchase) return;

  const sku = purchase.productId || activeCheckout?.sku || '';
  const token = purchase.purchaseToken || '';

  // Pending payments (e.g., cash / delayed UPI) must NOT be consumed or unlocked yet.
  if (purchase.purchaseState === 'pending') {
    reportPlayAttemptFailure({
      sku,
      context: activeCheckout?.context || {},
      orderId: purchase?.transactionId || purchase?.id || '',
      purchaseToken: token,
      code: 'PAYMENT_PENDING',
      message: 'Google Play payment is pending confirmation.',
      status: 'pending',
    });
    if (activeCheckout && (!sku || sku === activeCheckout.sku)) {
      const pending = activeCheckout;
      activeCheckout = null;
      clearTimeout(pending.timeoutId);
      const pendingErr = new Error('Google Play payment is pending confirmation.');
      pendingErr.code = 'PAYMENT_PENDING';
      pending.reject(pendingErr);
    }
    return;
  }

  if (!token) return;
  if (processingTokens.has(token)) return;
  processingTokens.add(token);

  try {
    // 1. Active foreground purchase
    if (activeCheckout && (!sku || sku === activeCheckout.sku)) {
      const checkout = activeCheckout;
      activeCheckout = null;
      clearTimeout(checkout.timeoutId);

      try {
        const resolvedType = resolvePurchaseType(purchase, sku, checkout.productType || 'in-app');
        const googlePlay = buildGooglePlayVerificationPayload(purchase, resolvedType);

        const backendResult = await checkout.verifyWithBackend(googlePlay, purchase);

        const effectiveConsumable = resolvedType === 'subs' ? false : checkout.isConsumable !== false;
        const alreadyAcknowledgedSub = resolvedType === 'subs' && purchase.isAcknowledgedAndroid === true;

        if (!alreadyAcknowledgedSub) {
          try {
            await ExpoIap.finishTransaction({
              purchase,
              isConsumable: effectiveConsumable,
            });
          } catch (finishErr) {
            console.warn('[PlayBilling] finishTransaction warning after backend verify:', finishErr?.message);
          }
        }

        await clearPendingContext();
        checkout.resolve({ purchase, backendResult });
      } catch (err) {
        const errCode = err?.response?.data?.code || err?.code;
        if (errCode === 'PURCHASE_ALREADY_CONSUMED') {
          try {
            await ExpoIap.finishTransaction({ purchase, isConsumable: true });
          } catch (_) {}
          await clearPendingContext();
        }
        checkout.reject(err);
      }
      return;
    }

    // 2. Out-of-band / delayed purchase clearance (e.g., pending UPI settled in background)
    await recoverSinglePurchase(purchase);
  } finally {
    processingTokens.delete(token);
  }
}

async function recoverSinglePurchase(purchase) {
  if (!purchase?.purchaseToken || purchase.purchaseState !== 'purchased') return false;

  const sku = purchase.productId || '';
  const pendingCtx = await readPendingContext();
  const resolvedType = resolvePurchaseType(purchase, sku, 'in-app');
  const isConsumable = resolvedType !== 'subs';
  const googlePlay = buildGooglePlayVerificationPayload(purchase, resolvedType);

  let recovered = false;

  try {
    if (sku.startsWith('vip_')) {
      const planId =
        pendingCtx?.sku === sku && pendingCtx.planId
          ? pendingCtx.planId
          : sku.replace(/^vip_pack_/, '').replace(/^vip_/, '');
      const res = await API.post('/payments/subscribe', { planId, googlePlay });
      if (res.data?.success) {
        const { useAuthStore } = require('../store/useAuthStore');
        await useAuthStore.getState().fetchUser();
        recovered = true;
      }
    } else if (sku.startsWith('credits_')) {
      const packId =
        pendingCtx?.sku === sku && pendingCtx.packId
          ? pendingCtx.packId
          : sku.replace(/^credits_/, '');
      const res = await API.post('/payments/buy-credits', { packId, googlePlay });
      if (res.data?.success) {
        const { useAuthStore } = require('../store/useAuthStore');
        if (res.data?.data?.totalCredits !== undefined) {
          useAuthStore.getState().setUserCredits(res.data.data.totalCredits);
        }
        recovered = true;
      }
    }
  } catch (err) {
    const code = err?.response?.data?.code;
    if (code === 'PURCHASE_ALREADY_CONSUMED') {
      recovered = true;
    } else {
      console.warn('[PlayBilling] Background recovery deferred for', sku, code || err?.message);
    }
  }

  if (recovered) {
    const alreadyAcknowledgedSub = resolvedType === 'subs' && purchase.isAcknowledgedAndroid === true;
    if (!alreadyAcknowledgedSub) {
      try {
        await ExpoIap.finishTransaction({ purchase, isConsumable });
      } catch (_) {}
    }
    if (pendingCtx?.sku === sku) {
      await clearPendingContext();
    }
  }

  return recovered;
}

/**
 * Recover any unfinished or delayed Google Play purchases held by the Play Store queue.
 */
export async function recoverUnfinishedPurchases() {
  if (Platform.OS !== 'android') return [];
  if (recoveryInFlight) return recoveryInFlight;

  recoveryInFlight = (async () => {
    try {
      const { useAuthStore } = require('../store/useAuthStore');
      if (!useAuthStore.getState().token) return [];

      await ensurePlayBillingConnected();
      const available = await ExpoIap.getAvailablePurchases({
        includeSuspendedAndroid: false,
      });

      const recoveredList = [];
      for (const p of available || []) {
        if (!p?.purchaseToken || processingTokens.has(p.purchaseToken)) continue;
        processingTokens.add(p.purchaseToken);
        try {
          const ok = await recoverSinglePurchase(p);
          if (ok) recoveredList.push(p.productId);
        } finally {
          processingTokens.delete(p.purchaseToken);
        }
      }
      return recoveredList;
    } catch (_) {
      return [];
    } finally {
      recoveryInFlight = null;
    }
  })();

  return recoveryInFlight;
}

/**
 * Execute an end-to-end Google Play checkout flow:
 * 1. Connect & fetch product metadata (`queryProductDetails`)
 * 2. Recover any interrupted consumable for the same SKU if queued
 * 3. Persist context and launch Google Play Billing sheet (`requestPurchase`)
 * 4. Verify `purchaseToken` on backend (`verifyWithBackend`)
 * 5. Consume/acknowledge transaction (`finishTransaction`) ONLY after backend unlocks entitlement
 */
export async function purchaseGooglePlayProduct({
  sku,
  isConsumable = true,
  preferredType = 'all',
  userId = '',
  context = {},
  verifyWithBackend,
}) {
  if (!sku) {
    const err = new Error('Missing Google Play product SKU.');
    err.code = 'PRODUCT_ID_REQUIRED';
    throw err;
  }

  await ensurePlayBillingConnected();

  // Cancel stale unresolved checkout promise if somehow left dangling
  if (activeCheckout) {
    clearTimeout(activeCheckout.timeoutId);
    const supersededErr = new Error('Another purchase was started.');
    supersededErr.code = 'USER_CANCELLED';
    supersededErr.cancelled = true;
    activeCheckout.reject(supersededErr);
    activeCheckout = null;
  }

  // Wait for any in-flight recovery so getAvailablePurchases calls do not collide right after login
  if (recoveryInFlight) {
    try {
      await recoveryInFlight;
    } catch (_) {}
  }

  // Ensure product details exist in cache / Play Store
  let product = getCachedPlayProduct(sku);
  if (!product) {
    let fetchedMap = {};
    try {
      fetchedMap = await fetchPlayProducts([sku], preferredType);
    } catch (fetchErr) {
      // Retry once after resetting connection if Play Billing dropped
      if (/disconnected|service.?unavailable/i.test(String(fetchErr?.message || fetchErr?.code || ''))) {
        connected = false;
        await ensurePlayBillingConnected();
        fetchedMap = await fetchPlayProducts([sku], preferredType);
      } else {
        throw fetchErr;
      }
    }
    product = fetchedMap[sku] || null;
  }

  if (!product) {
    const notFoundErr = new Error(`Product "${sku}" was not found on Google Play.`);
    notFoundErr.code = 'PRODUCT_NOT_FOUND';
    throw notFoundErr;
  }

  const productType = product.type === 'subs' ? 'subs' : 'in-app';
  const obfuscatedAccountId = userId ? String(userId).slice(0, 64) : undefined;

  // Before launching billing sheet, try recovering any stuck token belonging to THIS account.
  // Never let a token owned by another Starpix account on the same device block a first-time user from checking out!
  try {
    const existingPurchases = await ExpoIap.getAvailablePurchases({ includeSuspendedAndroid: false });
    const stuckSameSku = (existingPurchases || []).find((p) => {
      if (
        p?.productId !== sku ||
        p?.purchaseState !== 'purchased' ||
        !p?.purchaseToken ||
        !((productType === 'in-app' && isConsumable) || p?.isAcknowledgedAndroid !== true)
      ) {
        return false;
      }
      if (obfuscatedAccountId && p?.obfuscatedAccountIdAndroid && p.obfuscatedAccountIdAndroid !== obfuscatedAccountId) {
        return false;
      }
      return true;
    });
    if (stuckSameSku) {
      const googlePlay = buildGooglePlayVerificationPayload(stuckSameSku, productType);
      try {
        const backendResult = await verifyWithBackend(googlePlay, stuckSameSku);
        await ExpoIap.finishTransaction({
          purchase: stuckSameSku,
          isConsumable: productType === 'subs' ? false : isConsumable,
        });
        await clearPendingContext();
        return { purchase: stuckSameSku, backendResult };
      } catch (stuckErr) {
        const stuckCode = stuckErr?.response?.data?.code || stuckErr?.code;
        if (stuckCode === 'PURCHASE_ALREADY_CONSUMED') {
          try {
            await ExpoIap.finishTransaction({
              purchase: stuckSameSku,
              isConsumable: productType === 'subs' ? false : isConsumable,
            });
          } catch (_) {}
        } else if (stuckCode === 'PURCHASE_TOKEN_ALREADY_CLAIMED') {
          console.warn('[PlayBilling] Skipping stuck token claimed by another account; continuing to Play checkout.');
        } else {
          throw stuckErr;
        }
      }
    }
  } catch (precheckErr) {
    const code = precheckErr?.response?.data?.code || precheckErr?.code;
    if (code === 'GOOGLE_PLAY_NOT_CONFIGURED') {
      throw precheckErr;
    }
    if (precheckErr?.response && code !== 'PURCHASE_TOKEN_ALREADY_CLAIMED') {
      throw precheckErr;
    }
  }

  await savePendingContext({ sku, ...context });

  return new Promise(async (resolve, reject) => {
    const timeoutId = setTimeout(() => {
      if (activeCheckout && activeCheckout.sku === sku) {
        activeCheckout = null;
        const timeoutErr = new Error('Google Play purchase timed out.');
        timeoutErr.code = 'PURCHASE_TIMEOUT';
        reject(timeoutErr);
      }
    }, 180_000);

    activeCheckout = {
      sku,
      context,
      productType,
      isConsumable,
      verifyWithBackend,
      resolve,
      reject,
      timeoutId,
    };

    try {
      if (productType === 'subs') {
        const offers = Array.isArray(product.subscriptionOffers) ? product.subscriptionOffers : [];
        const baseOffer =
          offers.find((o) => !o?.offerId && o?.offerTokenAndroid) ||
          offers.find((o) => Boolean(o?.offerTokenAndroid)) ||
          null;
        const offerToken = baseOffer?.offerTokenAndroid || '';
        if (!offerToken) {
          const offerErr = new Error('Subscription offer is not available on Google Play right now.');
          offerErr.code = 'OFFER_TOKEN_MISSING';
          throw offerErr;
        }
        await ExpoIap.requestPurchase({
          request: {
            google: {
              skus: [sku],
              ...(obfuscatedAccountId ? { obfuscatedAccountId } : {}),
              subscriptionOffers: [{ sku, offerToken }],
            },
          },
          type: 'subs',
        });
      } else {
        await ExpoIap.requestPurchase({
          request: {
            google: {
              skus: [sku],
              ...(obfuscatedAccountId ? { obfuscatedAccountId } : {}),
            },
          },
          type: 'in-app',
        });
      }
    } catch (reqErr) {
      if (/disconnected|service.?unavailable/i.test(String(reqErr?.message || reqErr?.code || ''))) {
        connected = false;
      }
      if (activeCheckout) {
        clearTimeout(activeCheckout.timeoutId);
        activeCheckout = null;
      }
      if (isUserCancelledPlayError(reqErr)) {
        reportPlayAttemptFailure({
          sku,
          context,
          code: 'USER_CANCELLED',
          message: 'User cancelled the Google Play billing sheet.',
        });
        const cancelErr = new Error('Purchase cancelled');
        cancelErr.code = 'USER_CANCELLED';
        cancelErr.cancelled = true;
        reject(cancelErr);
        return;
      }
      reportPlayAttemptFailure({
        sku,
        context,
        code: reqErr?.code || 'PLAY_REQUEST_ERROR',
        message: reqErr?.message || 'Failed to start Google Play checkout.',
      });
      reject(reqErr);
    }
  });
}
