const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { renderAccountDeletionPage } = require('../views/accountDeletionHtml');
const { renderHomePage } = require('../views/homeHtml');
const { renderPrivacyPage } = require('../views/privacyHtml');
const { renderTermsPage } = require('../views/termsHtml');
const { renderRefundPage } = require('../views/refundHtml');
const { renderContentPolicyPage } = require('../views/contentPolicyHtml');
const { renderContactPage } = require('../views/contactHtml');
const { issueOtpCode, verifyAndConsumeOtp } = require('../services/otpService');
const {
  findActiveUserByPhone,
  extractLocalPhoneNumber,
  normalizeDeletionReason,
  permanentlyDeleteUserAccount,
} = require('../services/accountDeletionService');

const getJwtSecret = () => process.env.JWT_SECRET || 'starpix_super_secret_jwt_key_2026_dev';

async function resolveVerifiedTokenUser(rawToken = '') {
  const token = String(rawToken || '').trim();
  if (!token) return null;

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (!decoded || !decoded.id) return null;
    if (decoded.role === 'admin' || decoded.role === 'super_admin') {
      return null;
    }
    return await User.findOne({ _id: decoded.id, isDeleted: { $ne: true } });
  } catch (err) {
    console.warn('Invalid or expired token in /delete URL:', err.message);
    return null;
  }
}

/**
 * GET /
 */
const getHomePage = (req, res) => {
  renderHomePage(req, res);
};

/**
 * GET /privacy, /privacy-policy
 */
const getPrivacyPolicy = (req, res) => {
  renderPrivacyPage(req, res);
};

/**
 * GET /terms, /terms-and-conditions, /terms-of-service, /tos
 */
const getTermsOfService = (req, res) => {
  renderTermsPage(req, res);
};

/**
 * GET /refund, /refund-policy, /cancellation-policy
 */
const getRefundPolicy = (req, res) => {
  renderRefundPage(req, res);
};

/**
 * GET /content-policy, /ai-policy
 */
const getContentPolicy = (req, res) => {
  renderContentPolicyPage(req, res);
};

/**
 * GET /contact, /contact-us, /support
 */
const getContactPage = (req, res) => {
  renderContactPage(req, res);
};

/**
 * GET /delete, /delete-account, /account-deletion
 */
const getDeleteAccount = async (req, res) => {
  const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';

  if (token) {
    const user = await resolveVerifiedTokenUser(token);
    if (user) {
      return renderAccountDeletionPage(req, res, { user, token });
    }
  }

  renderAccountDeletionPage(req, res);
};

/**
 * POST /delete, /delete-account, /account-deletion
 */
