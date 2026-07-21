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
  passAdminToViews
} = require('../middleware/auth/adminAuth');
const nocache = require('../middleware/security/nocache');


router.use(nocache, passAdminToViews);


router.get('/', isAdminAuth, (req, res) => {
  res.redirect('/admin/dashboard');
});


router.get('/login', isAdminGuest, adminController.getLogin);
router.post('/login', isAdminGuest, adminLoginValidation, adminController.postLogin);


router.get('/forgot-password', isAdminGuest, adminController.getForgotPassword);
router.post('/forgot-password', isAdminGuest, adminForgotPasswordValidation, adminController.postForgotPassword);


router.get('/verify-otp', isAdminGuest, adminController.getVerifyOtp);
router.post('/verify-otp', isAdminGuest, adminVerifyOtpValidation, adminController.verifyOtp);
router.post('/resend-otp', isAdminGuest, adminController.resendOtp);


router.get('/reset-password', isAdminGuest, adminController.getResetPassword);
router.post('/reset-password', isAdminGuest, adminResetPasswordValidation, adminController.postResetPassword);


router.get('/logout', isAdminAuth, adminController.logout);


router.get('/dashboard', isAdminAuth, adminController.getDashboard);


router.get('/users', isAdminAuth, adminController.getUsers);
router.patch('/users/:id/block', isAdminAuth, adminController.blockUser);
router.patch('/users/:id/unblock', isAdminAuth, adminController.unblockUser);



router.use((req, res) => {
  if (req.session && req.session.adminLoggedIn) {
    return res.redirect('/admin/dashboard');
  }
  return res.redirect('/admin/login');
});

module.exports = router;
