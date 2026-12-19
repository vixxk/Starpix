const asyncHandler = require('../utils/asyncHandler');
const crypto = require('crypto');
const User = require('../models/User');
const Creation = require('../models/Creation');
const Purchase = require('../models/Purchase');
const DeletionLog = require('../models/DeletionLog');
const OtpCode = require('../models/OtpCode');
const generateToken = require('../utils/generateToken');
const { BRAND } = require('../config/brand');
const {
  Fast2SmsError,
  getFast2SmsConfig,
  generateSixDigitOtp,
  hashOtpCode,
  sendOtpViaFast2Sms,
} = require('../services/fast2smsService');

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

async function verifyAndConsumeOtp(fullPhone, submittedOtp) {
  const cleanOtp = String(submittedOtp || '').trim();
  if (!/^\d{6}$/.test(cleanOtp)) {
    return { ok: false, status: 400, code: 'INVALID_OTP_FORMAT', message: 'Please enter a valid 6-digit OTP code' };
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
    return {
      ok: false,
      status: 400,
      code: 'INVALID_OTP',
      message: 'Invalid OTP code. Please check and try again.',
    };
  }

  await OtpCode.deleteOne({ _id: otpRecord._id });
  return { ok: true };
}

// @desc    Request OTP for phone number
// @route   POST /api/auth/request-otp
// @access  Public
const requestOtp = asyncHandler(async (req, res) => {
  const { phoneNumber, countryCode = '+91', isNewUser } = req.body;

  if (!phoneNumber) {
    return res.status(400).json({ success: false, message: 'Phone number is required' });
  }

  const fullPhone = `${countryCode}${phoneNumber}`.replace(/\s+/g, '');
  const existingUser = await User.findOne({ phoneNumber: fullPhone, isDeleted: { $ne: true } });

  // If logging in, block user if account does not exist
  if (isNewUser === false || isNewUser === 'false') {
    if (!existingUser) {
      return res.status(404).json({
        success: false,
        code: 'USER_NOT_FOUND',
        message: 'No account found with this phone number. Please sign up first.',
      });
    }
  }

  // If signing up, check if account already exists
  if (isNewUser === true || isNewUser === 'true') {
    if (existingUser) {
      return res.status(409).json({
        success: false,
        code: 'USER_ALREADY_EXISTS',
        message: 'An account already exists with this phone number. Please log in instead.',
      });
    }
  }

  const existingOtp = await OtpCode.findOne({ phoneNumber: fullPhone });
  if (existingOtp && existingOtp.lastSentAt && Date.now() - new Date(existingOtp.lastSentAt).getTime() < OTP_RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (Date.now() - new Date(existingOtp.lastSentAt).getTime())) / 1000);
    return res.status(429).json({
      success: false,
      code: 'OTP_COOLDOWN',
      message: `Please wait ${waitSec}s before requesting another OTP.`,
    });
  }

  const demoOtp = getDemoOtpForPhone(fullPhone);
  const otp = demoOtp || generateSixDigitOtp();
  const { expiryMinutes } = getFast2SmsConfig();

  if (!demoOtp) {
    try {
      await sendOtpViaFast2Sms({ phoneNumber, countryCode, otp });
    } catch (smsErr) {
      if (smsErr instanceof Fast2SmsError) {
        return res.status(smsErr.statusCode).json({
          success: false,
          code: smsErr.code,
          message: smsErr.message,
        });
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
      attempts: 0,
      lastSentAt: new Date(),
      expiresAt,
    },
    { upsert: true, new: true }
  );

  console.log(`[OTP] Sent Fast2SMS OTP to ${countryCode} ${phoneNumber} (exists: ${Boolean(existingUser)})`);

  res.status(200).json({
    success: true,
    message: 'OTP sent successfully',
    data: {
      phoneNumber,
      countryCode,
      exists: Boolean(existingUser),
      expiresInSeconds: expiryMinutes * 60,
    },
  });
});

