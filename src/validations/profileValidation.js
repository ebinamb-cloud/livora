const { body } = require('express-validator');
const { PASSWORD_REGEX, sanitizeTextInput } = require('../utils/validators');

// ── Edit Profile Validation ────────────────────────────────────────────────────
exports.editProfileValidation = [
  body('name')
    .trim()
    .notEmpty().withMessage('Full Name is required')
    .isLength({ min: 3, max: 50 }).withMessage('Name must be between 3 and 50 characters')
    .matches(/^[A-Za-z\s]+$/).withMessage('Name can only contain alphabets and spaces')
    .custom(sanitizeTextInput),

  body('phone')
    .optional({ checkFalsy: true })
    .trim()
    .matches(/^[0-9]{10}$/).withMessage('Please enter a valid 10-digit phone number'),

  body('gender')
    .optional({ checkFalsy: true })
    .trim()
    .isIn(['Male', 'Female', 'Other']).withMessage('Invalid gender selection'),

  body('dob')
    .optional({ checkFalsy: true })
    .trim()
    .isDate({ format: 'YYYY-MM-DD' }).withMessage('Invalid date format')
    .custom((value) => {
      const selectedDate = new Date(value);
      const today = new Date();
      if (selectedDate > today) {
        throw new Error('Date of birth cannot be in the future');
      }
      return true;
    })
];

// ── Change / Create Password Validation ───────────────────────────────────────
exports.changePasswordValidation = [
  body('currentPassword')
    .if((value, { req }) => req.body && req.body.hasPassword === 'true')
    .notEmpty().withMessage('Current Password is required'),

  body('newPassword')
    .notEmpty().withMessage('New Password is required')
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
    .matches(PASSWORD_REGEX)
    .withMessage(
      'Password must include an uppercase letter, a lowercase letter, a number, and a special character.'
    ),

  body('confirmPassword')
    .notEmpty().withMessage('Please confirm your new password')
    .custom((value, { req }) => {
      if (value !== req.body.newPassword) {
        throw new Error('Passwords do not match');
      }
      return true;
    })
];

// ── Send Email OTP Validation ─────────────────────────────────────────────────
exports.sendEmailOtpValidation = [
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Invalid email format.')
    .custom((value) => {
      const localPart = value.split('@')[0];
      if (/^\d+$/.test(localPart)) {
        throw new Error('Email username cannot contain only numbers');
      }
      return true;
    })
    .normalizeEmail()
];
