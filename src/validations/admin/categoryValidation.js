import { body } from 'express-validator';
import Category from '../../models/Category.js';

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

export const addCategoryValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Category name is required.')
    .bail()
    .custom((value) => {
      if (!value || !value.trim()) {
        throw new Error('Category name cannot consist of only spaces.');
      }
      if (!/[a-zA-Z]/.test(value)) {
        throw new Error(
          'Category name must contain letters and cannot consist of only numbers or special characters.'
        );
      }
      return true;
    })
    .bail()
    .isLength({ min: 3, max: 50 })
    .withMessage('Category name must be between 3 and 50 characters.')
    .bail()
    .custom(async (value) => {
      const existingCategory = await Category.findOne({
        name: { $regex: new RegExp('^' + escapeRegex(value.trim()) + '$', 'i') },
        isDeleted: false,
      });
      if (existingCategory) {
        throw new Error('Category with this name already exists.');
      }
      return true;
    }),

  body('description')
    .trim()
    .notEmpty()
    .withMessage('Description is required.')
    .bail()
    .custom((value) => {
      if (!value || !value.trim()) {
        throw new Error('Description cannot consist of only spaces.');
      }
      if (!/[a-zA-Z]/.test(value)) {
        throw new Error(
          'Description must contain meaningful letters and cannot consist of only numbers or special characters.'
        );
      }
      return true;
    })
    .bail()
    .isLength({ min: 10, max: 500 })
    .withMessage('Description must be between 10 and 500 characters.'),

  body('status')
    .notEmpty()
    .withMessage('Status is required.')
    .bail()
    .isIn(['active', 'inactive'])
    .withMessage('Status must be either active or inactive.'),
];

export const editCategoryValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Category name is required.')
    .bail()
    .custom((value) => {
      if (!value || !value.trim()) {
        throw new Error('Category name cannot consist of only spaces.');
      }
      if (!/[a-zA-Z]/.test(value)) {
        throw new Error(
          'Category name must contain letters and cannot consist of only numbers or special characters.'
        );
      }
      return true;
    })
    .bail()
    .isLength({ min: 3, max: 50 })
    .withMessage('Category name must be between 3 and 50 characters.')
    .bail()
    .custom(async (value, { req }) => {
      const categoryId = req.params.id;
      const existingCategory = await Category.findOne({
        name: { $regex: new RegExp('^' + escapeRegex(value.trim()) + '$', 'i') },
        isDeleted: false,
        _id: { $ne: categoryId },
      });
      if (existingCategory) {
        throw new Error('Category with this name already exists.');
      }
      return true;
    }),

  body('description')
    .trim()
    .notEmpty()
    .withMessage('Description is required.')
    .bail()
    .custom((value) => {
      if (!value || !value.trim()) {
        throw new Error('Description cannot consist of only spaces.');
      }
      if (!/[a-zA-Z]/.test(value)) {
        throw new Error(
          'Description must contain meaningful letters and cannot consist of only numbers or special characters.'
        );
      }
      return true;
    })
    .bail()
    .isLength({ min: 10, max: 500 })
    .withMessage('Description must be between 10 and 500 characters.'),

  body('status')
    .notEmpty()
    .withMessage('Status is required.')
    .bail()
    .isIn(['active', 'inactive'])
    .withMessage('Status must be either active or inactive.'),
];