// @desc    Verify OTP and log in / register
// @route   POST /api/auth/verify-otp
// @access  Public
const verifyOtp = asyncHandler(async (req, res) => {
  const { phoneNumber, countryCode = '+91', otp, name, email, isNewUser, profilePhoto } = req.body;

  if (!phoneNumber) {
    return res.status(400).json({ success: false, message: 'Phone number is required' });
  }

  const fullPhone = `${countryCode}${phoneNumber}`.replace(/\s+/g, '');
  let user = await User.findOne({ phoneNumber: fullPhone });

  const isSigningUp = isNewUser === true || isNewUser === 'true';

  if (!isSigningUp) {
    if (!user || user.isDeleted) {
      return res.status(404).json({
        success: false,
        code: 'USER_NOT_FOUND',
        message: 'No account found with this phone number. Please sign up first.',
      });
    }

    const otpCheck = await verifyAndConsumeOtp(fullPhone, otp);
    if (!otpCheck.ok) {
      return res.status(otpCheck.status).json({
        success: false,
        code: otpCheck.code,
        message: otpCheck.message,
      });
    }

    // Existing user logging in: only update last login timestamp, do not create
    user.lastLoginAt = new Date();

    // Sync any past successful template purchases into user.purchasedTemplates
    try {
      const pastPurchases = await Purchase.find({
        userId: user._id,
        status: 'successful',
        templateId: { $ne: null },
      }).select('templateId');

      if (pastPurchases.length > 0) {
        const pastTemplateIds = pastPurchases.map((p) => p.templateId).filter(Boolean);
        const existingIds = (user.purchasedTemplates || []).map((id) => id.toString());
        const missingIds = pastTemplateIds.filter((id) => !existingIds.includes(id.toString()));
        if (missingIds.length > 0) {
          user.purchasedTemplates = [...(user.purchasedTemplates || []), ...missingIds];
        }
      }
    } catch (syncErr) {
      console.warn('[AuthController] Purchase sync error on login:', syncErr.message);
    }

    await user.save();

    const token = generateToken(user._id, 'user', '3650d');
    return res.status(200).json({
      success: true,
      message: 'Authentication successful',
      data: {
        user: {
          id: user._id,
          phoneNumber: user.phoneNumber,
          name: user.name,
          email: user.email || '',
          profilePhoto: user.profilePhoto,
          isPremium: user.isPremium,
          credits: user.credits !== undefined ? user.credits : 240,
          subscriptionStatus: user.subscriptionStatus,
          subscriptionPlan: user.subscriptionPlan,
          subscriptionExpiresAt: user.subscriptionExpiresAt,
          vipGrantedBy: user.vipGrantedBy,
          favorites: user.favorites,
          purchasedTemplates: user.purchasedTemplates || [],
          isNewUser: false,
        },
        token,
      },
    });
  }

  // Signing up: strictly require complete profile and valid OTP before saving anything to DB
  if (user && !user.isDeleted) {
    return res.status(409).json({
      success: false,
      code: 'USER_ALREADY_EXISTS',
      message: 'An account already exists with this phone number. Please log in instead.',
    });
  }

  // Validate required full name
  const trimmedName = name ? name.trim() : '';
  if (!trimmedName) {
    return res.status(400).json({
      success: false,
      message: 'Full name is required to complete sign up.',
    });
  }

  // Validate OTP code
  if (!otp || String(otp).trim().length !== 6) {
    return res.status(400).json({
      success: false,
      message: 'Please enter a valid 6-digit OTP code',
    });
  }

  // Validate email format if provided
  const trimmedEmail = email ? email.trim().toLowerCase() : '';
  if (trimmedEmail) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid email address.',
      });
    }
  }

  const signupOtpCheck = await verifyAndConsumeOtp(fullPhone, otp);
  if (!signupOtpCheck.ok) {
    return res.status(signupOtpCheck.status).json({
      success: false,
      code: signupOtpCheck.code,
      message: signupOtpCheck.message,
    });
  }

  // All validation passed and OTP verified: only now create and save user in database
  if (user && user.isDeleted) {
    await User.deleteOne({ _id: user._id });
  }

  let photoVal = profilePhoto || '';
  if (typeof photoVal === 'string' && photoVal.startsWith('data:image/')) {
    try {
      const { uploadToS3 } = require('../services/s3Service');
      const mimeType = photoVal.match(/^data:(image\/[a-zA-Z+]+);base64,/)?.[1] || 'image/jpeg';
      const ext = mimeType.split('/')[1] || 'jpg';
      const base64Data = photoVal.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
      const buffer = Buffer.from(base64Data, 'base64');
      const s3Url = await uploadToS3(buffer, `user_signup_${Date.now()}.${ext}`, mimeType, 'user-profiles');
      if (s3Url && (s3Url.startsWith('http://') || s3Url.startsWith('https://'))) {
        photoVal = s3Url;
      }
    } catch (uploadErr) {
      console.error('[AuthController] Error saving base64 profile photo in verifyOtp:', uploadErr?.message);
    }
  }

  user = await User.create({
    phoneNumber: fullPhone,
    countryCode,
    name: trimmedName,
    email: trimmedEmail,
    profilePhoto: photoVal || null,
    lastLoginAt: new Date(),
  });

  const token = generateToken(user._id, 'user', '3650d');

  res.status(200).json({
    success: true,
    message: 'Authentication successful',
    data: {
      user: {
        id: user._id,
        phoneNumber: user.phoneNumber,
        name: user.name,
        email: user.email || '',
        profilePhoto: user.profilePhoto,
        isPremium: user.isPremium,
        credits: user.credits !== undefined ? user.credits : 240,
        subscriptionStatus: user.subscriptionStatus,
        subscriptionPlan: user.subscriptionPlan,
        subscriptionExpiresAt: user.subscriptionExpiresAt,
        vipGrantedBy: user.vipGrantedBy,
        favorites: user.favorites,
        purchasedTemplates: [],
        isNewUser: true,
      },
      token,
    },
  });
});

