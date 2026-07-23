const { body } = require('express-validator');
const { PINCODE_REGEX, sanitizeTextInput } = require('../utils/validators');

exports.addressValidation = [
  body('fullName')
    .trim()
    .notEmpty().withMessage('Full Name is required')
    .isLength({ min: 3, max: 50 }).withMessage('Name must be between 3 and 50 characters')
    .matches(/^[A-Za-z\s]+$/).withMessage('Name can only contain alphabets and spaces')
    .custom(sanitizeTextInput),

  body('phone')
    .trim()
    .notEmpty().withMessage('Phone number is required')
    .matches(/^[0-9]{10}$/).withMessage('Please enter a valid 10-digit phone number'),

  body('alternatePhone')
    .optional({ checkFalsy: true })
    .trim()
    .matches(/^[0-9]{10}$/).withMessage('Alternate phone must be a valid 10-digit number'),

  body('house')
    .trim()
    .notEmpty().withMessage('House No. / Building Name is required')
    .isLength({ max: 100 }).withMessage('House info cannot exceed 100 characters')
    .matches(/^[A-Za-z\s]+$/).withMessage('House info can only contain alphabets and spaces')
    .custom(sanitizeTextInput),

  body('street')
    .trim()
    .notEmpty().withMessage('Road Name / Area / Colony is required')
    .isLength({ max: 100 }).withMessage('Street info cannot exceed 100 characters')
    .matches(/^[A-Za-z\s]+$/).withMessage('Street info can only contain alphabets and spaces')
    .custom(sanitizeTextInput),

  body('landmark')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 50 }).withMessage('Landmark cannot exceed 50 characters')
    .matches(/^[A-Za-z\s]+$/).withMessage('landmark info can only contain alphabets and spaces')
    .custom(sanitizeTextInput),

  body('city')
    .trim()
    .notEmpty().withMessage('Town/Village is required')
    .isLength({ max: 50 }).withMessage('City cannot exceed 50 characters')
    .matches(/^[A-Za-z\s]+$/).withMessage('city info can only contain alphabets and spaces')
    .custom(sanitizeTextInput),

  body('district')
    .trim()
    .notEmpty().withMessage('District is required')
    .isLength({ max: 50 }).withMessage('District cannot exceed 50 characters')
    .custom(sanitizeTextInput),

  body('state')
    .trim()
    .notEmpty().withMessage('State is required')
    .isLength({ max: 50 }).withMessage('State cannot exceed 50 characters')
    .custom(sanitizeTextInput),

  body('country')
    .trim()
    .notEmpty().withMessage('Country is required')
    .isLength({ max: 50 }).withMessage('Country cannot exceed 50 characters'),

  body('pincode')
    .trim()
    .notEmpty().withMessage('Pincode is required')
    .matches(PINCODE_REGEX).withMessage('Please enter a valid 6-digit Indian pincode'),

  body('addressType')
    .optional({ checkFalsy: true })
    .trim()
    .isIn(['Home', 'Office', 'Other']).withMessage('Invalid address type')
];
