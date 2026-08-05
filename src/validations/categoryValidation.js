const { body } = require('express-validator');
const Category = require('../models/Category');

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

exports.addCategoryValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Category name is required.')
    .bail()
    .custom((value) => {
      if (!value || !value.trim()) {
        throw new Error('Category name cannot consist of only spaces.');
      }
      return true;
    })
    .bail()
    .isLength({ min: 2, max: 50 })
    .withMessage('Category name must be between 2 and 50 characters.')
    .bail()
    .custom(async (value) => {
      const existingCategory = await Category.findOne({
        name: { $regex: new RegExp('^' + escapeRegex(value.trim()) + '$', 'i') },
        isDeleted: false
      });
      if (existingCategory) {
        throw new Error('Category already exists.');
      }
      return true;
    }),

  body('description')
    .trim()
    .notEmpty()
    .withMessage('Description is required.')
    .bail()
    .isLength({ min: 5, max: 500 })
    .withMessage('Description must be between 5 and 500 characters.'),

  body('status')
    .notEmpty()
    .withMessage('Status is required.')
    .bail()
    .isIn(['active', 'inactive'])
    .withMessage('Status must be either active or inactive.')
];

exports.editCategoryValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Category name is required.')
    .bail()
    .custom((value) => {
      if (!value || !value.trim()) {
        throw new Error('Category name cannot consist of only spaces.');
      }
      return true;
    })
    .bail()
    .isLength({ min: 2, max: 50 })
    .withMessage('Category name must be between 2 and 50 characters.')
    .bail()
    .custom(async (value, { req }) => {
      const categoryId = req.params.id;
      const existingCategory = await Category.findOne({
        name: { $regex: new RegExp('^' + escapeRegex(value.trim()) + '$', 'i') },
        isDeleted: false,
        _id: { $ne: categoryId }
      });
      if (existingCategory) {
        throw new Error('Category already exists.');
      }
      return true;
    }),

  body('description')
    .trim()
    .notEmpty()
    .withMessage('Description is required.')
    .bail()
    .isLength({ min: 5, max: 500 })
    .withMessage('Description must be between 5 and 500 characters.'),

  body('status')
    .notEmpty()
    .withMessage('Status is required.')
    .bail()
    .isIn(['active', 'inactive'])
    .withMessage('Status must be either active or inactive.')
];
