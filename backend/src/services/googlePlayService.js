const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { BRAND } = require('../config/brand');
const ANDROID_PUBLISHER_SCOPE = 'https://www.googleapis.com/auth/androidpublisher';
const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ANDROID_PUBLISHER_BASE_URL = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications';

let cachedAccessToken = null;
let cachedAccessTokenExpiresAt = 0;
let cachedCredentialFingerprint = '';

/**
 * Custom error carrying an HTTP status code and machine-readable error code
 * so payment controllers can translate Play verification issues cleanly.
 */
class GooglePlayVerificationError extends Error {
  constructor(message, { statusCode = 400, code = 'PLAY_VERIFICATION_FAILED', details = null } = {}) {
    super(message);
    this.name = 'GooglePlayVerificationError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/**
 * Resolve expected Android applicationId from environment.
 */
function getExpectedPackageName() {
  // BRAND_SWITCH: Falls back to BRAND.packageName ('com.starpix.app' <-> 'com.statuspix.app')
  return (process.env.GOOGLE_PLAY_PACKAGE_NAME || BRAND.packageName).trim();
}

/**
 * Parse service account JSON credentials from raw JSON, base64-encoded JSON, or file path.
 * Returns null when unconfigured or still set to a mock placeholder.
 */
function loadServiceAccountCredentials(rawValue = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT) {
  const trimmed = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!trimmed || trimmed === 'mock_google_service_account' || trimmed.startsWith('mock_')) {
    return null;
  }

  let jsonText = '';
  if (trimmed.startsWith('{')) {
    jsonText = trimmed;
  } else {
    const resolvedPath = path.isAbsolute(trimmed)
      ? trimmed
      : path.resolve(process.cwd(), trimmed);
    if (fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isFile()) {
      jsonText = fs.readFileSync(resolvedPath, 'utf8');
    } else {
      try {
        const decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim();
        if (decoded.startsWith('{')) {
          jsonText = decoded;
        }
      } catch (_) {
        // Handled cleanly below
      }
    }
  }

  if (!jsonText) {
    throw new GooglePlayVerificationError(
      'Invalid GOOGLE_PLAY_SERVICE_ACCOUNT configuration: expected JSON, base64 JSON, or readable JSON file path.',
      { statusCode: 503, code: 'GOOGLE_PLAY_INVALID_CONFIG' }
    );
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new GooglePlayVerificationError(
      `Invalid GOOGLE_PLAY_SERVICE_ACCOUNT JSON: ${err.message}`,
      { statusCode: 503, code: 'GOOGLE_PLAY_INVALID_CONFIG' }
    );
  }

  if (!parsed?.client_email || !parsed?.private_key) {
    throw new GooglePlayVerificationError(
      'GOOGLE_PLAY_SERVICE_ACCOUNT JSON is missing required client_email or private_key fields.',
      { statusCode: 503, code: 'GOOGLE_PLAY_INVALID_CONFIG' }
    );
  }

  return {
    clientEmail: String(parsed.client_email).trim(),
    privateKey: String(parsed.private_key).replace(/\\n/g, '\n'),
    tokenUri: parsed.token_uri || GOOGLE_OAUTH_TOKEN_URL,
  };
}

/**
 * Returns true if real Google Play Developer API credentials are configured.
 */
function isGooglePlayConfigured() {
  try {
    return Boolean(loadServiceAccountCredentials());
  } catch (_) {
    return false;
  }
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/**
 * Create a short-lived RS256 OAuth2 JWT assertion for Google's Service Account token exchange.
 */
function createServiceAccountJwt(credentials, nowSeconds = Math.floor(Date.now() / 1000)) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: credentials.clientEmail,
      scope: ANDROID_PUBLISHER_SCOPE,
      aud: credentials.tokenUri || GOOGLE_OAUTH_TOKEN_URL,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    })
  );
  const signingInput = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(credentials.privateKey));
  return `${signingInput}.${signature}`;
}

/**
 * Fetch and cache an OAuth2 access token for the Android Publisher API.
 */
async function getAccessToken(credentials, fetchImpl = fetch) {
  const fingerprint = `${credentials.clientEmail}:${credentials.privateKey.length}`;
  if (
    cachedAccessToken &&
    cachedCredentialFingerprint === fingerprint &&
    Date.now() < cachedAccessTokenExpiresAt - 60_000
  ) {
    return cachedAccessToken;
  }

  const assertion = createServiceAccountJwt(credentials);
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const response = await fetchImpl(credentials.tokenUri || GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.access_token) {
    throw new GooglePlayVerificationError(
      payload?.error_description || payload?.error || 'Failed to authenticate Google Play Service Account.',
      { statusCode: 503, code: 'GOOGLE_PLAY_AUTH_FAILED', details: payload }
    );
  }

  cachedAccessToken = payload.access_token;
  cachedCredentialFingerprint = fingerprint;
  cachedAccessTokenExpiresAt = Date.now() + (Number(payload.expires_in) || 3500) * 1000;
  return cachedAccessToken;
}

