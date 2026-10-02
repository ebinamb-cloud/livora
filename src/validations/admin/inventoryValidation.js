import { body } from 'express-validator';

export const updateStockValidation = [
  body('productId')
    .trim()
    .notEmpty()
    .withMessage('Product ID is required')
    .isMongoId()
    .withMessage('Invalid Product ID'),

  body('newStock')
    .trim()
    .notEmpty()
    .withMessage('Stock quantity is required.')
    .custom((value) => {
      const num = Number(value);
      if (isNaN(num)) {
        throw new Error('Stock quantity must be a valid number.');
      }
      if (!Number.isInteger(num)) {
        throw new Error('Stock must be a valid whole number.');
      }
      if (num < 0) {
        throw new Error('Stock cannot be negative.');
      }
      return true;
    }),
];
