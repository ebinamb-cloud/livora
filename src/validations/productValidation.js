const { body } = require('express-validator');
const Product = require('../models/Product');
const Category = require('../models/Category');
const mongoose = require('mongoose');

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

exports.addProductValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Product name is required.')
    .bail()
    .custom((value) => {
      if (!value || !value.trim()) {
        throw new Error('Product name cannot consist of only spaces.');
      }
      return true;
    })
    .bail()
    .isLength({ min: 3, max: 100 })
    .withMessage('Product name must be between 3 and 100 characters.')
    .bail()
    .custom(async (value) => {
      const existing = await Product.findOne({
        name: { $regex: new RegExp('^' + escapeRegex(value.trim()) + '$', 'i') },
        isDeleted: false
      });
      if (existing) {
        throw new Error('Product with this name already exists.');
      }
      return true;
    }),

  body('category')
    .notEmpty()
    .withMessage('Category is required.')
    .bail()
    .custom(async (value) => {
      if (!mongoose.Types.ObjectId.isValid(value)) {
        throw new Error('Invalid category selected.');
      }
      const cat = await Category.findOne({ _id: value, isDeleted: false });
      if (!cat) {
        throw new Error('Selected category does not exist.');
      }
      return true;
    }),

  body('description')
    .trim()
    .notEmpty()
    .withMessage('Description is required.')
    .bail()
    .isLength({ min: 10, max: 2000 })
    .withMessage('Description must be between 10 and 2000 characters.'),

  body('price')
    .notEmpty()
    .withMessage('Price is required.')
    .bail()
    .isFloat({ gt: 0 })
    .withMessage('Price must be a positive number greater than 0.'),

  body('offerPrice')
    .optional({ checkFalsy: true })
    .isFloat({ min: 0 })
    .withMessage('Offer price cannot be negative.')
    .bail()
    .custom((value, { req }) => {
      const price = parseFloat(req.body.price);
      const offer = parseFloat(value);
      if (!isNaN(price) && !isNaN(offer) && offer > price) {
        throw new Error('Offer price cannot be greater than regular price.');
      }
      return true;
    }),

  body('stock')
    .notEmpty()
    .withMessage('Stock quantity is required.')
    .bail()
    .isInt({ min: 0 })
    .withMessage('Stock must be a non-negative integer (0 or greater).'),

  body('status')
    .notEmpty()
    .withMessage('Status is required.')
    .bail()
    .isIn(['active', 'inactive'])
    .withMessage('Status must be active or inactive.')
];

exports.editProductValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Product name is required.')
    .bail()
    .custom((value) => {
      if (!value || !value.trim()) {
        throw new Error('Product name cannot consist of only spaces.');
      }
      return true;
    })
    .bail()
    .isLength({ min: 3, max: 100 })
    .withMessage('Product name must be between 3 and 100 characters.')
    .bail()
    .custom(async (value, { req }) => {
      const productId = req.params.id;
      const existing = await Product.findOne({
        name: { $regex: new RegExp('^' + escapeRegex(value.trim()) + '$', 'i') },
        isDeleted: false,
        _id: { $ne: productId }
      });
      if (existing) {
        throw new Error('Product with this name already exists.');
      }
      return true;
    }),

  body('category')
    .notEmpty()
    .withMessage('Category is required.')
    .bail()
    .custom(async (value) => {
      if (!mongoose.Types.ObjectId.isValid(value)) {
        throw new Error('Invalid category selected.');
      }
      const cat = await Category.findOne({ _id: value, isDeleted: false });
      if (!cat) {
        throw new Error('Selected category does not exist.');
      }
      return true;
    }),

  body('description')
    .trim()
    .notEmpty()
    .withMessage('Description is required.')
    .bail()
    .isLength({ min: 10, max: 2000 })
    .withMessage('Description must be between 10 and 2000 characters.'),

  body('price')
    .notEmpty()
    .withMessage('Price is required.')
    .bail()
    .isFloat({ gt: 0 })
    .withMessage('Price must be a positive number greater than 0.'),

  body('offerPrice')
    .optional({ checkFalsy: true })
    .isFloat({ min: 0 })
    .withMessage('Offer price cannot be negative.')
    .bail()
    .custom((value, { req }) => {
      const price = parseFloat(req.body.price);
      const offer = parseFloat(value);
      if (!isNaN(price) && !isNaN(offer) && offer > price) {
        throw new Error('Offer price cannot be greater than regular price.');
      }
      return true;
    }),

  body('stock')
    .notEmpty()
    .withMessage('Stock quantity is required.')
    .bail()
    .isInt({ min: 0 })
    .withMessage('Stock must be a non-negative integer (0 or greater).'),

  body('status')
    .notEmpty()
    .withMessage('Status is required.')
    .bail()
    .isIn(['active', 'inactive'])
    .withMessage('Status must be active or inactive.')
];
