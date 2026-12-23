const crypto = require('crypto');
const { BRAND } = require('../config/brand');

const FAST2SMS_BULK_V2_URL = 'https://www.fast2sms.com/dev/bulkV2';
const FAST2SMS_ROUTE = 'dlt';
const DEFAULT_DLT_SENDER_ID = 'MNVSUT';
const DEFAULT_DLT_MESSAGE_ID = '232204';
const OTP_EXPIRY_MINUTES = 10;

class Fast2SmsError extends Error {
  constructor(message, { statusCode = 502, code = 'SMS_SEND_FAILED', details = null } = {}) {
    super(message);
    this.name = 'Fast2SmsError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/**
 * Normalize phone number to 10 digits for Fast2SMS Indian mobile delivery.
 */
function normalizeFast2SmsNumber(phoneNumber = '', countryCode = '+91') {
  const rawDigits = String(phoneNumber || '').replace(/\D/g, '');
  const ccDigits = String(countryCode || '').replace(/\D/g, '');

  let localDigits = rawDigits;
  if (ccDigits && localDigits.length > 10 && localDigits.startsWith(ccDigits)) {
    localDigits = localDigits.slice(ccDigits.length);
  }
  if (localDigits.length > 10) {
    localDigits = localDigits.slice(-10);
  }
  return localDigits;
}

function getFast2SmsConfig() {
  const rawRoute = String(process.env.FAST2SMS_ROUTE || FAST2SMS_ROUTE).trim().toLowerCase();
  const route = rawRoute === 'q' ? 'q' : 'dlt';
  return {
    apiKey: String(process.env.FAST2SMS_API_KEY || '').trim(),
    route,
    senderId: String(process.env.FAST2SMS_SENDER_ID || DEFAULT_DLT_SENDER_ID).trim(),
    messageId: String(process.env.FAST2SMS_MESSAGE_ID || DEFAULT_DLT_MESSAGE_ID).trim(),
    expiryMinutes: OTP_EXPIRY_MINUTES,
  };
}

function isFast2SmsConfigured(config = getFast2SmsConfig()) {
  const key = config.apiKey;
  return Boolean(key && key !== 'your_fast2sms_api_key' && !key.startsWith('mock_') && !key.startsWith('your_'));
}

function generateSixDigitOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtpCode(fullPhone, otp) {
  const secret = process.env.JWT_SECRET || BRAND.slug || 'starpix_otp_secret';
  return crypto
    .createHmac('sha256', secret)
    .update(`${String(fullPhone)}:${String(otp).trim()}`)
    .digest('hex');
}

function buildFast2SmsPayload({ numbers, otp, config }) {
  if (config.route === 'q') {
    return {
      route: 'q',
      message: `Your ${BRAND.name} verification code is ${otp}. Valid for ${config.expiryMinutes} minutes.`,
      numbers,
    };
  }
  return {
    route: 'dlt',
    sender_id: config.senderId,
    message: config.messageId,
    variables_values: String(otp),
    numbers,
  };
}

/**
 * Send a 6-digit OTP via Fast2SMS bulkV2 DLT API (`route=dlt`).
 * Falls back to console logging only in non-production environments when FAST2SMS_API_KEY is unset.
 */
async function sendOtpViaFast2Sms({ phoneNumber, countryCode = '+91', otp, fetchImpl = fetch }) {
  const numbers = normalizeFast2SmsNumber(phoneNumber, countryCode);
  if (!/^\d{10}$/.test(numbers)) {
    throw new Fast2SmsError('Please enter a valid 10-digit mobile number.', {
      statusCode: 400,
      code: 'INVALID_PHONE_NUMBER',
    });
  }

  const config = getFast2SmsConfig();

  if (!isFast2SmsConfigured(config)) {
    if (process.env.NODE_ENV === 'production') {
      throw new Fast2SmsError(
        'OTP SMS service is not configured on the server. Please set FAST2SMS_API_KEY.',
        { statusCode: 503, code: 'FAST2SMS_NOT_CONFIGURED' }
      );
    }
    console.log(`[Fast2SMS Dev Fallback] OTP for ${countryCode} ${numbers}: ${otp}`);
    return {
      delivered: false,
      devFallback: true,
      requestId: 'dev_fallback',
    };
  }

  if (config.route === 'dlt' && (!config.senderId || !config.messageId)) {
    throw new Fast2SmsError(
      'OTP SMS service is temporarily unavailable. Please try again later.',
      { statusCode: 503, code: 'FAST2SMS_DLT_NOT_CONFIGURED' }
    );
  }

  const payload = buildFast2SmsPayload({ numbers, otp, config });

  let response;
  try {
    const fetchOptions = {
      method: 'POST',
      headers: {
        authorization: config.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    };
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      fetchOptions.signal = AbortSignal.timeout(15000);
    }
    response = await fetchImpl(FAST2SMS_BULK_V2_URL, fetchOptions);
  } catch (networkErr) {
    throw new Fast2SmsError(
      'Unable to reach OTP SMS provider right now. Please try again in a moment.',
      {
        statusCode: 502,
        code: 'FAST2SMS_NETWORK_ERROR',
        details: networkErr?.message || String(networkErr),
      }
    );
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.return !== true) {
    const providerMsg = Array.isArray(data?.message)
      ? data.message.join(', ')
      : data?.message || 'Failed to send OTP SMS via Fast2SMS.';
    console.error('[Fast2SMS Error]', {
      route: config.route,
      status: response.status,
      statusCode: data?.status_code,
      message: providerMsg,
    });
    throw new Fast2SmsError(
      'Unable to send OTP right now. Please try again in a few minutes.',
      {
        statusCode: 502,
        code: 'FAST2SMS_API_ERROR',
        details: data,
      }
    );
  }

  return {
    delivered: true,
    devFallback: false,
    requestId: data.request_id || '',
  };
}

module.exports = {
  Fast2SmsError,
  FAST2SMS_ROUTE,
  DEFAULT_DLT_SENDER_ID,
  DEFAULT_DLT_MESSAGE_ID,
  OTP_EXPIRY_MINUTES,
  normalizeFast2SmsNumber,
  getFast2SmsConfig,
  isFast2SmsConfigured,
  generateSixDigitOtp,
  hashOtpCode,
  buildFast2SmsPayload,
  sendOtpViaFast2Sms,
};