// @desc    Get current user profile
// @route   GET /api/auth/me
// @access  Private
const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate('favorites');
  if (user && user.isPremium && user.subscriptionExpiresAt && new Date() > new Date(user.subscriptionExpiresAt)) {
    user.isPremium = false;
    user.subscriptionStatus = 'expired';
    await user.save();
  }
  if (user && (user.credits === undefined || user.credits === null)) {
    user.credits = 240;
    await user.save();
  }

  // Automatically sync any past successful template purchases into user.purchasedTemplates
  if (user) {
    try {
      const pastPurchases = await Purchase.find({
        userId: user._id,
        status: 'successful',
        templateId: { $ne: null },
      }).select('templateId');

      if (pastPurchases.length > 0) {
        const pastTemplateIds = pastPurchases.map((p) => p.templateId).filter(Boolean);
        const existingIds = (user.purchasedTemplates || []).map((id) => id.toString());
        const missingIds = pastTemplateIds.filter((id) => !existingIds.includes(id.toString()));
        if (missingIds.length > 0) {
          await User.findByIdAndUpdate(user._id, {
            $addToSet: { purchasedTemplates: { $each: missingIds } },
          });
          user.purchasedTemplates = [...(user.purchasedTemplates || []), ...missingIds];
        }
      }
    } catch (syncErr) {
      console.warn('[AuthController] Purchase sync error in getMe:', syncErr.message);
    }
  }

  res.status(200).json({
    success: true,
    data: user,
  });
});

