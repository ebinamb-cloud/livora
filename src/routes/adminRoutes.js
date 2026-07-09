const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const {
  adminLoginValidation,
  adminForgotPasswordValidation,
  adminVerifyOtpValidation,
  adminResetPasswordValidation
} = require('../validations/adminValidation');
const {
  isAdminAuth,
  isAdminGuest,
  nocache,
  passAdminToViews
} = require('../middleware/adminAuth');

// Global middleware for admin views and cache control
router.use(nocache, passAdminToViews);

// ================= ADMIN AUTH =================

// Root redirect
router.get('/', isAdminAuth, (req, res) => {
  res.redirect('/admin/dashboard');
});

// Login
router.get('/login', isAdminGuest, adminController.getLogin);
router.post('/login', isAdminGuest, adminLoginValidation, adminController.postLogin);

// Forgot Password
router.get('/forgot-password', isAdminGuest, adminController.getForgotPassword);
router.post('/forgot-password', isAdminGuest, adminForgotPasswordValidation, adminController.postForgotPassword);

// OTP
router.get('/verify-otp', isAdminGuest, adminController.getVerifyOtp);
router.post('/verify-otp', isAdminGuest, adminVerifyOtpValidation, adminController.verifyOtp);
router.post('/resend-otp', isAdminGuest, adminController.resendOtp);

// Reset Password
router.get('/reset-password', isAdminGuest, adminController.getResetPassword);
router.post('/reset-password', isAdminGuest, adminResetPasswordValidation, adminController.postResetPassword);

// Logout
router.get('/logout', isAdminAuth, adminController.logout);

// ================= ADMIN PROTECTED ROUTES =================

// Dashboard
router.get('/dashboard', isAdminAuth, adminController.getDashboard);

// User Management
router.get('/users', isAdminAuth, adminController.getUsers);
router.patch('/users/:id/block', isAdminAuth, adminController.blockUser);
router.patch('/users/:id/unblock', isAdminAuth, adminController.unblockUser);

// ================= CATCH-ALL =================
// Any unmatched /admin/* path
router.use((req, res) => {
  if (req.session && req.session.adminLoggedIn) {
    return res.redirect('/admin/dashboard');
  }
  return res.redirect('/admin/login');
});

module.exports = router;