const postDeleteAccount = async (req, res) => {
  const body = req.body || {};
  const token = String(req.query.token || body.token || '').trim();
  const action = String(body.action || '').trim();
  const rawPhoneNumber = String(body.phoneNumber || '').trim();
  const otp = String(body.otp || '').trim();
  const reason = String(body.reason || 'No longer using the app');
  const otherReason = String(body.otherReason || '');
  const details = String(body.details || '');

  try {
    const tokenUser = await resolveVerifiedTokenUser(token);
    const activeToken = tokenUser ? token : '';

    // Step 1: Send or resend verification OTP via Fast2SMS
    if (action === 'send_otp' || action === 'resend_otp') {
      const isResend = action === 'resend_otp';
      if (!rawPhoneNumber && !tokenUser) {
        res.status(400);
        return renderAccountDeletionPage(req, res, {
          error: 'Please enter a valid registered mobile number.',
          phoneNumber: rawPhoneNumber,
          user: tokenUser,
          token: activeToken,
        });
      }

      const user = rawPhoneNumber
        ? await findActiveUserByPhone(rawPhoneNumber)
        : tokenUser;

      if (!user) {
        res.status(404);
        return renderAccountDeletionPage(req, res, {
          error: `No active account found registered with "${rawPhoneNumber}". Please check the phone number and try again.`,
          phoneNumber: rawPhoneNumber,
          user: tokenUser,
          token: activeToken,
        });
      }

      const { countryCode, localPhone } = extractLocalPhoneNumber(user);
      const otpResult = await issueOtpCode({
        fullPhone: user.phoneNumber,
        phoneNumber: localPhone,
        countryCode,
        purpose: 'delete_account',
      });

      if (!otpResult.ok) {
        res.status(otpResult.status || 502);
        const stayOnVerify =
          isResend ||
          (otpResult.code === 'OTP_COOLDOWN' && otpResult.existingPurpose === 'delete_account');

        return renderAccountDeletionPage(req, res, {
          step: stayOnVerify ? 'verify_otp' : 'input_phone',
          error: otpResult.message,
          phoneNumber: stayOnVerify ? user.phoneNumber : rawPhoneNumber,
          user: tokenUser,
          token: activeToken,
          reason,
          otherReason,
          details,
          resendWaitSeconds: otpResult.code === 'OTP_COOLDOWN' ? otpResult.waitSec : 0,
        });
      }

      console.log(
        `[Web Account Deletion] Issued OTP for ${user.phoneNumber} (resend: ${isResend}, delivered: ${otpResult.delivered}, devFallback: ${otpResult.devFallback}, demo: ${otpResult.usedDemoOtp})`
      );

      return renderAccountDeletionPage(req, res, {
        step: 'verify_otp',
        phoneNumber: user.phoneNumber,
        user: tokenUser,
        token: activeToken,
        reason,
        otherReason,
        details,
        otpTargetPhone: user.phoneNumber,
        otpExpiryMinutes: otpResult.expiryMinutes,
        otpResent: isResend,
        resendWaitSeconds: otpResult.resendCooldownSeconds,
      });
    }

    // Step 2: Strictly verify OTP and permanently delete account
    if (action === 'verify_delete') {
      const user = rawPhoneNumber
        ? await findActiveUserByPhone(rawPhoneNumber)
        : tokenUser;

      if (!user) {
        res.status(404);
        return renderAccountDeletionPage(req, res, {
          error: `No active account found for phone number "${rawPhoneNumber}".`,
          phoneNumber: rawPhoneNumber,
          user: tokenUser,
          token: activeToken,
        });
      }

      // Validate reason before consuming OTP so users don't lose a valid code to a form error
      const reasonCheck = normalizeDeletionReason(reason, otherReason);
      if (!reasonCheck.ok) {
        res.status(400);
        return renderAccountDeletionPage(req, res, {
          step: 'verify_otp',
          error: reasonCheck.message,
          phoneNumber: user.phoneNumber,
          user: tokenUser,
          token: activeToken,
          reason,
          otherReason,
          details,
          resendWaitSeconds: 0,
        });
      }

      const otpCheck = await verifyAndConsumeOtp(user.phoneNumber, otp, {
        expectedPurpose: 'delete_account',
      });
      if (!otpCheck.ok) {
        res.status(otpCheck.status || 400);
        return renderAccountDeletionPage(req, res, {
          step: 'verify_otp',
          error: otpCheck.message,
          phoneNumber: user.phoneNumber,
          user: tokenUser,
          token: activeToken,
          reason,
          otherReason,
          details,
          resendWaitSeconds: 0,
        });
      }

      const { userPhone } = await permanentlyDeleteUserAccount(user, {
        reason: reasonCheck.reason,
        details,
        deletedVia: 'web_otp',
        deletePurchases: true,
      });

      return renderAccountDeletionPage(req, res, {
        deletedPhone: userPhone,
        deletedViaOtp: true,
      });
    }

    // Authenticated app-token deletion (strictly requires verified JWT user; never falls back to phoneNumber)
    if (action === 'delete_with_token') {
      if (!tokenUser) {
        res.status(401);
        return renderAccountDeletionPage(req, res, {
          error: 'Your app session token is invalid or expired. Please verify your identity with OTP.',
          phoneNumber: rawPhoneNumber,
        });
      }

      const reasonCheck = normalizeDeletionReason(reason, otherReason);
      if (!reasonCheck.ok) {
        res.status(400);
        return renderAccountDeletionPage(req, res, {
          error: reasonCheck.message,
          phoneNumber: tokenUser.phoneNumber,
          user: tokenUser,
          token: activeToken,
          reason,
          otherReason,
          details,
        });
      }

      const { userPhone } = await permanentlyDeleteUserAccount(tokenUser, {
        reason: reasonCheck.reason,
        details,
        deletedVia: 'web_app_token',
        deletePurchases: true,
      });

      return renderAccountDeletionPage(req, res, {
        deletedPhone: userPhone,
        deletedViaOtp: false,
      });
    }

    // Reject unknown/missing actions without deleting any account
    res.status(400);
    return renderAccountDeletionPage(req, res, {
      error: 'Invalid request. Please request a verification OTP to delete your account.',
      phoneNumber: rawPhoneNumber,
      user: tokenUser,
      token: activeToken,
    });
  } catch (err) {
    console.error('Error in POST /delete:', err);
    res.status(500);
    return renderAccountDeletionPage(req, res, {
      error: 'An error occurred while processing account deletion. Please try again.',
      phoneNumber: rawPhoneNumber,
      step: action === 'verify_delete' || action === 'resend_otp' ? 'verify_otp' : 'input_phone',
      reason,
      otherReason,
      details,
    });
  }
};

module.exports = {
  getHomePage,
  getPrivacyPolicy,
  getTermsOfService,
  getRefundPolicy,
  getContentPolicy,
  getContactPage,
  getDeleteAccount,
  postDeleteAccount,
};
