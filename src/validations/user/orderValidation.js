import { body } from 'express-validator';
import { sanitizeTextInput, validateMeaningfulText } from '../../utils/validators.js';
import { CANCELLATION_REASONS, RETURN_REASONS } from '../../constants/orderStatus.js';

const validateReasonText = (value) => {
  if (!value) return true;
  const str = value.trim();
  if (str.length === 0) {
    throw new Error('Please enter a valid reason');
  }
  if (!/[a-zA-Z]/.test(str)) {
    throw new Error('Reason must contain text, not just numbers or special characters');
  }
  if (/(.)\1{3,}/.test(str)) {
    throw new Error('Reason cannot consist of repeated characters');
  }
  return true;
};

export const placeOrderValidation = [
  body('addressId')
    .trim()
    .notEmpty()
    .withMessage('Please select a delivery address')
    .isMongoId()
    .withMessage('Invalid delivery address selection'),
];

export const cancelOrderValidation = [
  body('reasonOption')
    .trim()
    .notEmpty()
    .withMessage('Cancellation reason is required')
    .bail()
    .isIn(CANCELLATION_REASONS)
    .withMessage('Invalid cancellation reason selected'),

  body('customReason')
    .if((value, { req }) => req.body && req.body.reasonOption === 'Other')
    .trim()
    .notEmpty()
    .withMessage('Please specify your reason for cancellation')
    .bail()
    .isLength({ min: 5, max: 200 })
    .withMessage('Custom reason must be between 5 and 200 characters')
    .custom(sanitizeTextInput)
    .custom(validateMeaningfulText)
    .custom(validateReasonText),

  body('quantity')
    .optional({ checkFalsy: true })
    .custom((val) => {
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        const num = Number(val);
        if (isNaN(num) || !Number.isInteger(num) || num <= 0) {
          throw new Error('Quantity must be at least 1');
        }
      }
      return true;
    }),
];

export const returnOrderValidation = [
  body('reasonOption')
    .trim()
    .notEmpty()
    .withMessage('Return reason is required')
    .bail()
    .isIn(RETURN_REASONS)
    .withMessage('Invalid return reason selected'),

  body('customReason')
    .if((value, { req }) => req.body && req.body.reasonOption === 'Other')
    .trim()
    .notEmpty()
    .withMessage('Please specify your reason for return')
    .bail()
    .isLength({ min: 5, max: 300 })
    .withMessage('Custom reason must be between 5 and 300 characters')
    .custom(sanitizeTextInput)
    .custom(validateMeaningfulText)
    .custom(validateReasonText),

  body('quantity')
    .optional({ checkFalsy: true })
    .custom((val) => {
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        const num = Number(val);
        if (isNaN(num) || !Number.isInteger(num) || num <= 0) {
          throw new Error('Quantity must be at least 1');
        }
      }
      return true;
    }),
];
