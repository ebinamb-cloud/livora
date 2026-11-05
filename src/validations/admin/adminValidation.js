import { body, param } from 'express-validator';
import { PASSWORD_REGEX } from '../../utils/validators.js';

export const adminLoginValidation = [
  body('email')
    .notEmpty()
    .withMessage('Email is required')
    .bail()
    .isEmail()
    .withMessage('Please enter a valid email address')
    .bail()
    .custom((value) => {
      const localPart = value.split('@')[0];
      if (!/[A-Za-z]/.test(localPart)) {
        throw new Error('Please enter a valid email address');
      }
      return true;
    })
    .normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required'),
];

export const adminForgotPasswordValidation = [
  body('email')
    .notEmpty()
    .withMessage('Email is required')
    .bail()
    .isEmail()
    .withMessage('Please enter a valid email address')
    .bail()
    .custom((value) => {
      const localPart = value.split('@')[0];
      if (!/[A-Za-z]/.test(localPart)) {
        throw new Error('Please enter a valid email address');
      }
      return true;
    })
    .normalizeEmail(),
];

export const adminVerifyOtpValidation = [
  body('otp')
    .notEmpty()
    .withMessage('OTP is required')
    .isLength({ min: 6, max: 6 })
    .withMessage('OTP must be exactly 6 digits')
    .isNumeric()
    .withMessage('OTP must contain only numbers'),
];

export const adminResetPasswordValidation = [
  body('password')
    .notEmpty()
    .withMessage('Password is required')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long')
    .matches(PASSWORD_REGEX)
    .withMessage('Password must contain uppercase, lowercase, number, and special character'),
  body('confirmPassword').custom((value, { req }) => {
    if (value !== req.body.password) {
      throw new Error('Passwords do not match');
    }
    return true;
  }),
];

export const adminUserActionValidation = [param('id').isMongoId().withMessage('Invalid User ID.')];

export const adminReferralActionValidation = [
  param('id').isMongoId().withMessage('Invalid referral ID.'),
];
