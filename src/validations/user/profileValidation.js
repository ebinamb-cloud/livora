import { body } from 'express-validator';
import {
  PASSWORD_REGEX,
  PHONE_REGEX,
  sanitizeTextInput,
  isValidPhonePattern,
} from '../../utils/validators.js';

// ── Edit Profile Validation ────────────────────────────────────────────────────
export const editProfileValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Full Name is required')
    .bail()
    .isLength({ min: 3, max: 50 })
    .withMessage('Name must be between 3 and 50 characters')
    .bail()
    .custom((value) => {
      const trimmed = value.trim();

      if (!/^(?=.*[A-Za-z])[A-Za-z\s.'-]+$/.test(trimmed)) {
        throw new Error('Name must contain letters and can only include spaces, periods, hyphens, and apostrophes');
      }

      const lettersOnly = trimmed.replace(/[\s.'-]/g, '').toLowerCase();
      if (new Set(lettersOnly).size === 1) {
        throw new Error('Please enter a valid name, not repeated characters');
      }

      return true;
    }),

  body('phone')
    .optional({ checkFalsy: true })
    .trim()
    .custom((value) => {
      if (!value) return true;

      if (!/^[0-9]{10}$/.test(value)) {
        throw new Error('Phone number must contain exactly 10 digits');
      }

      if (/^(\d)\1{9}$/.test(value)) {
        throw new Error('Please enter a valid 10-digit mobile number');
      }

      return true;
    }),

  body('gender')
    .optional({ checkFalsy: true })
    .trim()
    .isIn(['Male', 'Female', 'Other'])
    .withMessage('Invalid gender selection'),

  body('dob')
    .optional({ checkFalsy: true })
    .trim()
    .isDate({ format: 'YYYY-MM-DD' })
    .withMessage('Invalid date format')
    .bail()
    .custom((value) => {
      if (!value) return true;

      const dob = new Date(value);
      const today = new Date();

      dob.setHours(0, 0, 0, 0);
      today.setHours(0, 0, 0, 0);

      if (dob > today) {
        throw new Error('Date of birth cannot be in the future');
      }

      if (dob.getTime() === today.getTime()) {
        throw new Error('Date of birth cannot be today');
      }

      const maxAllowedDob = new Date(today.getFullYear() - 18, today.getMonth(), today.getDate());
      maxAllowedDob.setHours(0, 0, 0, 0);

      if (dob > maxAllowedDob) {
        throw new Error('You must be at least 18 years old');
      }

      return true;
    }),
];

// ── Change / Create Password Validation ───────────────────────────────────────
export const changePasswordValidation = [
  body('currentPassword')
    .if((value, { req }) => req.body && req.body.hasPassword === 'true')
    .notEmpty()
    .withMessage('Current Password is required'),

  body('newPassword')
    .notEmpty()
    .withMessage('New Password is required')
    .bail()
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters')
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
    .withMessage('Please confirm your new password')
    .bail()
    .custom((value, { req }) => {
      if (value !== req.body.newPassword) {
        throw new Error('Passwords do not match');
      }
      return true;
    }),
];

// ── Send / Verify Current Email OTP Validation ───────────────────────────────
export const verifyCurrentOtpValidation = [
  body('otp')
    .trim()
    .notEmpty()
    .withMessage('OTP is required')
    .isLength({ min: 6, max: 6 })
    .withMessage('OTP must be exactly 6 digits')
    .isNumeric()
    .withMessage('OTP must be numeric'),
];

// ── Check New Email Availability Validation ───────────────────────────────────
export const checkEmailAvailabilityValidation = [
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

// ── Send New Email OTP Validation ─────────────────────────────────────────────
export const sendNewEmailOtpValidation = [
  body('newEmail')
    .trim()
    .notEmpty()
    .withMessage('New email is required')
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

// ── Verify New Email OTP Validation ──────────────────────────────────────────
export const verifyNewOtpValidation = [
  body('otp')
    .trim()
    .notEmpty()
    .withMessage('OTP is required')
    .isLength({ min: 6, max: 6 })
    .withMessage('OTP must be exactly 6 digits')
    .isNumeric()
    .withMessage('OTP must be numeric'),
];

// ── Resend Edit Email OTP Validation ─────────────────────────────────────────
export const resendEditEmailOtpValidation = [
  body('step')
    .trim()
    .notEmpty()
    .withMessage('Step is required')
    .isIn(['current', 'new'])
    .withMessage('Invalid step value'),
];

// ── Send Email OTP Validation (legacy, kept for compatibility) ────────────────
export const sendEmailOtpValidation = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .bail()
    .isEmail()
    .withMessage('Invalid email format.')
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
