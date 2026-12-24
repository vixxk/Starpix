const asyncHandler = require('../utils/asyncHandler');
const User = require('../models/User');
const generateToken = require('../utils/generateToken');
const { verifyGoogleIdToken } = require('../services/googleAuthService');
const { permanentlyDeleteUserAccount } = require('../services/accountDeletionService');
const { BRAND } = require('../config/brand');

const serializeAuthUser = (user, isNewUser = false) => ({
  _id: user._id,
  id: user._id,
  googleId: user.googleId || '',
  email: user.email,
  authProvider: user.authProvider || 'google',
  name: user.name,
  profilePhoto: user.profilePhoto || '',
  isPremium: user.isPremium,
  credits: user.credits ?? 0,
  subscriptionStatus: user.subscriptionStatus,
  subscriptionPlan: user.subscriptionPlan,
  subscriptionExpiresAt: user.subscriptionExpiresAt,
  vipGrantedBy: user.vipGrantedBy,
  favorites: user.favorites,
  isNewUser,
});

// @desc    Sign in or sign up using verified Google OAuth ID token
// @route   POST /api/auth/google
// @access  Public
const googleAuth = asyncHandler(async (req, res) => {
  const { idToken } = req.body || {};

  let googleProfile;
  try {
    googleProfile = await verifyGoogleIdToken(idToken);
  } catch (err) {
    return res.status(err.statusCode || 401).json({
      success: false,
      code: err.code || 'GOOGLE_AUTH_FAILED',
      message: err.message || 'Google sign-in failed. Please try again.',
    });
  }

  const { googleId, email, name, picture } = googleProfile;
  let user = await User.findOne({ $or: [{ googleId }, { email }] });
  let isNewUser = false;

  if (user && user.isDeleted) {
    await User.deleteOne({ _id: user._id });
    user = null;
  }

  if (!user) {
    const fallbackName = email.split('@')[0] || BRAND.defaultUserName;
    user = await User.create({
      googleId,
      email,
      authProvider: 'google',
      name: name || fallbackName,
      profilePhoto: picture || '',
      lastLoginAt: new Date(),
    });
    isNewUser = true;
  } else {
    if (!user.googleId) {
      user.googleId = googleId;
    }
    if (user.email !== email) {
      user.email = email;
    }
    if (!user.name && name) {
      user.name = name;
    }
    if (!user.profilePhoto && picture) {
      user.profilePhoto = picture;
    }
    user.lastLoginAt = new Date();
    await user.save();
  }

  const token = generateToken(user._id, 'user', '3650d');
  res.status(200).json({
    success: true,
    message: isNewUser ? 'Account created successfully' : 'Authentication successful',
    data: {
      user: serializeAuthUser(user, isNewUser),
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

  if (req.body.name !== undefined) user.name = String(req.body.name).trim();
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
    reason: req.body?.reason || 'Mobile App User Request',
    deletedVia: 'mobile_app_api',
    deletePurchases: true,
  });

  res.status(200).json({
    success: true,
    message: 'Your account has been deleted immediately.',
  });
});

module.exports = {
  googleAuth,
  getMe,
  updateProfile,
  deleteAccount,
};
