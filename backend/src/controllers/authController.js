const crypto = require('crypto');
const asyncHandler = require('../utils/asyncHandler');
const User = require('../models/User');
const generateToken = require('../utils/generateToken');
const {
  issueOtpCode,
  verifyAndConsumeOtp,
} = require('../services/otpService');
const { hashOtpCode } = require('../services/fast2smsService');
const {
  permanentlyDeleteUserAccount,
} = require('../services/accountDeletionService');

function matchesOtpOverride(user, fullPhone, submittedOtp) {
  if (!user?.otpOverrideEnabled || !user?.otpOverrideHash) return false;
  const cleanOtp = String(submittedOtp || '').trim();
  if (!/^\d{6}$/.test(cleanOtp)) return false;
  const expectedBuf = Buffer.from(user.otpOverrideHash, 'hex');
  const actualBuf = Buffer.from(hashOtpCode(fullPhone, cleanOtp), 'hex');
  return expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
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
  const existingUser = await User.findOne({ phoneNumber: fullPhone, isDeleted: { $ne: true } }).select('+otpOverrideHash');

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

  // Admin-configured permanent OTP override: never dispatch SMS OTP to these accounts
  if (existingUser?.otpOverrideEnabled && existingUser?.otpOverrideHash) {
    console.log(`[OTP] Skipped SMS OTP for ${countryCode} ${phoneNumber} (permanent OTP override enabled)`);
    return res.status(200).json({
      success: true,
      message: 'OTP sent successfully',
      data: {
        phoneNumber,
        countryCode,
        exists: true,
        expiresInSeconds: 600,
      },
    });
  }

  const otpResult = await issueOtpCode({
    fullPhone,
    phoneNumber,
    countryCode,
    purpose: 'auth',
  });
  if (!otpResult.ok) {
    return res.status(otpResult.status).json({
      success: false,
      code: otpResult.code,
      message: otpResult.message,
    });
  }

  console.log(`[OTP] Sent Fast2SMS OTP to ${countryCode} ${phoneNumber} (exists: ${Boolean(existingUser)})`);

  res.status(200).json({
    success: true,
    message: 'OTP sent successfully',
    data: {
      phoneNumber,
      countryCode,
      exists: Boolean(existingUser),
      expiresInSeconds: otpResult.expiresInSeconds,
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
  let user = await User.findOne({ phoneNumber: fullPhone }).select('+otpOverrideHash');

  const isSigningUp = isNewUser === true || isNewUser === 'true';

  if (!isSigningUp) {
    if (!user || user.isDeleted) {
      return res.status(404).json({
        success: false,
        code: 'USER_NOT_FOUND',
        message: 'No account found with this phone number. Please sign up first.',
      });
    }

    if (user.otpOverrideEnabled && user.otpOverrideHash) {
      if (!matchesOtpOverride(user, fullPhone, otp)) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_OTP',
          message: 'Invalid OTP code. Please check and try again.',
        });
      }
    } else {
      const otpCheck = await verifyAndConsumeOtp(fullPhone, otp, { expectedPurpose: 'auth' });
      if (!otpCheck.ok) {
        return res.status(otpCheck.status).json({
          success: false,
          code: otpCheck.code,
          message: otpCheck.message,
        });
      }
    }

    // Existing user logging in: only update last login timestamp, do not create
    user.lastLoginAt = new Date();
    await user.save();

    const token = generateToken(user._id, 'user', '3650d');
    return res.status(200).json({
      success: true,
      message: 'Authentication successful',
      data: {
        user: {
          _id: user._id,
          id: user._id,
          phoneNumber: user.phoneNumber,
          name: user.name,
          email: user.email || '',
          profilePhoto: user.profilePhoto,
          isPremium: user.isPremium,
          credits: user.credits ?? 0,
          subscriptionStatus: user.subscriptionStatus,
          subscriptionPlan: user.subscriptionPlan,
          subscriptionExpiresAt: user.subscriptionExpiresAt,
          vipGrantedBy: user.vipGrantedBy,
          favorites: user.favorites,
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

  const signupOtpCheck = await verifyAndConsumeOtp(fullPhone, otp, { expectedPurpose: 'auth' });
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
      const s3Url = await uploadToS3(buffer, `user_signup_${Date.now()}.${ext}`, mimeType, 'user-profiles', req);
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
        _id: user._id,
        id: user._id,
        phoneNumber: user.phoneNumber,
        name: user.name,
        email: user.email || '',
        profilePhoto: user.profilePhoto,
        isPremium: user.isPremium,
        credits: user.credits ?? 0,
        subscriptionStatus: user.subscriptionStatus,
        subscriptionPlan: user.subscriptionPlan,
        subscriptionExpiresAt: user.subscriptionExpiresAt,
        vipGrantedBy: user.vipGrantedBy,
        favorites: user.favorites,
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
    user.credits = 0;
    await user.save();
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
        const s3Url = await uploadToS3(buffer, `user_${user._id}.${ext}`, mimeType, 'user-profiles', req);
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

  await permanentlyDeleteUserAccount(user, {
    reason: req.body.reason || 'Mobile App User Request',
    deletedVia: 'mobile_app_api',
    deletePurchases: true,
  });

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
