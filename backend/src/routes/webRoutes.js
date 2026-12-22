const express = require('express');
const fs = require('fs');
const path = require('path');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { BRAND } = require('../config/brand');
const { renderAccountDeletionPage } = require('../views/accountDeletionHtml');
const {
  getHomePage,
  getPrivacyPolicy,
  getTermsOfService,
  getRefundPolicy,
  getContentPolicy,
  getContactPage,
  getDeleteAccount,
  postDeleteAccount,
} = require('../controllers/webController');

const deletePortalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false, trustProxy: false },
  handler: (req, res) => {
    res.status(429);
    return renderAccountDeletionPage(req, res, {
      error: 'Too many OTP or account deletion requests. Please wait a few minutes and try again.',
      phoneNumber: typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber : '',
    });
  },
});

// GET /favicon.ico, /favicon.png - Serve active brand icon for all web pages
router.get(['/favicon.ico', '/favicon.png'], (req, res) => {
  const logoPath = path.join(__dirname, '../../uploads', BRAND.logoFile);
  if (fs.existsSync(logoPath)) {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.type('image/png').sendFile(logoPath);
  }
  return res.status(204).end();
});

// GET / - Showcase landing page (or JSON health check if requested by API/curl)
router.get('/', (req, res, next) => {
  const accept = req.headers.accept || '';
  if (req.xhr || req.query.json === 'true' || (accept.includes('application/json') && !accept.includes('text/html'))) {
    return res.status(200).json({
      success: true,
      status: 'online',
      app: `${BRAND.name} Backend API`,
      version: '1.0.0',
      timestamp: new Date().toISOString(),
    });
  }
  return getHomePage(req, res);
});

// GET /privacy, /privacy-policy
router.get(['/privacy', '/privacy-policy'], getPrivacyPolicy);

// GET /terms, /terms-and-conditions, /terms-of-service, /tos
router.get(['/terms', '/terms-and-conditions', '/terms-of-service', '/tos'], getTermsOfService);

// GET /refund, /refund-policy, /cancellation-policy
router.get(['/refund', '/refund-policy', '/cancellation-policy'], getRefundPolicy);

// GET /content-policy, /ai-policy
router.get(['/content-policy', '/ai-policy'], getContentPolicy);

// GET /contact, /contact-us, /support
router.get(['/contact', '/contact-us', '/support'], getContactPage);

// GET /delete, /delete-account, /account-deletion
router.get(['/delete', '/delete-account', '/account-deletion'], getDeleteAccount);

// POST /delete, /delete-account, /account-deletion
router.post(['/delete', '/delete-account', '/account-deletion'], deletePortalLimiter, postDeleteAccount);

module.exports = router;
