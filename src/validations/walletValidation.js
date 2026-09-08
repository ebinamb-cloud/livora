const { body } = require('express-validator');

exports.bankWithdrawalValidation = [
  body('bankName')
    .trim()
    .notEmpty()
    .withMessage('Bank name is required.')
    .bail()
    .isLength({ min: 2, max: 100 })
    .withMessage('Bank name must be between 2 and 100 characters.')
    .bail()
    .matches(/^[a-zA-Z0-9\s.&'-]+$/)
    .withMessage('Bank name contains invalid characters.'),

  body('holderName')
    .trim()
    .notEmpty()
    .withMessage('Account holder name is required.')
    .bail()
    .isLength({ min: 3, max: 100 })
    .withMessage('Account holder name must be between 3 and 100 characters.')
    .bail()
    .matches(/^[a-zA-Z\s.'-]+$/)
    .withMessage('Account holder name must contain only letters and spaces.'),

  body('accountNumber')
    .trim()
    .notEmpty()
    .withMessage('Account number is required.')
    .bail()
    .isNumeric()
    .withMessage('Account number must contain only numbers.')
    .bail()
    .isLength({ min: 8, max: 20 })
    .withMessage('Account number must be between 8 and 20 digits.'),

  body('confirmAccountNumber')
    .trim()
    .notEmpty()
    .withMessage('Confirm account number is required.')
    .bail()
    .custom((value, { req }) => {
      if (value !== req.body.accountNumber) {
        throw new Error('Account number and confirm account number do not match.');
      }
      return true;
    }),

  body('ifsc')
    .trim()
    .notEmpty()
    .withMessage('IFSC code is required.')
    .bail()
    .matches(/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/)
    .withMessage('Please enter a valid 11-character IFSC code (e.g. HDFC0001234).'),

  body('amount')
    .trim()
    .notEmpty()
    .withMessage('Withdrawal amount is required.')
    .bail()
    .isFloat({ min: 1 })
    .withMessage('Withdrawal amount must be at least ₹1.')
    .bail()
    .custom((value, { req }) => {
      const amt = Number(value);
      const bal = Number(req.user ? req.user.walletBalance : 0);
      if (amt > bal) {
        throw new Error(`Withdrawal amount cannot exceed available wallet balance of ₹${bal.toFixed(2)}.`);
      }
      return true;
    })
];
