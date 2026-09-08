const { body } = require('express-validator');
const Coupon = require('../models/Coupon');

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

exports.applyCouponValidation = [
  body('couponCode')
    .trim()
    .notEmpty()
    .withMessage('Coupon code is required.')
    .bail()
    .isLength({ min: 3, max: 30 })
    .withMessage('Coupon code must be between 3 and 30 characters.')
    .bail()
    .matches(/^[A-Za-z0-9_-]+$/)
    .withMessage('Coupon code contains invalid characters.')
];

exports.addCouponValidation = [
  body('code')
    .trim()
    .notEmpty()
    .withMessage('Coupon code is required.')
    .bail()
    .isLength({ min: 3, max: 30 })
    .withMessage('Coupon code must be between 3 and 30 characters.')
    .bail()
    .matches(/^[A-Za-z0-9_-]+$/)
    .withMessage('Coupon code should not contain invalid characters.')
    .bail()
    .custom(async (value) => {
      const cleanCode = value.trim().toUpperCase();
      const existing = await Coupon.findOne({
        code: { $regex: new RegExp('^' + escapeRegex(cleanCode) + '$', 'i') },
        isDeleted: false
      });
      if (existing) {
        throw new Error('Coupon code already exists.');
      }
      return true;
    }),

  body('discountType')
    .notEmpty()
    .withMessage('Discount type is required.')
    .bail()
    .isIn(['percentage', 'fixed'])
    .withMessage('Discount type must be either percentage or fixed.'),

  body('discountValue')
    .notEmpty()
    .withMessage((val, { req }) => {
      return req.body.discountType === 'percentage'
        ? 'Percentage discount is required.'
        : 'Discount amount is required.';
    })
    .bail()
    .isNumeric()
    .withMessage((val, { req }) => {
      return req.body.discountType === 'percentage'
        ? 'Percentage discount must be a valid number.'
        : 'Discount amount must be a valid number.';
    })
    .bail()
    .custom((val, { req }) => {
      const num = parseFloat(val);
      if (req.body.discountType === 'percentage') {
        if (isNaN(num) || num <= 0) {
          throw new Error('Percentage discount must be greater than 0.');
        }
        if (num > 100) {
          throw new Error('Percentage discount cannot exceed 100.');
        }
      } else {
        if (isNaN(num) || num <= 0) {
          throw new Error('Discount amount must be greater than 0.');
        }
      }
      return true;
    }),

  body('minPurchase')
    .optional({ checkFalsy: true })
    .isNumeric()
    .withMessage('Minimum purchase amount must be a valid number.')
    .bail()
    .custom((val) => {
      if (parseFloat(val) < 0) {
        throw new Error('Minimum purchase amount cannot be negative.');
      }
      return true;
    }),

  body('maxDiscount')
    .optional({ checkFalsy: true })
    .isNumeric()
    .withMessage('Maximum discount must be a valid number.')
    .bail()
    .custom((val) => {
      if (parseFloat(val) < 0) {
        throw new Error('Maximum discount cannot be negative.');
      }
      return true;
    }),

  body('startDate')
    .notEmpty()
    .withMessage('Start date is required.')
    .bail()
    .isISO8601()
    .withMessage('Start date must be a valid date.'),

  body('expiryDate')
    .notEmpty()
    .withMessage('Expiry date is required.')
    .bail()
    .isISO8601()
    .withMessage('Expiry date must be a valid date.')
    .bail()
    .custom((val, { req }) => {
      if (!val) return true;
      const expiry = new Date(val);
      if (isNaN(expiry.getTime())) return true;
      
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const expiryDay = new Date(expiry.getFullYear(), expiry.getMonth(), expiry.getDate());
      
      if (expiryDay < today) {
        throw new Error('Expiry date cannot be in the past.');
      }

      if (req.body.startDate) {
        const start = new Date(req.body.startDate);
        if (!isNaN(start.getTime())) {
          const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
          if (expiryDay < startDay) {
            throw new Error('Expiry date cannot be before the start date.');
          }
        }
      }
      return true;
    }),

  body('status')
    .notEmpty()
    .withMessage('Status is required.')
    .bail()
    .isIn(['active', 'inactive'])
    .withMessage('Status must be either active or inactive.')
];

