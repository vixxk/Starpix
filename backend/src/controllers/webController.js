const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { renderAccountDeletionPage } = require('../views/accountDeletionHtml');
const { renderHomePage } = require('../views/homeHtml');
const { renderPrivacyPage } = require('../views/privacyHtml');
const { renderTermsPage } = require('../views/termsHtml');
const { renderRefundPage } = require('../views/refundHtml');
const { renderContentPolicyPage } = require('../views/contentPolicyHtml');
const { renderContactPage } = require('../views/contactHtml');
const { getGoogleWebClientId, verifyGoogleIdToken } = require('../services/googleAuthService');
const {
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

const getHomePage = (req, res) => renderHomePage(req, res);
const getPrivacyPolicy = (req, res) => renderPrivacyPage(req, res);
const getTermsOfService = (req, res) => renderTermsPage(req, res);
const getRefundPolicy = (req, res) => renderRefundPage(req, res);
const getContentPolicy = (req, res) => renderContentPolicyPage(req, res);
const getContactPage = (req, res) => renderContactPage(req, res);

/**
 * GET /delete, /delete-account, /account-deletion
 */
const getDeleteAccount = async (req, res) => {
  const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const googleClientId = getGoogleWebClientId();

  if (token) {
    const user = await resolveVerifiedTokenUser(token);
    if (user) {
      return renderAccountDeletionPage(req, res, { user, token, googleClientId });
    }
  }

  renderAccountDeletionPage(req, res, { googleClientId });
};

/**
 * POST /delete, /delete-account, /account-deletion
 */
const postDeleteAccount = async (req, res) => {
  const body = req.body || {};
  const token = String(req.query.token || body.token || '').trim();
  const action = String(body.action || '').trim();
  const credential = String(body.credential || body.idToken || '').trim();
  const reason = String(body.reason || 'No longer using the app');
  const otherReason = String(body.otherReason || '');
  const details = String(body.details || '');
  const googleClientId = getGoogleWebClientId();

  try {
    const tokenUser = await resolveVerifiedTokenUser(token);
    const activeToken = tokenUser ? token : '';

    // Authenticated Google Sign-In verification + permanent deletion
    if (action === 'delete_with_google') {
      let profile;
      try {
        profile = await verifyGoogleIdToken(credential);
      } catch (err) {
        res.status(err.statusCode || 401);
        return renderAccountDeletionPage(req, res, {
          error: err.message || 'Google verification failed. Please try signing in again.',
          reason,
          otherReason,
          details,
          googleClientId,
        });
      }

      const user = await User.findOne({
        isDeleted: { $ne: true },
        $or: [{ googleId: profile.googleId }, { email: profile.email }],
      });

      if (!user) {
        res.status(404);
        return renderAccountDeletionPage(req, res, {
          error: `No active account found registered with "${profile.email}".`,
          reason,
          otherReason,
          details,
          googleClientId,
        });
      }

      const reasonCheck = normalizeDeletionReason(reason, otherReason);
      if (!reasonCheck.ok) {
        res.status(400);
        return renderAccountDeletionPage(req, res, {
          error: reasonCheck.message,
          user,
          reason,
          otherReason,
          details,
          googleClientId,
        });
      }

      const { userEmail } = await permanentlyDeleteUserAccount(user, {
        reason: reasonCheck.reason,
        details,
        deletedVia: 'web_google',
        deletePurchases: true,
      });

      return renderAccountDeletionPage(req, res, {
        deletedEmail: userEmail,
        deletedViaGoogle: true,
        googleClientId,
      });
    }

    // Authenticated app-token deletion (strictly requires verified JWT user)
    if (action === 'delete_with_token') {
      if (!tokenUser) {
        res.status(401);
        return renderAccountDeletionPage(req, res, {
          error: 'Your app session token is invalid or expired. Please sign in with Google to verify your identity.',
          googleClientId,
        });
      }

      const reasonCheck = normalizeDeletionReason(reason, otherReason);
      if (!reasonCheck.ok) {
        res.status(400);
        return renderAccountDeletionPage(req, res, {
          error: reasonCheck.message,
          user: tokenUser,
          token: activeToken,
          reason,
          otherReason,
          details,
          googleClientId,
        });
      }

      const { userEmail } = await permanentlyDeleteUserAccount(tokenUser, {
        reason: reasonCheck.reason,
        details,
        deletedVia: 'web_app_token',
        deletePurchases: true,
      });

      return renderAccountDeletionPage(req, res, {
        deletedEmail: userEmail,
        deletedViaGoogle: false,
        googleClientId,
      });
    }

    res.status(400);
    return renderAccountDeletionPage(req, res, {
      error: 'Invalid request. Please verify your identity with Google or open this page from the app settings.',
      user: tokenUser,
      token: activeToken,
      googleClientId,
    });
  } catch (err) {
    console.error('Error in POST /delete:', err);
    res.status(500);
    return renderAccountDeletionPage(req, res, {
      error: 'An error occurred while processing account deletion. Please try again.',
      reason,
      otherReason,
      details,
      googleClientId,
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
