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

// Apply common security & view-locals middleware
router.use(nocache, passAdminToViews);

// ─── Guest Routes (Unprotected) ─────────────────────────────────────────────
router.get('/login', isAdminGuest, adminController.getLogin);
router.post('/login', isAdminGuest, adminLoginValidation, validateRequest('/admin/login'), adminController.postLogin);

router.get('/forgot-password', isAdminGuest, adminController.getForgotPassword);
router.post('/forgot-password', isAdminGuest, adminForgotPasswordValidation, validateRequest('/admin/forgot-password'), adminController.postForgotPassword);

router.get('/verify-otp', isAdminGuest, adminController.getVerifyOtp);
router.post('/verify-otp', isAdminGuest, adminVerifyOtpValidation, validateRequest(), adminController.verifyOtp);
router.post('/resend-otp', isAdminGuest, adminController.resendOtp);

router.get('/reset-password', isAdminGuest, adminResetPasswordValidation, validateRequest('/admin/reset-password'), adminController.getResetPassword);
router.post('/reset-password', isAdminGuest, adminResetPasswordValidation, validateRequest('/admin/reset-password'), adminController.postResetPassword);


// ─── Protected Routes (Router-Level Authentication Middleware) ─────────────
router.use(isAdminAuth);

// Root & Dashboard
router.get('/', (req, res) => res.redirect('/admin/dashboard'));
router.get('/logout', adminController.logout);
router.get('/dashboard', adminController.getDashboard);

// User Management
router.get('/users', adminController.getUsers);
router.patch('/users/:id/block', adminUserActionValidation, validateRequest(), adminController.blockUser);
router.patch('/users/:id/unblock', adminUserActionValidation, validateRequest(), adminController.unblockUser);

// ─── Category Management ───────────────────────────────────────────────────
router.get('/categories', categoryController.getCategories);
router.get('/categories/add', categoryController.getAddCategory);
router.post('/categories/add', uploadCategoryImage, addCategoryValidation, validateRequest('/admin/categories/add'), categoryController.postAddCategory);
router.get('/categories/edit/:id', categoryController.getEditCategory);
router.post('/categories/edit/:id', uploadCategoryImage, editCategoryValidation, validateRequest(), categoryController.postEditCategory);
router.patch('/categories/:id/delete', categoryController.softDeleteCategory);
router.post('/categories/delete/:id', categoryController.softDeleteCategory); // POST fallback for form submit
router.patch('/categories/:id/restore', categoryController.restoreCategory);
router.post('/categories/restore/:id', categoryController.restoreCategory); // POST fallback for form submit

// ─── Product Management ────────────────────────────────────────────────────
router.get('/products', productController.getProducts);
router.get('/products/add', productController.getAddProduct);
router.post('/products/add', uploadProductImages, addProductValidation, validateRequest('/admin/products/add'), productController.postAddProduct);
router.get('/products/edit/:id', productController.getEditProduct);
router.post('/products/edit/:id', uploadProductImages, editProductValidation, productController.postEditProduct);

// Semantic HTTP methods (PATCH for soft delete & restore with POST fallback)
router.patch('/products/:id/delete', productController.softDeleteProduct);
router.post('/products/delete/:id', productController.softDeleteProduct); // POST fallback for legacy forms
router.patch('/products/:id/restore', productController.restoreProduct);
router.post('/products/restore/:id', productController.restoreProduct); // POST fallback for legacy forms

// 404 Fallback for admin
router.use((req, res) => {
  if (req.session && req.session.adminLoggedIn) {
    return res.redirect('/admin/dashboard');
  }
  return res.redirect('/admin/login');
});

module.exports = router;
