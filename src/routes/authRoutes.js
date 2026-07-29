const express = require('express');
const router = express.Router();
const passport = require('passport');

const authController = require('../controllers/authController');

const {
  signupValidation,
  loginValidation,
  forgotPasswordValidation,
  resetPasswordValidation,
  verifyOtpValidation
} = require('../validations/authValidation');

const {
  isAuthenticated,
  isGuest
} = require('../middleware/auth/authMiddleware');
const nocache = require('../middleware/security/nocache');
const validateRequest = require('../middleware/validation/validateRequest');


router.get('/', (req, res) => {
  res.redirect('/home');
});

router.get('/home', (req, res) => {
  res.render('user/home', {
    title: 'Livora - Luxury Bridal E-Commerce',
    user: res.locals.user || null
  });
});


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