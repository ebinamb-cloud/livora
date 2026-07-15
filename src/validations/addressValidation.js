const { body, validationResult } = require('express-validator');

exports.addressValidation = [
  body('fullName')
    .trim()
    .notEmpty().withMessage('Full Name is required')
    .matches(/^(?=.*[A-Za-z])[A-Za-z\s]+$/).withMessage('Name can only contain alphabets and spaces')
    .isLength({ min: 2, max: 50 }).withMessage('Name must be between 2 and 50 characters long'),
  body('phone')
    .trim()
    .notEmpty().withMessage('Mobile Number is required')
    .matches(/^[6-9]\d{9}$/).withMessage('Enter a valid 10-digit Indian mobile number'),
  body('alternatePhone')
    .optional({ checkFalsy: true })
    .trim()
    .matches(/^[6-9]\d{9}$/).withMessage('Enter a valid 10-digit Indian alternate mobile number'),
  body('pincode')
    .trim()
    .notEmpty().withMessage('PIN Code is required')
    .matches(/^\d{6}$/).withMessage('Enter a valid 6-digit PIN code'),
  body('house')
    .trim()
    .notEmpty().withMessage('House/Flat name is required')
    .matches(/[a-zA-Z0-9]/).withMessage('This field cannot contain only special characters.')
    .isLength({ max: 50 }).withMessage('Flat/House No. cannot exceed 50 characters.'),
  body('street')
    .trim()
    .notEmpty().withMessage('Street/Road name is required')
    .matches(/[a-zA-Z0-9]/).withMessage('This field cannot contain only special characters.')
    .isLength({ max: 50 }).withMessage('Street cannot exceed 50 characters.'),
  body('landmark')
    .optional({ checkFalsy: true })
    .trim()
    .matches(/[a-zA-Z0-9]/).withMessage('This field cannot contain only special characters.')
    .isLength({ max: 50 }).withMessage('Landmark cannot exceed 50 characters.'),
  body('city')
    .trim()
    .notEmpty().withMessage('City is required')
    .matches(/[a-zA-Z0-9]/).withMessage('This field cannot contain only special characters.')
    .isLength({ max: 50 }).withMessage('City cannot exceed 50 characters.'),
  body('district')
    .trim()
    .notEmpty().withMessage('District is required'),
  body('state')
    .trim()
    .notEmpty().withMessage('State is required')
    .isLength({ max: 50 }).withMessage('State cannot exceed 50 characters'),
  body('country')
    .trim()
    .notEmpty().withMessage('Country is required')
    .isLength({ max: 50 }).withMessage('Country cannot exceed 50 characters'),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      req.session.error_msg = errors.array()[0].msg;
      req.session.oldInput = req.body;
      
      const isEdit = req.path.includes('/edit');
      return res.redirect(isEdit ? `/address/edit/${req.params.id}` : '/address/new');
    }
    next();
  }
];
