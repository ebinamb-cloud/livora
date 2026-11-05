import express from 'express';
import * as adminController from '../../controllers/admin/adminController.js';

import categoryRoutes from './categoryRoutes.js';
import productRoutes from './productRoutes.js';
import adminOrderRoutes from './adminOrderRoutes.js';
import inventoryRoutes from './inventoryRoutes.js';
import couponRoutes from './couponRoutes.js';

import {
  adminLoginValidation,
  adminForgotPasswordValidation,
  adminVerifyOtpValidation,
  adminResetPasswordValidation,
  adminUserActionValidation,
  adminReferralActionValidation,
} from '../../validations/admin/adminValidation.js';

import { isAdminAuth, isAdminGuest, passAdminToViews } from '../../middleware/auth/adminAuth.js';

import nocache from '../../middleware/security/nocache.js';

import * as offerController from '../../controllers/admin/offerController.js';
import * as reportController from '../../controllers/admin/reportController.js';
import * as referralController from '../../controllers/user/referralController.js';

const router = express.Router();

router.use(nocache, passAdminToViews);

router.get('/login', isAdminGuest, adminController.getLogin);
router.post('/login', isAdminGuest, adminLoginValidation, adminController.postLogin);

router.get('/forgot-password', isAdminGuest, adminController.getForgotPassword);
router.post(
  '/forgot-password',
  isAdminGuest,
  adminForgotPasswordValidation,
  adminController.postForgotPassword
);

router.get('/verify-otp', isAdminGuest, adminController.getVerifyOtp);
router.post('/verify-otp', isAdminGuest, adminVerifyOtpValidation, adminController.verifyOtp);
router.post('/resend-otp', isAdminGuest, adminController.resendOtp);

router.get(
  '/reset-password',
  isAdminGuest,
  adminResetPasswordValidation,
  adminController.getResetPassword
);
router.post(
  '/reset-password',
  isAdminGuest,
  adminResetPasswordValidation,
  adminController.postResetPassword
);

router.use(isAdminAuth);

router.get('/', (req, res) => res.redirect('/admin/dashboard'));
router.get('/logout', adminController.logout);
router.get('/dashboard', adminController.getDashboard);

router.get('/users', adminController.getUsers);
router.patch('/users/:id/block', adminUserActionValidation, adminController.blockUser);
router.patch('/users/:id/unblock', adminUserActionValidation, adminController.unblockUser);

router.use('/categories', categoryRoutes);
router.use('/products', productRoutes);
router.use('/coupons', couponRoutes);
router.use('/orders', adminOrderRoutes);
router.use('/inventory', inventoryRoutes);

// Referral Routes (Admin)
router.get('/referrals', referralController.getAdminReferralsPage);
router.post(
  '/referrals/approve/:id',
  adminReferralActionValidation,
  referralController.approveReferral
);
router.post(
  '/referrals/reject/:id',
  adminReferralActionValidation,
  referralController.rejectReferral
);
router.post(
  '/referrals/delete/:id',
  adminReferralActionValidation,
  referralController.softDeleteReferral
);
router.post(
  '/referrals/restore/:id',
  adminReferralActionValidation,
  referralController.restoreReferral
);

// Offer Routes
router.get('/offers', offerController.getOffersPage);
router.get('/offers/add', offerController.getAddOfferPage);
router.post('/offers/add', offerController.postAddOffer);
router.get('/offers/edit/:id', offerController.getEditOfferPage);

router.put('/offers/edit/:id', offerController.postEditOffer);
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

export default router;