exports.editCouponValidation = [
  body('code')
    .trim()
    .notEmpty()
    .withMessage('Coupon code is required.')
    .bail()
    .isLength({ min: 3, max: 30 })
    .withMessage('Coupon code must be between 3 and 30 characters.')
    .bail()
    .matches(/^[A-Za-z0-9_-]+$/)
    .withMessage('Coupon code should not contain invalid characters.')
    .bail()
    .custom(async (value, { req }) => {
      const couponId = req.params.id;
      const cleanCode = value.trim().toUpperCase();
      const existing = await Coupon.findOne({
        code: { $regex: new RegExp('^' + escapeRegex(cleanCode) + '$', 'i') },
        isDeleted: false,
        _id: { $ne: couponId }
      });
      if (existing) {
        throw new Error('Coupon code already exists.');
      }
      return true;
    }),

  body('discountType')
    .notEmpty()
    .withMessage('Discount type is required.')
    .bail()
    .isIn(['percentage', 'fixed'])
    .withMessage('Discount type must be either percentage or fixed.'),

  body('discountValue')
    .notEmpty()
    .withMessage((val, { req }) => {
      return req.body.discountType === 'percentage'
        ? 'Percentage discount is required.'
        : 'Discount amount is required.';
    })
    .bail()
    .isNumeric()
    .withMessage((val, { req }) => {
      return req.body.discountType === 'percentage'
        ? 'Percentage discount must be a valid number.'
        : 'Discount amount must be a valid number.';
    })
    .bail()
    .custom((val, { req }) => {
      const num = parseFloat(val);
      if (req.body.discountType === 'percentage') {
        if (isNaN(num) || num <= 0) {
          throw new Error('Percentage discount must be greater than 0.');
        }
        if (num > 100) {
          throw new Error('Percentage discount cannot exceed 100.');
        }
      } else {
        if (isNaN(num) || num <= 0) {
          throw new Error('Discount amount must be greater than 0.');
        }
      }
      return true;
    }),

  body('minPurchase')
    .optional({ checkFalsy: true })
    .isNumeric()
    .withMessage('Minimum purchase amount must be a valid number.')
    .bail()
    .custom((val) => {
      if (parseFloat(val) < 0) {
        throw new Error('Minimum purchase amount cannot be negative.');
      }
      return true;
    }),

  body('maxDiscount')
    .optional({ checkFalsy: true })
    .isNumeric()
    .withMessage('Maximum discount must be a valid number.')
    .bail()
    .custom((val) => {
      if (parseFloat(val) < 0) {
        throw new Error('Maximum discount cannot be negative.');
      }
      return true;
    }),

  body('startDate')
    .notEmpty()
    .withMessage('Start date is required.')
    .bail()
    .isISO8601()
    .withMessage('Start date must be a valid date.'),

  body('expiryDate')
    .notEmpty()
    .withMessage('Expiry date is required.')
    .bail()
    .isISO8601()
    .withMessage('Expiry date must be a valid date.')
    .bail()
    .custom((val, { req }) => {
      if (!val) return true;
      const expiry = new Date(val);
      if (isNaN(expiry.getTime())) return true;
      
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const expiryDay = new Date(expiry.getFullYear(), expiry.getMonth(), expiry.getDate());
      
      if (expiryDay < today) {
        throw new Error('Expiry date cannot be in the past.');
      }

      if (req.body.startDate) {
        const start = new Date(req.body.startDate);
        if (!isNaN(start.getTime())) {
          const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
          if (expiryDay < startDay) {
            throw new Error('Expiry date cannot be before the start date.');
          }
        }
      }
      return true;
    }),

  body('status')
    .notEmpty()
    .withMessage('Status is required.')
    .bail()
    .isIn(['active', 'inactive'])
    .withMessage('Status must be either active or inactive.')
];
