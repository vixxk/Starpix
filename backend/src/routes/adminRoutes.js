const express = require('express');
const router = express.Router();
const { adminLogin, getAdminMe, adminLogout } = require('../controllers/adminAuthController');
const { getUsers, createUserByAdmin, updateUserOtpOverride, toggleUserVip, updateUserCredits, getUserDetails, restoreUser, deleteUser, getSubscriptions, getDeletionLogs, getAdminCreations } = require('../controllers/adminUsersController');
const { getAllPurchases, getRevenueReport } = require('../controllers/adminPurchasesController');
const { getAdminReports, updateReportStatus, deleteReport } = require('../controllers/adminReportsController');
const { protectAdmin } = require('../middleware/adminMiddleware');

// Auth routes
router.post('/auth/login', adminLogin);
router.get('/auth/me', protectAdmin, getAdminMe);
router.post('/auth/logout', protectAdmin, adminLogout);

// Admin platform management routes
router.get('/users', protectAdmin, getUsers);
router.post('/users', protectAdmin, createUserByAdmin);
router.get('/deletion-logs', protectAdmin, getDeletionLogs);
router.get('/creations', protectAdmin, getAdminCreations);
router.get('/subscriptions', protectAdmin, getSubscriptions);
router.get('/users/:id', protectAdmin, getUserDetails);
router.put('/users/:id/otp-override', protectAdmin, updateUserOtpOverride);
router.put('/users/:id/toggle-vip', protectAdmin, toggleUserVip);
router.put('/users/:id/credits', protectAdmin, updateUserCredits);
router.put('/users/:id/restore', protectAdmin, restoreUser);
router.delete('/users/:id', protectAdmin, deleteUser);

router.get('/purchases', protectAdmin, getAllPurchases);
router.get('/reports/revenue', protectAdmin, getRevenueReport);

// Admin user reports & issue tickets
router.get('/reports', protectAdmin, getAdminReports);
router.put('/reports/:id', protectAdmin, updateReportStatus);
router.delete('/reports/:id', protectAdmin, deleteReport);

// Pricing & subscription packs
const { getAdminPricing, updateAdminPricing } = require('../controllers/pricingController');
router.get('/pricing', protectAdmin, getAdminPricing);
router.put('/pricing', protectAdmin, updateAdminPricing);

// AI Credits settings & packs
const { getAdminAICredits, updateAdminAICredits } = require('../controllers/aiCreditController');
router.get('/ai-credits', protectAdmin, getAdminAICredits);
router.put('/ai-credits', protectAdmin, updateAdminAICredits);

// Custom Top-N Feed configuration ('templates' | 'ai_video')
const { getAdminFeedConfig, updateAdminFeedConfig } = require('../controllers/feedConfigController');
router.get('/feed-config/:feedKey', protectAdmin, getAdminFeedConfig);
router.put('/feed-config/:feedKey', protectAdmin, updateAdminFeedConfig);

module.exports = router;
