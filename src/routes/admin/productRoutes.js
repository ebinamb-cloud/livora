import express from 'express';
import * as productController from '../../controllers/admin/productController.js';

import {
  addProductValidation,
  editProductValidation,
} from '../../validations/admin/productValidation.js';

import { uploadProductImages } from '../../middleware/upload/uploadMiddleware.js';

const router = express.Router();

// ─── Product Routes ──────────────────────────────────────────────────────────

router.get('/', productController.getProducts);

router.get('/add', productController.getAddProduct);
router.post('/add', uploadProductImages, addProductValidation, productController.postAddProduct);

router.get('/edit/:id', productController.getEditProduct);
router.post(
  '/edit/:id',
  uploadProductImages,
  editProductValidation,
  productController.postEditProduct
);

// Soft Delete & Restore (PATCH with POST fallbacks)
router.patch('/:id/delete', productController.softDeleteProduct);
router.post('/delete/:id', productController.softDeleteProduct);

router.patch('/:id/restore', productController.restoreProduct);
router.post('/restore/:id', productController.restoreProduct);

export default router;
