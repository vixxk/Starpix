const crypto = require('crypto');
const OtpCode = require('../models/OtpCode');
const {
  Fast2SmsError,
  getFast2SmsConfig,
  generateSixDigitOtp,
  hashOtpCode,
  sendOtpViaFast2Sms,
} = require('./fast2smsService');

const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const OTP_MAX_VERIFY_ATTEMPTS = 5;

function getDemoOtpForPhone(fullPhone) {
  const demoCode = String(process.env.OTP_DEMO_CODE || '').trim();
  const rawPhones = String(process.env.OTP_DEMO_PHONES || '').trim();
  if (!/^\d{6}$/.test(demoCode) || !rawPhones) return null;

  const allowed = rawPhones
    .split(',')
    .map((p) => p.replace(/\s+/g, ''))
    .filter(Boolean);
  const normalizedTarget = String(fullPhone || '').replace(/\s+/g, '');
  const matched = allowed.some(
    (entry) => entry === normalizedTarget || normalizedTarget.endsWith(entry)
  );
  return matched ? demoCode : null;
}

function getOtpCooldownWaitSeconds(otpRecord) {
  if (!otpRecord || !otpRecord.lastSentAt) return 0;
  const elapsedMs = Date.now() - new Date(otpRecord.lastSentAt).getTime();
  if (elapsedMs >= OTP_RESEND_COOLDOWN_MS) return 0;
  return Math.max(1, Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000));
}

async function issueOtpCode({ fullPhone, phoneNumber, countryCode = '+91', purpose = 'auth' }) {
  const existingOtp = await OtpCode.findOne({ phoneNumber: fullPhone });
  const waitSec = getOtpCooldownWaitSeconds(existingOtp);
  if (waitSec > 0) {
    return {
      ok: false,
      status: 429,
      code: 'OTP_COOLDOWN',
      waitSec,
      existingPurpose: existingOtp?.purpose || 'auth',
      message: `Please wait ${waitSec}s before requesting another OTP.`,
    };
  }

  const demoOtp = getDemoOtpForPhone(fullPhone);
  const otp = demoOtp || generateSixDigitOtp();
  const { expiryMinutes } = getFast2SmsConfig();
  let deliveryResult = { delivered: false, devFallback: false, requestId: 'demo' };

  if (!demoOtp) {
    try {
      deliveryResult = await sendOtpViaFast2Sms({ phoneNumber, countryCode, otp });
    } catch (smsErr) {
      if (smsErr instanceof Fast2SmsError) {
        return {
          ok: false,
          status: smsErr.statusCode,
          code: smsErr.code,
          message: smsErr.message,
        };
      }
      throw smsErr;
    }
  }

  const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);
  await OtpCode.findOneAndUpdate(
    { phoneNumber: fullPhone },
    {
      phoneNumber: fullPhone,
      otpHash: hashOtpCode(fullPhone, otp),
      purpose,
      attempts: 0,
      lastSentAt: new Date(),
      expiresAt,
    },
    { upsert: true, new: true }
  );

  return {
    ok: true,
    expiresInSeconds: expiryMinutes * 60,
    expiryMinutes,
    resendCooldownSeconds: Math.ceil(OTP_RESEND_COOLDOWN_MS / 1000),
    delivered: Boolean(deliveryResult?.delivered),
    devFallback: Boolean(deliveryResult?.devFallback),
    usedDemoOtp: Boolean(demoOtp),
  };
}

async function verifyAndConsumeOtp(fullPhone, submittedOtp, { expectedPurpose = null } = {}) {
  const cleanOtp = String(submittedOtp || '').trim();
  if (!/^\d{6}$/.test(cleanOtp)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_OTP_FORMAT',
      message: 'Please enter a valid 6-digit OTP code',
    };
  }

  const otpRecord = await OtpCode.findOne({ phoneNumber: fullPhone });
  if (!otpRecord || otpRecord.expiresAt <= new Date()) {
    if (otpRecord) {
      await OtpCode.deleteOne({ _id: otpRecord._id });
    }
    return {
      ok: false,
      status: 400,
      code: 'OTP_EXPIRED',
      message: 'OTP has expired or was not requested. Please request a new OTP.',
    };
  }

  const recordPurpose = otpRecord.purpose || 'auth';
  if (expectedPurpose && recordPurpose !== expectedPurpose) {
    return {
      ok: false,
      status: 400,
      code: 'OTP_PURPOSE_MISMATCH',
      message: 'No active verification OTP found for this request. Please request a new OTP.',
    };
  }

  if (otpRecord.attempts >= OTP_MAX_VERIFY_ATTEMPTS) {
    return {
      ok: false,
      status: 429,
      code: 'OTP_MAX_ATTEMPTS',
      message: 'Too many incorrect OTP attempts. Please request a new OTP.',
    };
  }

  const expectedBuf = Buffer.from(otpRecord.otpHash, 'hex');
  const actualBuf = Buffer.from(hashOtpCode(fullPhone, cleanOtp), 'hex');
  const isMatch = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

  if (!isMatch) {
    otpRecord.attempts += 1;
    await otpRecord.save();
    const remainingAttempts = Math.max(0, OTP_MAX_VERIFY_ATTEMPTS - otpRecord.attempts);
    return {
      ok: false,
      status: 400,
      code: 'INVALID_OTP',
      remainingAttempts,
      message:
        remainingAttempts > 0
          ? `Invalid OTP code. Please check and try again (${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} left).`
          : 'Too many incorrect OTP attempts. Please request a new OTP.',
    };
  }

  await OtpCode.deleteOne({ _id: otpRecord._id });
  return { ok: true };
}

module.exports = {
  OTP_RESEND_COOLDOWN_MS,
  OTP_MAX_VERIFY_ATTEMPTS,
  getDemoOtpForPhone,
  getOtpCooldownWaitSeconds,
  issueOtpCode,
  verifyAndConsumeOtp,
};