/**
 * Reset cached OAuth token (useful for credential rotation or tests).
 */
function resetAccessTokenCache() {
  cachedAccessToken = null;
  cachedAccessTokenExpiresAt = 0;
  cachedCredentialFingerprint = '';
}

async function callPlayApi(url, accessToken, { method = 'GET', body = null, fetchImpl = fetch } = {}) {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
  };
  const options = { method, headers };
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const res = await fetchImpl(url, options);
  const text = await res.text();
  let json = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch (_) {
      json = { rawText: text };
    }
  }
  return { ok: res.ok, status: res.status, data: json };
}

/**
 * Acknowledge a Google Play subscription server-side if not yet acknowledged.
 */
async function acknowledgeSubscriptionIfNeeded({ packageName, productId, purchaseToken, accessToken, fetchImpl = fetch }) {
  const url = `${ANDROID_PUBLISHER_BASE_URL}/${encodeURIComponent(packageName)}/purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`;
  const result = await callPlayApi(url, accessToken, { method: 'POST', body: {}, fetchImpl });
  return result.ok;
}

/**
 * Acknowledge a Google Play one-time product server-side if desired.
 */
async function acknowledgeOneTimeProduct({ packageName, productId, purchaseToken, accessToken, fetchImpl = fetch }) {
  const url = `${ANDROID_PUBLISHER_BASE_URL}/${encodeURIComponent(packageName)}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`;
  const result = await callPlayApi(url, accessToken, { method: 'POST', body: {}, fetchImpl });
  return result.ok;
}

/**
 * Consume a Google Play one-time consumable product server-side so it can be purchased again.
 */
async function consumeOneTimeProduct({ packageName, productId, purchaseToken, accessToken, fetchImpl = fetch }) {
  const url = `${ANDROID_PUBLISHER_BASE_URL}/${encodeURIComponent(packageName)}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:consume`;
  const result = await callPlayApi(url, accessToken, { method: 'POST', body: {}, fetchImpl });
  return result.ok;
}

/**
 * Best-effort server-side consumption after entitlement has been saved in MongoDB.
 */
async function consumeOneTimeProductIfNeeded({ packageName, productId, purchaseToken, fetchImpl = fetch }) {
  const credentials = loadServiceAccountCredentials();
  if (!credentials || !purchaseToken || !productId) return false;
  const cleanPkg = (typeof packageName === 'string' && packageName.trim()) ? packageName.trim() : getExpectedPackageName();
  const accessToken = await getAccessToken(credentials, fetchImpl);
  return consumeOneTimeProduct({
    packageName: cleanPkg,
    productId: String(productId).trim(),
    purchaseToken: String(purchaseToken).trim(),
    accessToken,
    fetchImpl,
  });
}

/**
 * Verify a Google Play purchase token against the Google Play Developer API (androidpublisher v3).
 * Supports both one-time products ('inapp') and auto-renewing/prepaid subscriptions ('subs').
 */
