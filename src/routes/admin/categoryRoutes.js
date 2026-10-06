import express from 'express';
import * as categoryController from '../../controllers/admin/categoryController.js';
import {
  addCategoryValidation,
  editCategoryValidation,
} from '../../validations/admin/categoryValidation.js';
import { uploadCategoryImage } from '../../middleware/upload/uploadMiddleware.js';

const router = express.Router();

router.get('/', categoryController.getCategories);

router.get('/add', categoryController.getAddCategory);
router.post('/add', uploadCategoryImage, addCategoryValidation, categoryController.postAddCategory);

router.get('/edit/:id', categoryController.getEditCategory);
router.put(
  '/edit/:id',
  uploadCategoryImage,
  editCategoryValidation,
  categoryController.postEditCategory
);
router.post(
  '/edit/:id',
  uploadCategoryImage,
  editCategoryValidation,
  categoryController.postEditCategory
);

router.patch('/:id/delete', categoryController.softDeleteCategory);
router.post('/delete/:id', categoryController.softDeleteCategory);

router.patch('/:id/restore', categoryController.restoreCategory);
router.post('/restore/:id', categoryController.restoreCategory);

export default router;
