const express = require('express');
const router = express.Router();
const passport = require('passport');

const authController = require('../controllers/authController');
const profileController = require('../controllers/profileController');
const addressController = require('../controllers/addressController');

const {
  signupValidation,
  loginValidation,
  forgotPasswordValidation,
  resetPasswordValidation,
  verifyOtpValidation
} = require('../validations/authValidation');

const {
  isAuthenticated,
  isGuest,
  nocache
} = require('../middleware/authMiddleware');

// Apply nocache globally to prevent browser back caching bugs across all auth routes
router.use(nocache);

// ================= PUBLIC ROUTES =================

// Root
router.get('/', isAuthenticated, (req, res) => {
  res.redirect('/home');
});

// Home
router.get('/home', isAuthenticated, (req, res) => {
  res.render('user/home', {
    title: 'Livora - Luxury Bridal E-Commerce',
    user: res.locals.user || null
  });
});

// Signup
router.get('/signup', isGuest, authController.getSignup);
router.post('/signup', isGuest, signupValidation, authController.postSignup);

// OTP
router.get('/verify-otp', isGuest, authController.getVerifyOtp);
router.post('/verify-otp', isGuest, verifyOtpValidation, authController.postVerifyOtp);
router.post('/resend-otp', isGuest, authController.postResendOtp);
// Login
router.get('/login', isGuest, authController.getLogin);
router.post('/login', isGuest, loginValidation, authController.postLogin);

// Forgot Password
router.get('/forgot-password', isGuest, authController.getForgotPassword);
router.post('/forgot-password', isGuest, forgotPasswordValidation, authController.postForgotPassword);

// Reset Password
router.get('/reset-password/:token', isGuest, authController.getResetPassword);
router.post('/reset-password', isGuest, resetPasswordValidation, authController.postResetPassword);

// Logout
router.post('/logout', authController.logout);


// ================= GOOGLE AUTH =================

router.get(
  '/auth/google',
  isGuest,
  passport.authenticate('google', {
    scope: ['profile', 'email'],
    prompt: 'select_account'
  })
);

router.get(
  '/auth/google/callback',
  isGuest,
  (req, res, next) => {
    passport.authenticate('google', (err, user, info) => {
      if (err) return next(err);
      if (!user) {
        req.session.error_msg = info?.message || 'Google login failed.';
        return req.session.save(() => res.redirect('/login'));
      }
      req.logIn(user, (err) => {
        if (err) return next(err);
        return authController.googleCallback(req, res, next);
      });
    })(req, res, next);
  }
);


module.exports = router;