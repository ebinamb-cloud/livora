// exports.signupValidation = [
//   body('name')
//   .trim()
//   .notEmpty().withMessage('Full Name is required')
//   .isLength({ min: 3 }).withMessage('Name must be at least 3 characters long')
//   .matches(/^(?=.*[A-Za-z])[A-Za-z\s]+$/)
//   .withMessage('Name must contain at least one alphabet and can only contain letters and spaces'),

//   body('email')
//   .trim()
//   .notEmpty().withMessage('Email address is required')
//   .isEmail().withMessage('Please enter a valid email address')
//   .custom((value) => {
//     const localPart = value.split('@')[0];

//     if (/^\d+$/.test(localPart)) {
//       throw new Error('Email username cannot contain only numbers');
//     }

//     return true;
//   })
//   .normalizeEmail(),

//   body('password')
//     .notEmpty().withMessage('Password is required')
//     .isLength({ min: 8 }).withMessage('Password must be at least 8 characters long')
//     .matches(/[A-Z]/).withMessage('Password must contain at least one uppercase letter')
//     .matches(/[a-z]/).withMessage('Password must contain at least one lowercase letter')
//     .matches(/[0-9]/).withMessage('Password must contain at least one number')
//     .matches(/[^a-zA-Z0-9]/).withMessage('Password must contain at least one special character'),

//   body('confirmPassword')
//     .custom((value, { req }) => {
//       if (value !== req.body.password) {
//         throw new Error('Confirm password must match the password');
//       }
//       return true;
//     }),

//   body('referralCode')
//     .optional({ checkFalsy: true })
//     .trim(),

//   body('terms')
//     .custom((value) => {
//       if (value !== 'on' && value !== 'true' && value !== true) {
//         throw new Error('You must agree to the Terms of Service and Privacy Policy');
//       }
//       return true;
//     })
// ];

// exports.loginValidation = [
//   body('email')
//     .trim()
//     .notEmpty().withMessage('Email is required')
//     .isEmail().withMessage('Please enter a valid email address')
//     .normalizeEmail(),

//   body('password')
//     .notEmpty().withMessage('Password is required')
// ];

// exports.forgotPasswordValidation = [
//   body('email')
//     .trim()
//     .notEmpty().withMessage('Email is required')
//     .isEmail().withMessage('Please enter a valid email address')
//     .normalizeEmail()
// ];

// exports.resetPasswordValidation = [
//   body('password')
//     .notEmpty().withMessage('Password is required')
//     .isLength({ min: 8 }).withMessage('Password must be at least 8 characters long')
//     .matches(/[A-Z]/).withMessage('Password must contain at least one uppercase letter')
//     .matches(/[a-z]/).withMessage('Password must contain at least one lowercase letter')
//     .matches(/[0-9]/).withMessage('Password must contain at least one number')
//     .matches(/[^a-zA-Z0-9]/).withMessage('Password must contain at least one special character'),

//   body('confirmPassword')
//     .custom((value, { req }) => {
//       if (value !== req.body.password) {
//         throw new Error('Confirm password must match the password');
//       }
//       return true;
//     })
// ];

// exports.verifyOtpValidation = [
//   body('otp')
//     .trim()
//     .notEmpty().withMessage('OTP is required')
//     .isLength({ min: 6, max: 6 }).withMessage('OTP must be exactly 6 digits')
//     .isNumeric().withMessage('OTP must be numeric')
// ];

import { body } from 'express-validator';

export const signupValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Full Name is required')
    .bail()
    .isLength({ min: 3 })
    .withMessage('Name must be at least 3 characters long')
    .bail()
    .custom((value) => {
      const trimmed = value.trim();
      if (!/^[A-Za-z\s.'-]+$/.test(trimmed)) {
        throw new Error('Name can only contain letters, spaces, periods, hyphens, and apostrophes');
      }
      const letters = trimmed.match(/[A-Za-z]/g) || [];
      if (letters.length < 2) {
        throw new Error('Name must contain at least 2 alphabetic characters');
      }
      if (/(.)\1{3,}/i.test(trimmed)) {
        throw new Error('Please enter a valid full name, not repeated characters');
      }
      const uniqueLetters = new Set(letters.map((c) => c.toLowerCase()));
      if (letters.length >= 4 && uniqueLetters.size < 2) {
        throw new Error('Please enter a valid full name, not repeated characters');
      }
      return true;
    }),

  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email address is required')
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

  body('password')
    .notEmpty()
    .withMessage('Password is required')
    .bail()
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long')
    .bail()
    .matches(/[A-Z]/)
    .withMessage('Password must contain at least one uppercase letter')
    .bail()
    .matches(/[a-z]/)
    .withMessage('Password must contain at least one lowercase letter')
    .bail()
    .matches(/[0-9]/)
    .withMessage('Password must contain at least one number')
    .bail()
    .matches(/[^a-zA-Z0-9]/)
    .withMessage('Password must contain at least one special character'),

  body('confirmPassword')
    .notEmpty()
    .withMessage('Confirm Password is required')
    .bail()
    .custom((value, { req }) => {
      if (value !== req.body.password) {
        throw new Error('Confirm password must match the password');
      }
      return true;
    }),

  body('referralCode').optional({ checkFalsy: true }).trim(),

  body('terms').custom((value) => {
    if (value !== 'on' && value !== 'true' && value !== true) {
      throw new Error('You must agree to the Terms of Service and Privacy Policy');
    }
    return true;
  }),
];

export const loginValidation = [
  body('email')
    .trim()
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

export const forgotPasswordValidation = [
  body('email')
    .trim()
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

export const resetPasswordValidation = [
  body('password')
    .notEmpty()
    .withMessage('Password is required')
    .bail()
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long')
    .bail()
    .matches(/[A-Z]/)
    .withMessage('Password must contain at least one uppercase letter')
    .bail()
    .matches(/[a-z]/)
    .withMessage('Password must contain at least one lowercase letter')
    .bail()
    .matches(/[0-9]/)
    .withMessage('Password must contain at least one number')
    .bail()
    .matches(/[^a-zA-Z0-9]/)
    .withMessage('Password must contain at least one special character'),

  body('confirmPassword')
    .notEmpty()
    .withMessage('Confirm Password is required')
    .bail()
    .custom((value, { req }) => {
      if (value !== req.body.password) {
        throw new Error('Confirm password must match the password');
      }
      return true;
    }),
];

export const verifyOtpValidation = [
  body('otp')
    .trim()
    .notEmpty()
    .withMessage('OTP is required')
    .bail()
    .isLength({ min: 6, max: 6 })
    .withMessage('OTP must be exactly 6 digits')
    .bail()
    .isNumeric()
    .withMessage('OTP must contain only numbers'),
];

export const registerValidation = signupValidation;
export const otpValidation = verifyOtpValidation;
