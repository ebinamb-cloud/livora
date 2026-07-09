const express = require('express');
const router = express.Router();
const profileController = require('../controllers/profileController');
const { isAuthenticated, nocache } = require('../middleware/authMiddleware');
const { editProfileValidation, changePasswordValidation, emailOtpValidation } = require('../validations/profileValidation');

// Apply nocache and isAuthenticated to all profile routes
router.use(isAuthenticated, nocache);

// Profile Dashboard
router.get('/', profileController.getProfile);

// Edit Profile
router.get('/edit', profileController.getEditProfile);
router.post('/edit', profileController.uploadProfileImage, editProfileValidation, profileController.postEditProfile);

// Email Change Flow
router.get('/verify-email', profileController.getVerifyEmail);
router.post('/send-email-otp', emailOtpValidation, profileController.sendEmailOtp);
router.post('/verify-email', profileController.verifyEmailOtp);
router.post('/resend-email-otp', profileController.resendEmailOtp);

// Change Password
router.get('/change-password', profileController.getChangePassword);
router.post('/change-password', changePasswordValidation, profileController.postChangePassword);

module.exports = router;
