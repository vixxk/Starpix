const express = require('express');
const router = express.Router();
const { googleAuth, getMe, updateProfile, deleteAccount } = require('../controllers/authController');
const { protectUser } = require('../middleware/authMiddleware');

router.post('/google', googleAuth);
router.get('/me', protectUser, getMe);
router.put('/profile', protectUser, updateProfile);
router.post('/delete-account', protectUser, deleteAccount);

module.exports = router;
