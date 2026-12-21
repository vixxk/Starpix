const express = require('express');
const router = express.Router();
const upload = require('../middleware/uploadMiddleware');
const { protectUser, optionalProtectUser } = require('../middleware/authMiddleware');
const { protectAdmin } = require('../middleware/adminMiddleware');
const {
  getAIVideoTemplates,
  generateAIVideo,
  getAIGenerationJob,
  getMyAIGenerationJobs,
  cancelAIGenerationJob,
  recordAITemplateView,
  recordAITemplateUse,
  adminUploadAsset,
  adminGetTemplates,
  adminCreateTemplate,
  adminUpdateTemplate,
  adminDeleteTemplate,
} = require('../controllers/aiVideoController');

// Public & Authenticated User Endpoints
router.get('/templates', getAIVideoTemplates);
router.post('/templates/:id/view', optionalProtectUser, recordAITemplateView);
router.post('/templates/:id/use', optionalProtectUser, recordAITemplateUse);

// Authenticated Generation & Async Job Endpoints
router.post('/generate', protectUser, generateAIVideo);
router.post('/swap-face', protectUser, generateAIVideo);
router.get('/jobs', protectUser, getMyAIGenerationJobs);
router.get('/jobs/:jobId', protectUser, getAIGenerationJob);
router.post('/jobs/:jobId/cancel', protectUser, cancelAIGenerationJob);

// Admin Management Endpoints (protected)
router.post('/admin/upload', protectAdmin, upload.single('file'), adminUploadAsset);
router.get('/admin/templates', protectAdmin, adminGetTemplates);
router.post('/admin/templates', protectAdmin, adminCreateTemplate);
router.put('/admin/templates/:id', protectAdmin, adminUpdateTemplate);
router.delete('/admin/templates/:id', protectAdmin, adminDeleteTemplate);

module.exports = router;
