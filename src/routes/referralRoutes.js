const express = require('express');
const router = express.Router();
const referralController = require('../controllers/referralController');
const { isAuthenticated } = require('../middleware/auth/authMiddleware');

// User Referral Route
router.get('/referral', isAuthenticated, referralController.getReferralPage);

module.exports = router;
