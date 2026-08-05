const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const categoryController = require('../controllers/categoryController');
const productController = require('../controllers/productController');

const {
  adminLoginValidation,
  adminForgotPasswordValidation,
  adminVerifyOtpValidation,
  adminResetPasswordValidation,
  adminUserActionValidation
} = require('../validations/adminValidation');

const {
  addCategoryValidation,
  editCategoryValidation
} = require('../validations/categoryValidation');

const {
  addProductValidation,
  editProductValidation
} = require('../validations/productValidation');

const {
  isAdminAuth,
  isAdminGuest,
  passAdminToViews
} = require('../middleware/auth/adminAuth');

const {
  uploadCategoryImage,
  uploadProductImages
} = require('../middleware/upload/uploadMiddleware');

const nocache = require('../middleware/security/nocache');
const validateRequest = require('../middleware/validation/validateRequest');

router.use(nocache, passAdminToViews);

// Auth & Dashboard
router.get('/', isAdminAuth, (req, res) => {
  res.redirect('/admin/dashboard');
});

router.get('/login', isAdminGuest, adminController.getLogin);
router.post('/login', isAdminGuest, adminLoginValidation, validateRequest('/admin/login'), adminController.postLogin);

router.get('/forgot-password', isAdminGuest, adminController.getForgotPassword);
router.post('/forgot-password', isAdminGuest, adminForgotPasswordValidation, validateRequest('/admin/forgot-password'), adminController.postForgotPassword);

router.get('/verify-otp', isAdminGuest, adminController.getVerifyOtp);
router.post('/verify-otp', isAdminGuest, adminVerifyOtpValidation, validateRequest(), adminController.verifyOtp);
router.post('/resend-otp', isAdminGuest, adminController.resendOtp);

router.get('/reset-password', isAdminGuest, adminController.getResetPassword);
router.post('/reset-password', isAdminGuest, adminResetPasswordValidation, validateRequest('/admin/reset-password'), adminController.postResetPassword);

router.get('/logout', isAdminAuth, adminController.logout);
router.get('/dashboard', isAdminAuth, adminController.getDashboard);

// User Management
router.get('/users', isAdminAuth, adminController.getUsers);
router.patch('/users/:id/block', isAdminAuth, adminUserActionValidation, validateRequest(), adminController.blockUser);
router.patch('/users/:id/unblock', isAdminAuth, adminUserActionValidation, validateRequest(), adminController.unblockUser);

// ─── Category Management ───────────────────────────────────────────────────
router.get('/categories', isAdminAuth, categoryController.getCategories);
router.get('/categories/add', isAdminAuth, categoryController.getAddCategory);
router.post('/categories/add', isAdminAuth, uploadCategoryImage, addCategoryValidation, validateRequest('/admin/categories/add'), categoryController.postAddCategory);
router.get('/categories/edit/:id', isAdminAuth, categoryController.getEditCategory);
router.post('/categories/edit/:id', isAdminAuth, uploadCategoryImage, editCategoryValidation, validateRequest(), categoryController.postEditCategory);
router.post('/categories/delete/:id', isAdminAuth, categoryController.softDeleteCategory);
router.post('/categories/restore/:id', isAdminAuth, categoryController.restoreCategory);

// ─── Product Management ────────────────────────────────────────────────────
router.get('/products', isAdminAuth, productController.getProducts);
router.get('/products/add', isAdminAuth, productController.getAddProduct);
router.post('/products/add', isAdminAuth, uploadProductImages, addProductValidation, validateRequest('/admin/products/add'), productController.postAddProduct);
router.get('/products/edit/:id', isAdminAuth, productController.getEditProduct);
router.post('/products/edit/:id', isAdminAuth, uploadProductImages, editProductValidation, validateRequest(), productController.postEditProduct);
router.post('/products/delete/:id', isAdminAuth, productController.softDeleteProduct);
router.post('/products/restore/:id', isAdminAuth, productController.restoreProduct);

// 404 Fallback for admin
router.use((req, res) => {
  if (req.session && req.session.adminLoggedIn) {
    return res.redirect('/admin/dashboard');
  }
  return res.redirect('/admin/login');
});

module.exports = router;
