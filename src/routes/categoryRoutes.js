const express = require('express');
const router = express.Router();
const categoryController = require('../controllers/categoryController');

const {
  addCategoryValidation,
  editCategoryValidation
} = require('../validations/categoryValidation');

const { uploadCategoryImage } = require('../middleware/upload/uploadMiddleware');
const validateRequest = require('../middleware/validation/validateRequest');


router.get('/', categoryController.getCategories);

router.get('/add', categoryController.getAddCategory);
router.post('/add', uploadCategoryImage, addCategoryValidation, validateRequest('/admin/categories/add'), categoryController.postAddCategory);

router.get('/edit/:id', categoryController.getEditCategory);
router.post('/edit/:id', uploadCategoryImage, editCategoryValidation, validateRequest(), categoryController.postEditCategory);

router.patch('/:id/delete', categoryController.softDeleteCategory);
router.post('/delete/:id', categoryController.softDeleteCategory);

router.patch('/:id/restore', categoryController.restoreCategory);
router.post('/restore/:id', categoryController.restoreCategory);

module.exports = router;
