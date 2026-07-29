const { body } = require('express-validator');
const { PASSWORD_REGEX, PHONE_REGEX, sanitizeTextInput } = require('../utils/validators');

// ── Edit Profile Validation ────────────────────────────────────────────────────
exports.editProfileValidation = [
  body('name')
    .trim()
    .notEmpty().withMessage('Full Name is required')
    .isLength({ min: 3, max: 50 }).withMessage('Name must be between 3 and 50 characters')
    .matches(/^(?=.*[A-Za-z])[A-Za-z\s]+$/).withMessage('Name must contain at least one letter and can only contain letters and spaces')
    .custom(sanitizeTextInput)
    .custom((value) => {
  const cleaned = value.replace(/\s+/g, '').toLowerCase();

  if (/^(.)\1+$/.test(cleaned)) {
    throw new Error('Please enter a valid name');
  }

  const uniqueLetters = new Set(cleaned);

  if (cleaned.length >= 6 && uniqueLetters.size < 3) {
    throw new Error('Please enter a valid name');
  }

  return true;
}),

  body('phone')
    .optional({ checkFalsy: true })
    .trim()
    .matches(PHONE_REGEX).withMessage('Please enter a valid 10-digit Indian mobile number')
    .custom((value) => {
      const { isValidPhonePattern } = require('../utils/validators');
      if (!isValidPhonePattern(value)) {
        throw new Error('Please enter a valid mobile number, not repeated digits or sequential numbers');
      }
      return true;
    }),

  body('gender')
    .optional({ checkFalsy: true })
    .trim()
    .isIn(['Male', 'Female', 'Other']).withMessage('Invalid gender selection'),

  body('dob')
    .optional({ checkFalsy: true })
    .trim()
    .isDate({ format: 'YYYY-MM-DD' }).withMessage('Invalid date format')
    .custom((value) => {
      const dob = new Date(value);
      const today = new Date();

      dob.setHours(0, 0, 0, 0);
      today.setHours(0, 0, 0, 0);

      if (dob > today) {
        throw new Error('Date of birth cannot be in the future');
      }

      // Age calculation
      let age = today.getFullYear() - dob.getFullYear();
      const monthDiff = today.getMonth() - dob.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
        age--;
      }

      if (age < 18) {
        throw new Error('You must be at least 18 years old');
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

// ── Send / Verify Current Email OTP Validation ───────────────────────────────
exports.verifyCurrentOtpValidation = [
  body('otp')
    .trim()
    .notEmpty().withMessage('OTP is required')
    .isLength({ min: 6, max: 6 }).withMessage('OTP must be exactly 6 digits')
    .isNumeric().withMessage('OTP must be numeric')
];

// ── Check New Email Availability Validation ───────────────────────────────────
exports.checkEmailAvailabilityValidation = [
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Please enter a valid email address')
    // .custom((value) => {
    //   const localPart = value.split('@')[0];
    //   if (/^\d+$/.test(localPart)) {
    //     throw new Error('Email username cannot contain only numbers');
    //   }
    //   return true;
    // })
    .custom((value) => {
  const localPart = value.split('@')[0].toLowerCase();

  // Reject username containing only numbers
  if (/^\d+$/.test(localPart)) {
    throw new Error('Email username cannot contain only numbers');
  }

  // Reject same character repeated
  if (/^(.)\1+$/.test(localPart)) {
    throw new Error('Please enter a valid email address');
  }

  return true;
})
    .normalizeEmail()
];

// ── Send New Email OTP Validation ─────────────────────────────────────────────
exports.sendNewEmailOtpValidation = [
  body('newEmail')
    .trim()
    .notEmpty().withMessage('New email is required')
    .isEmail().withMessage('Please enter a valid email address')
    .custom((value) => {
      const localPart = value.split('@')[0];
      if (/^\d+$/.test(localPart)) {
        throw new Error('Email username cannot contain only numbers');
      }
      return true;
    })
    .normalizeEmail()
];

// ── Verify New Email OTP Validation ──────────────────────────────────────────
exports.verifyNewOtpValidation = [
  body('otp')
    .trim()
    .notEmpty().withMessage('OTP is required')
    .isLength({ min: 6, max: 6 }).withMessage('OTP must be exactly 6 digits')
    .isNumeric().withMessage('OTP must be numeric')
];

// ── Resend Edit Email OTP Validation ─────────────────────────────────────────
exports.resendEditEmailOtpValidation = [
  body('step')
    .trim()
    .notEmpty().withMessage('Step is required')
    .isIn(['current', 'new']).withMessage('Invalid step value')
];

// ── Send Email OTP Validation (legacy, kept for compatibility) ────────────────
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
