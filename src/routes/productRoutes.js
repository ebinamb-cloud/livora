const express = require('express');
const router = express.Router();
const productController = require('../controllers/productController');

const {
  addProductValidation,
  editProductValidation
} = require('../validations/productValidation');

const { uploadProductImages } = require('../middleware/upload/uploadMiddleware');
const validateRequest = require('../middleware/validation/validateRequest');

// ─── Product Routes ──────────────────────────────────────────────────────────

router.get('/', productController.getProducts);

router.get('/add', productController.getAddProduct);
router.post('/add', uploadProductImages, addProductValidation, validateRequest('/admin/products/add'), productController.postAddProduct);

router.get('/edit/:id', productController.getEditProduct);
router.post('/edit/:id', uploadProductImages, editProductValidation, productController.postEditProduct);

// Soft Delete & Restore (PATCH with POST fallbacks)
router.patch('/:id/delete', productController.softDeleteProduct);
router.post('/delete/:id', productController.softDeleteProduct);

router.patch('/:id/restore', productController.restoreProduct);
router.post('/restore/:id', productController.restoreProduct);

module.exports = router;
