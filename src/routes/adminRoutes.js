const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');

const categoryRoutes = require('./categoryRoutes');
const productRoutes = require('./productRoutes');
const adminOrderRoutes = require('./adminOrderRoutes');
const inventoryRoutes = require('./inventoryRoutes');

const {
  adminLoginValidation,
  adminForgotPasswordValidation,
  adminVerifyOtpValidation,
  adminResetPasswordValidation,
  adminUserActionValidation
} = require('../validations/adminValidation');

const {
  isAdminAuth,
  isAdminGuest,
  passAdminToViews
} = require('../middleware/auth/adminAuth');

const nocache = require('../middleware/security/nocache');
const validateRequest = require('../middleware/validation/validateRequest');

router.use(nocache, passAdminToViews);


router.get('/login', isAdminGuest, adminController.getLogin);
router.post('/login', isAdminGuest, adminLoginValidation, validateRequest('/admin/login'), adminController.postLogin);

router.get('/forgot-password', isAdminGuest, adminController.getForgotPassword);
router.post('/forgot-password', isAdminGuest, adminForgotPasswordValidation, validateRequest('/admin/forgot-password'), adminController.postForgotPassword);

router.get('/verify-otp', isAdminGuest, adminController.getVerifyOtp);
router.post('/verify-otp', isAdminGuest, adminVerifyOtpValidation, validateRequest(), adminController.verifyOtp);
router.post('/resend-otp', isAdminGuest, adminController.resendOtp);

router.get('/reset-password', isAdminGuest, adminResetPasswordValidation, validateRequest('/admin/reset-password'), adminController.getResetPassword);
router.post('/reset-password', isAdminGuest, adminResetPasswordValidation, validateRequest('/admin/reset-password'), adminController.postResetPassword);


router.use(isAdminAuth);

router.get('/', (req, res) => res.redirect('/admin/dashboard'));
router.get('/logout', adminController.logout);
router.get('/dashboard', adminController.getDashboard);

router.get('/users', adminController.getUsers);
router.patch('/users/:id/block', adminUserActionValidation, validateRequest(), adminController.blockUser);
router.patch('/users/:id/unblock', adminUserActionValidation, validateRequest(), adminController.unblockUser);

const couponRoutes = require('./couponRoutes');
const offerController = require('../controllers/offerController');
const reportController = require('../controllers/reportController');
const referralController = require('../controllers/referralController');

router.use('/categories', categoryRoutes);
router.use('/products', productRoutes);
router.use('/coupons', couponRoutes);
router.use('/orders', adminOrderRoutes);
router.use('/inventory', inventoryRoutes);

// Referral Routes (Admin)
router.get('/referrals', referralController.getAdminReferralsPage);
router.post('/referrals/approve/:id', referralController.approveReferral);
router.post('/referrals/reject/:id', referralController.rejectReferral);
router.post('/referrals/delete/:id', referralController.softDeleteReferral);
router.post('/referrals/restore/:id', referralController.restoreReferral);

// Offer Routes
router.get('/offers', offerController.getOffersPage);
router.get('/offers/add', offerController.getAddOfferPage);
router.post('/offers/add', offerController.postAddOffer);
router.get('/offers/edit/:id', offerController.getEditOfferPage);
router.post('/offers/edit/:id', offerController.postEditOffer);
router.post('/offers/delete/:id', offerController.softDeleteOffer);
router.post('/offers/restore/:id', offerController.restoreOffer);
router.post('/offers/product', offerController.postProductOffer);
router.post('/offers/category', offerController.postCategoryOffer);
router.post('/offers/product/delete/:productId', offerController.deleteProductOffer);
router.post('/offers/category/delete/:categoryId', offerController.deleteCategoryOffer);

// Sales Report Routes
router.get('/reports/sales', reportController.getSalesReport);
router.get('/reports/sales/download-pdf', reportController.downloadReportPdf);
router.get('/reports/sales/download-excel', reportController.downloadReportExcel);

router.use((req, res) => {
  if (req.session?.adminLoggedIn) {
    return res.redirect('/admin/dashboard');
  }
  return res.redirect('/admin/login');
});

module.exports = router;
