import { body } from 'express-validator';
import {
  PINCODE_REGEX,
  sanitizeTextInput,
  PHONE_REGEX,
  isValidPhonePattern,
  validateMeaningfulText,
} from '../../utils/validators.js';

export const addressValidation = [
  body('fullName')
    .trim()
    .notEmpty()
    .withMessage('Full Name is required')
    .isLength({ min: 3, max: 50 })
    .withMessage('Name must be between 3 and 50 characters')
    .matches(/^(?=.*[A-Za-z])[A-Za-z\s\-'.]+$/)
    .withMessage('Name can only contain letters, spaces, hyphens, and apostrophes')
    .custom(sanitizeTextInput)
    .custom(validateMeaningfulText),

  body('phone')
    .trim()
    .notEmpty()
    .withMessage('Phone number is required')
    .matches(PHONE_REGEX)
    .withMessage('Please enter a valid 10-digit Indian mobile number')
    .custom((value) => {
      if (!isValidPhonePattern(value)) {
        throw new Error(
          'Please enter a valid mobile number, not repeated digits or sequential numbers'
        );
      }
      return true;
    }),

  body('alternatePhone')
    .optional({ checkFalsy: true })
    .trim()
    .matches(PHONE_REGEX)
    .withMessage('Alternate phone must be a valid 10-digit Indian mobile number')
    .custom((value) => {
      if (!isValidPhonePattern(value)) {
        throw new Error(
          'Please enter a valid mobile number, not repeated digits or sequential numbers'
        );
      }
      return true;
    }),

  body('house')
    .trim()
    .notEmpty()
    .withMessage('House No. / Building Name is required')
    .isLength({ max: 50 })
    .withMessage('House info cannot exceed 50 characters')
    .matches(/^(?=.*[A-Za-z0-9])[A-Za-z0-9\s,.\-/#']+$/)
    .withMessage(
      'House info contains invalid characters (e.g. @, !, $). Use only letters, numbers, spaces, and . , - / #'
    )
    .custom(sanitizeTextInput)
    .custom(validateMeaningfulText),

  body('street')
    .trim()
    .notEmpty()
    .withMessage('Road Name / Area / Colony is required')
    .isLength({ min: 2, max: 50 })
    .withMessage('Street info must be between 2 and 50 characters')
    .matches(/^(?=.*[A-Za-z0-9])[A-Za-z0-9\s,.\-/#']+$/)
    .withMessage(
      'Road/Street contains invalid characters (e.g. @, !, $). Use only letters, numbers, spaces, and . , - / #'
    )
    .custom(sanitizeTextInput)
    .custom(validateMeaningfulText),

  body('landmark')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 50 })
    .withMessage('Landmark cannot exceed 50 characters')
    .matches(/^(?=.*[A-Za-z0-9])[A-Za-z0-9\s,.\-/#']+$/)
    .withMessage(
      'Landmark contains invalid characters (e.g. @, !, $). Use only letters, numbers, spaces, and . , - / #'
    )
    .custom(sanitizeTextInput)
    .custom(validateMeaningfulText),

  body('city')
    .trim()
    .notEmpty()
    .withMessage('City is required')
    .isLength({ min: 2, max: 50 })
    .withMessage('City cannot exceed 50 characters')
    .matches(/^(?=.*[A-Za-z])[A-Za-z\s\-'.]+$/)
    .withMessage('City can only contain letters, spaces, hyphens, and dots')
    .custom(sanitizeTextInput)
    .custom(validateMeaningfulText),

  body('district')
    .trim()
    .notEmpty()
    .withMessage('District is required')
    .isLength({ min: 2, max: 50 })
    .withMessage('District cannot exceed 50 characters')
    .matches(/^(?=.*[A-Za-z])[A-Za-z\s\-'.]+$/)
    .withMessage('District can only contain letters, spaces, hyphens, and dots')
    .custom(sanitizeTextInput)
    .custom(validateMeaningfulText),

  body('state')
    .trim()
    .notEmpty()
    .withMessage('State is required')
    .isLength({ min: 2, max: 50 })
    .withMessage('State cannot exceed 50 characters')
    .matches(/^(?=.*[A-Za-z])[A-Za-z\s\-'.]+$/)
    .withMessage('State can only contain letters, spaces, hyphens, and dots')
    .custom(sanitizeTextInput)
    .custom(validateMeaningfulText),

  body('country')
    .trim()
    .notEmpty()
    .withMessage('Country is required')
    .isLength({ max: 50 })
    .withMessage('Country cannot exceed 50 characters')
    .matches(/^(?=.*[A-Za-z])[A-Za-z\s\-'.]+$/)
    .withMessage('Country can only contain letters and spaces'),

  body('pincode')
    .trim()
    .notEmpty()
    .withMessage('Pincode is required')
    .matches(PINCODE_REGEX)
    .withMessage('Please enter a valid 6-digit Indian pincode'),

  body('addressType')
    .optional({ checkFalsy: true })
    .trim()
    .isIn(['Home', 'Office', 'Other'])
    .withMessage('Invalid address type'),
];