async function verifyGooglePlayPurchase({
  productId,
  purchaseToken,
  packageName,
  purchaseType = 'inapp',
  fetchImpl = fetch,
}) {
  const cleanProductId = typeof productId === 'string' ? productId.trim() : '';
  const cleanToken = typeof purchaseToken === 'string' ? purchaseToken.trim() : '';
  const expectedPkg = getExpectedPackageName();
  const cleanPkg = (typeof packageName === 'string' && packageName.trim()) ? packageName.trim() : expectedPkg;

  if (!cleanToken) {
    throw new GooglePlayVerificationError('Google Play purchaseToken is required.', {
      statusCode: 400,
      code: 'PURCHASE_TOKEN_REQUIRED',
    });
  }
  if (!cleanProductId) {
    throw new GooglePlayVerificationError('Google Play productId is required.', {
      statusCode: 400,
      code: 'PRODUCT_ID_REQUIRED',
    });
  }
  if (cleanPkg !== expectedPkg) {
    throw new GooglePlayVerificationError(
      `Invalid Android package name "${cleanPkg}". Expected "${expectedPkg}".`,
      { statusCode: 400, code: 'PACKAGE_NAME_MISMATCH' }
    );
  }

  const credentials = loadServiceAccountCredentials();
  if (!credentials) {
    throw new GooglePlayVerificationError(
      'Google Play purchase verification is not configured on the server yet. Please configure GOOGLE_PLAY_SERVICE_ACCOUNT.',
      { statusCode: 503, code: 'GOOGLE_PLAY_NOT_CONFIGURED' }
    );
  }

  const accessToken = await getAccessToken(credentials, fetchImpl);

  if (purchaseType === 'subs') {
    const subUrl = `${ANDROID_PUBLISHER_BASE_URL}/${encodeURIComponent(cleanPkg)}/purchases/subscriptionsv2/tokens/${encodeURIComponent(cleanToken)}`;
    const subRes = await callPlayApi(subUrl, accessToken, { fetchImpl });
    if (!subRes.ok) {
      const msg = subRes.data?.error?.message || 'Google Play rejected this subscription purchase token.';
      throw new GooglePlayVerificationError(msg, {
        statusCode: subRes.status === 404 || subRes.status === 400 ? 400 : 502,
        code: 'PLAY_SUBSCRIPTION_REJECTED',
        details: subRes.data,
      });
    }

    const data = subRes.data || {};
    const state = data.subscriptionState || '';
    const lineItems = Array.isArray(data.lineItems) ? data.lineItems : [];
    const matchingLineItem = lineItems.find((li) => li.productId === cleanProductId);
    if (!matchingLineItem) {
      throw new GooglePlayVerificationError(
        `Purchase token does not match requested product "${cleanProductId}".`,
        { statusCode: 400, code: 'PRODUCT_ID_MISMATCH', details: data }
      );
    }

    if (state === 'SUBSCRIPTION_STATE_PENDING' || state === 'SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED') {
      throw new GooglePlayVerificationError(
        'Your Google Play payment is still pending confirmation.',
        { statusCode: 402, code: 'PAYMENT_PENDING', details: data }
      );
    }

    const activeStates = new Set([
      'SUBSCRIPTION_STATE_ACTIVE',
      'SUBSCRIPTION_STATE_IN_GRACE_PERIOD',
    ]);
    if (!activeStates.has(state)) {
      throw new GooglePlayVerificationError(
        `Subscription is not in an active state (${state || 'unknown'}).`,
        { statusCode: 400, code: 'SUBSCRIPTION_INACTIVE', details: data }
      );
    }

    if (data.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING') {
      try {
        await acknowledgeSubscriptionIfNeeded({
          packageName: cleanPkg,
          productId: cleanProductId,
          purchaseToken: cleanToken,
          accessToken,
          fetchImpl,
        });
      } catch (ackErr) {
        console.warn('[GooglePlayService] Subscription acknowledge warning:', ackErr.message);
      }
    }

    return {
      verified: true,
      purchaseType: 'subs',
      packageName: cleanPkg,
      productId: cleanProductId,
      orderId: data.latestOrderId || '',
      expiryTime: matchingLineItem.expiryTime || null,
      acknowledgementState: data.acknowledgementState || '',
      raw: data,
    };
  }

  // One-time product verification (purchases.products.get)
  const productUrl = `${ANDROID_PUBLISHER_BASE_URL}/${encodeURIComponent(cleanPkg)}/purchases/products/${encodeURIComponent(cleanProductId)}/tokens/${encodeURIComponent(cleanToken)}`;
  const prodRes = await callPlayApi(productUrl, accessToken, { fetchImpl });

  if (!prodRes.ok) {
    const msg = prodRes.data?.error?.message || 'Google Play rejected this purchase token.';
    throw new GooglePlayVerificationError(msg, {
      statusCode: prodRes.status === 404 || prodRes.status === 400 ? 400 : 502,
      code: 'PLAY_PRODUCT_REJECTED',
      details: prodRes.data,
    });
  }

  const data = prodRes.data || {};
  // purchaseState: 0 = Purchased, 1 = Canceled, 2 = Pending
  if (data.purchaseState === 2) {
    throw new GooglePlayVerificationError(
      'Your Google Play payment is pending approval. Access will unlock automatically once payment settles.',
      { statusCode: 402, code: 'PAYMENT_PENDING', details: data }
    );
  }
  if (data.purchaseState !== 0) {
    throw new GooglePlayVerificationError(
      'This Google Play purchase is canceled or invalid.',
      { statusCode: 400, code: 'PURCHASE_CANCELED', details: data }
    );
  }

  // consumptionState: 0 = Yet to be consumed, 1 = Consumed
  // Reject already-consumed tokens that are not in our database (prevents replay attacks)
  if (data.consumptionState === 1) {
    throw new GooglePlayVerificationError(
      'This Google Play purchase token has already been consumed.',
      { statusCode: 409, code: 'PURCHASE_ALREADY_CONSUMED', details: data }
    );
  }

  return {
    verified: true,
    purchaseType: 'inapp',
    packageName: cleanPkg,
    productId: cleanProductId,
    orderId: data.orderId || '',
    purchaseState: data.purchaseState,
    consumptionState: data.consumptionState,
    acknowledgementState: data.acknowledgementState,
    purchaseTimeMillis: data.purchaseTimeMillis ? Number(data.purchaseTimeMillis) : null,
    isTestPurchase: data.purchaseType === 0,
    regionCode: data.regionCode || '',
    raw: data,
  };
}

module.exports = {
  GooglePlayVerificationError,
  getExpectedPackageName,
  loadServiceAccountCredentials,
  isGooglePlayConfigured,
  createServiceAccountJwt,
  getAccessToken,
  resetAccessTokenCache,
  verifyGooglePlayPurchase,
  acknowledgeSubscriptionIfNeeded,
  acknowledgeOneTimeProduct,
  consumeOneTimeProduct,
  consumeOneTimeProductIfNeeded,
};

