const express = require('express');
const router = express.Router();
const upload = require('../middleware/uploadMiddleware');
const { protectAdmin } = require('../middleware/adminMiddleware');
const {
  uploadSingleMedia,
  presignUpload,
  proxyImage,
  removeImageBackground,
} = require('../controllers/uploadController');

router.post('/presign', protectAdmin, presignUpload);
router.post('/', upload.single('file'), uploadSingleMedia);
router.post('/remove-bg', upload.single('file'), removeImageBackground);
router.get('/proxy-image', proxyImage);

module.exports = router;
