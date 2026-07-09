const { body, validationResult } = require('express-validator');
const User = require('../models/User');

exports.editProfileValidation = [
  body('name')
    .trim()
    .notEmpty().withMessage('Full Name is required')
    .isLength({ min: 2, max: 50 }).withMessage('Name must be between 2 and 50 characters'),
  body('phone')
    .optional({ checkFalsy: true })
    .matches(/^[6-9]\d{9}$/).withMessage('Enter a valid 10-digit Indian mobile number'),
  body('dob')
    .optional({ checkFalsy: true })
    .isDate().withMessage('Enter a valid date of birth'),
  body('gender')
    .optional({ checkFalsy: true })
    .isIn(['Male', 'Female', 'Other']).withMessage('Invalid gender selected'),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      req.session.error_msg = errors.array()[0].msg;
      return res.redirect('/profile/edit');
    }
    next();
  }
];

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

exports.emailOtpValidation = [
  body('newEmail')
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Invalid email format.')
    .custom(async (value, { req }) => {
      const user = await User.findOne({ email: value });
      if (user) {
        throw new Error('Email already exists.');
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
