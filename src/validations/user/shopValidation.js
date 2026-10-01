import { body, param, query } from 'express-validator';
import mongoose from 'mongoose';

export const addToCartValidation = [
  body('productId')
    .notEmpty()
    .withMessage('Product ID is required')
    .bail()
    .custom((value) => {
      if (!mongoose.Types.ObjectId.isValid(value)) {
        throw new Error('Invalid product ID format');
      }
      return true;
    }),

  body('quantity')
    .optional()
    .isInt({ min: 1, max: 5 })
    .withMessage('Quantity must be an integer between 1 and 5'),

  body('color')
    .optional()
    .trim()
    .isString()
    .withMessage('Color must be a string'),

  body('size')
    .optional()
    .trim()
    .isString()
    .withMessage('Size must be a string'),

  body('fabric')
    .optional()
    .trim()
    .isString()
    .withMessage('Fabric must be a string')
];

export const updateCartValidation = [
  body('productId')
    .notEmpty()
    .withMessage('Product ID is required')
    .bail()
    .custom((value) => {
      if (!mongoose.Types.ObjectId.isValid(value)) {
        throw new Error('Invalid product ID format');
      }
      return true;
    }),

  body('action')
    .notEmpty()
    .withMessage('Action is required')
    .bail()
    .isIn(['increment', 'decrement', 'set'])
    .withMessage('Invalid quantity action'),

  body('quantity')
    .optional()
    .isInt({ min: 1, max: 5 })
    .withMessage('Quantity must be an integer between 1 and 5'),

  body('itemId')
    .optional()
    .custom((value) => {
      if (value && !mongoose.Types.ObjectId.isValid(value)) {
        throw new Error('Invalid item ID format');
      }
      return true;
    })
];

export const removeFromCartValidation = [
  body('productId')
    .optional({ checkFalsy: true })
    .custom((value) => {
      if (value && !mongoose.Types.ObjectId.isValid(value)) {
        throw new Error('Invalid product ID format');
      }
      return true;
    }),

  body('itemId')
    .optional({ checkFalsy: true })
    .custom((value) => {
      if (value && !mongoose.Types.ObjectId.isValid(value)) {
        throw new Error('Invalid item ID format');
      }
      return true;
    }),

  body().custom((b) => {
    const hasProduct = b.productId && mongoose.Types.ObjectId.isValid(b.productId);
    const hasItem = b.itemId && mongoose.Types.ObjectId.isValid(b.itemId);
    if (!hasProduct && !hasItem) {
      throw new Error('Invalid product or item selection');
    }
    return true;
  })
];