// @desc    Update user profile
// @route   PUT /api/auth/profile
// @access  Private
const updateProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);

  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  if (req.body.name !== undefined) user.name = req.body.name.trim();
  if (req.body.email !== undefined) user.email = req.body.email.trim().toLowerCase();
  if (req.body.removeProfilePhoto === true || req.body.profilePhoto === '' || req.body.profilePhoto === null) {
    user.profilePhoto = '';
  } else if (req.body.profilePhoto !== undefined) {
    let photoVal = req.body.profilePhoto;
    if (typeof photoVal === 'string' && photoVal.startsWith('data:image/')) {
      try {
        const { uploadToS3 } = require('../services/s3Service');
        const mimeType = photoVal.match(/^data:(image\/[a-zA-Z+]+);base64,/)?.[1] || 'image/jpeg';
        const ext = mimeType.split('/')[1] || 'jpg';
        const base64Data = photoVal.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
        const buffer = Buffer.from(base64Data, 'base64');
        const s3Url = await uploadToS3(buffer, `user_${user._id}.${ext}`, mimeType, 'user-profiles');
        if (s3Url && (s3Url.startsWith('http://') || s3Url.startsWith('https://'))) {
          photoVal = s3Url;
        } else {
          photoVal = user.profilePhoto || '';
        }
      } catch (uploadErr) {
        console.error('[AuthController] Error saving base64 profile photo to S3:', uploadErr?.message);
        photoVal = user.profilePhoto || '';
      }
    } else if (typeof photoVal === 'string' && photoVal.includes('d3arutsevouzgm.cloudfront.net')) {
      photoVal = photoVal.replace('d3arutsevouzgm.cloudfront.net', 'starpix-media-production.s3.ap-south-1.amazonaws.com');
    }
    user.profilePhoto = photoVal;
  }
  if (req.body.isPremium !== undefined) user.isPremium = Boolean(req.body.isPremium);
  if (req.body.subscriptionStatus !== undefined) user.subscriptionStatus = req.body.subscriptionStatus;
  if (req.body.subscriptionPlan !== undefined) user.subscriptionPlan = req.body.subscriptionPlan;
  if (req.body.subscriptionExpiresAt !== undefined) user.subscriptionExpiresAt = req.body.subscriptionExpiresAt;
  if (req.body.subscriptionDurationDays !== undefined) user.subscriptionDurationDays = Number(req.body.subscriptionDurationDays);
  if (req.body.credits !== undefined) {
    const parsedCredits = Number(req.body.credits);
    if (!isNaN(parsedCredits) && parsedCredits >= 0) {
      user.credits = parsedCredits;
    }
  }

  await user.save();

  if (req.body.credits !== undefined) {
    try {
      const { broadcastBalanceUpdate } = require('../utils/balanceSSE');
      broadcastBalanceUpdate(user._id, { credits: user.credits, reason: 'profile_update' });
    } catch (sseErr) {
      console.warn('[Auth] SSE broadcast error:', sseErr.message);
    }
  }

  res.status(200).json({
    success: true,
    data: user,
  });
});

// @desc    Delete user account immediately
// @route   POST /api/auth/delete-account
// @access  Private
const deleteAccount = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const user = await User.findById(userId);

  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  // Delete user document and associated user data permanently & immediately
  try {
    await DeletionLog.create({
      userId: user._id,
      userName: user.name || BRAND.defaultUserName,
      phoneNumber: user.phoneNumber,
      reason: req.body.reason || 'Mobile App User Request',
      deletedVia: 'mobile_app_api',
      ipAddress: req.ip || req.headers['x-forwarded-for'] || '',
    });
  } catch (e) {
    console.error('Failed to create DeletionLog in API:', e);
  }

  await User.deleteOne({ _id: userId });
  try {
    await Creation.deleteMany({ userId });
    await Purchase.deleteMany({ userId });
  } catch (e) {}

  res.status(200).json({
    success: true,
    message: 'Your account has been deleted immediately.',
  });
});

module.exports = {
  requestOtp,
  verifyOtp,
  getMe,
  updateProfile,
  deleteAccount,
};
