const { body, validationResult } = require('express-validator');
const User = require('../models/User');

// -- Shared field validators
const nameValidator = body('name')
  .trim()
  .notEmpty().withMessage('Full Name is required')
  .isLength({ min: 2, max: 50 }).withMessage('Name must be between 2 and 50 characters')
  .matches(/^(?=.*[A-Za-z])[A-Za-z\s]+$/)
  .withMessage('Name can only contain alphabets and spaces');

const phoneValidator = body('phone')
  .optional({ checkFalsy: true })
  .matches(/^[6-9]\d{9}$/).withMessage('Enter a valid 10-digit Indian mobile number');

const dobValidator = body('dob')
  .optional({ checkFalsy: true })
  .isDate().withMessage('Enter a valid date of birth');

const genderValidator = body('gender')
  .optional({ checkFalsy: true })
  .isIn(['Male', 'Female', 'Other']).withMessage('Invalid gender selected');

// -- editProfileValidation (Save Changes button)
exports.editProfileValidation = [
  nameValidator,
  phoneValidator,
  dobValidator,
  genderValidator,
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      req.session.error_msg = errors.array()[0].msg;
      req.session.oldInput = req.body;
      return res.redirect('/profile/edit');
    }
    next();
  }
];

// -- changePasswordValidation
exports.changePasswordValidation = [
  body('currentPassword')
    .custom(async (value, { req }) => {
      const user = await User.findById(req.session.userId);
      if (user.password && !value) {
        throw new Error('Current password is required');
      }
      return true;
    }),
  body('newPassword')
    .notEmpty().withMessage('New password is required')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/)
    .withMessage('Password must be at least 8 characters long, contain 1 uppercase, 1 lowercase, 1 number, and 1 special character'),
  body('confirmPassword')
    .notEmpty().withMessage('Confirm password is required')
    .custom((value, { req }) => {
      if (value !== req.body.newPassword) {
        throw new Error('New passwords do not match');
      }
      return true;
    }),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      req.session.error_msg = errors.array()[0].msg;
      return res.redirect('/profile/change-password');
    }
    next();
  }
];

// -- emailOtpValidation (Verify Email button - email format only)
exports.emailOtpValidation = [
  body('newEmail')
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Invalid email format.')
    .custom((value) => {
      const localPart = value.split('@')[0];
      if (/^\d+$/.test(localPart)) {
        throw new Error('Email username cannot contain only numbers');
      }
      return true;
    }),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, message: errors.array()[0].msg });
    }
    next();
  }
];
