import express from 'express';
import * as authController from '../../controllers/user/authController.js';
import * as homeController from '../../controllers/user/homeController.js';
import { isAuthenticated, isGuest } from '../../middleware/auth/authMiddleware.js';
import {
  loginValidation,
  registerValidation,
  otpValidation,
  forgotPasswordValidation,
  resetPasswordValidation,
} from '../../validations/user/authValidation.js';
import passport from 'passport';

const router = express.Router();

// Home page routes
router.get('/', homeController.getHomePage);
router.get('/home', (req, res) => res.redirect('/'));

// Authentication routes
router.get('/login', isGuest, authController.getLogin);
router.post('/login', isGuest, loginValidation, authController.postLogin);

router.get('/signup', isGuest, authController.getSignup);
router.get('/register', isGuest, authController.getSignup);
router.post('/register', isGuest, registerValidation, authController.postSignup);
router.post('/signup', isGuest, registerValidation, authController.postSignup);

router.get('/verify-otp', isGuest, authController.getVerifyOtp);
router.post('/verify-otp', isGuest, otpValidation, authController.postVerifyOtp);
router.post('/resend-otp', isGuest, authController.postResendOtp);

router.get('/forgot-password', isGuest, authController.getForgotPassword);
router.post(
  '/forgot-password',
  isGuest,
  forgotPasswordValidation,
  authController.postForgotPassword
);

router.get('/reset-password', isGuest, authController.getResetPassword);
router.get('/reset-password/:token', isGuest, authController.getResetPassword);
router.post('/reset-password', isGuest, resetPasswordValidation, authController.postResetPassword);

router.get('/logout', authController.logout);
router.post('/logout', authController.logout);

// Google OAuth
router.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'] }));
router.get('/auth/google/callback', authController.handleGoogleCallback);

export default router;
