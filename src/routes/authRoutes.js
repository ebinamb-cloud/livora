const express = require('express');
const router = express.Router();
const passport = require('passport');

const authController = require('../controllers/authController');
const homeController = require('../controllers/homeController');

const {
  signupValidation,
  loginValidation,
  forgotPasswordValidation,
  resetPasswordValidation,
  verifyOtpValidation
} = require('../validations/authValidation');

const { isGuest } = require('../middleware/auth/authMiddleware');
const validateRequest = require('../middleware/validation/validateRequest');

// ─── Root & Home ─────────────────────────────────────────────────────────────

router.get('/', (req, res) => res.redirect('/home'));
router.get('/home', homeController.getHomePage);

// ─── Auth Routes ──────────────────────────────────────────────────────────────

router.get('/signup', isGuest, authController.getSignup);
router.post('/signup', isGuest, signupValidation, validateRequest('/signup'), authController.postSignup);

router.get('/verify-otp', isGuest, authController.getVerifyOtp);
router.post('/verify-otp', isGuest, verifyOtpValidation, validateRequest(), authController.postVerifyOtp);
router.post('/resend-otp', isGuest, authController.postResendOtp);

router.get('/login', isGuest, authController.getLogin);
router.post('/login', isGuest, loginValidation, validateRequest('/login'), authController.postLogin);

router.get('/forgot-password', isGuest, authController.getForgotPassword);
router.post('/forgot-password', isGuest, forgotPasswordValidation, validateRequest('/forgot-password'), authController.postForgotPassword);

router.get('/reset-password/:token', isGuest, authController.getResetPassword);
router.post('/reset-password', isGuest, resetPasswordValidation, validateRequest(), authController.postResetPassword);

router.post('/logout', authController.logout);

// ─── Google OAuth ─────────────────────────────────────────────────────────────

router.get(
  '/auth/google',
  isGuest,
  passport.initialize(),
  passport.session(),
  passport.authenticate('google', {
    scope: ['profile', 'email'],
    prompt: 'select_account'
  })
);

router.get(
  '/auth/google/callback',
  isGuest,
  passport.initialize(),
  passport.session(),
  authController.handleGoogleCallback
);

module.exports = router;