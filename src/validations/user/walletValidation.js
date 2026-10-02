import { body } from 'express-validator';
import * as walletService from '../../services/user/walletService.js';

export const addMoneyValidation = [
  body('amount')
    .trim()
    .notEmpty()
    .withMessage('Amount is required.')
    .bail()
    .custom((val) => {
      const strVal = String(val).trim();
      if (!/^\d+(\.\d{1,2})?$/.test(strVal)) {
        throw new Error('Please enter a valid positive monetary amount.');
      }
      const num = parseFloat(strVal);
      if (isNaN(num) || num <= 0) {
        throw new Error('Amount must be greater than ₹0.');
      }
      return true;
    })
    .bail()
    .custom(async (val, { req }) => {
      const num = parseFloat(String(val).trim());
      const userId = req.user ? req.user._id : null;
      if (!userId) return true;

      const todayTotal = await walletService.getTodayAddMoneyTotal(userId);

      if (todayTotal >= 50000) {
        throw new Error('You can add a maximum of ₹50,000 to your wallet per day.');
      }

      if (todayTotal + num > 50000) {
        const remaining = Math.max(0, 50000 - todayTotal);
        throw new Error(`You can add a maximum of ₹50,000 to your wallet per day.`);
      }

      return true;
    }),
];

export const bankWithdrawalValidation = [
  body('bankName')
    .trim()
    .notEmpty()
    .withMessage('Bank name is required.')
    .bail()
    .isLength({ min: 2, max: 100 })
    .withMessage('Bank name must be between 2 and 100 characters.')
    .bail()
    .matches(/^[a-zA-Z0-9\s.&'-]+$/)
    .withMessage('Bank name contains invalid characters.')
    .bail()
    .custom((val) => {
      if (/(.)\1{3,}/i.test(val.trim())) {
        throw new Error('Please enter a valid bank name, not repeated characters.');
      }
      return true;
    }),

  body('holderName')
    .trim()
    .notEmpty()
    .withMessage('Account holder name is required.')
    .bail()
    .isLength({ min: 3, max: 100 })
    .withMessage('Account holder name must be between 3 and 100 characters.')
    .bail()
    .matches(/^[a-zA-Z\s.'-]+$/)
    .withMessage('Account holder name must contain only letters and spaces.')
    .bail()
    .custom((val) => {
      const trimmed = val.trim();
      const letters = trimmed.match(/[A-Za-z]/g) || [];
      if (letters.length < 2) {
        throw new Error('Account holder name must contain at least 2 letters.');
      }
      if (/(.)\1{3,}/i.test(trimmed)) {
        throw new Error('Please enter a valid account holder name, not repeated characters.');
      }
      return true;
    }),

  body('accountNumber')
    .trim()
    .notEmpty()
    .withMessage('Account number is required.')
    .bail()
    .isNumeric()
    .withMessage('Account number must contain only numbers.')
    .bail()
    .isLength({ min: 8, max: 20 })
    .withMessage('Account number must be between 8 and 20 digits.')
    .bail()
    .custom((val) => {
      if (/(.)\1{7,}/.test(val.trim())) {
        throw new Error('Please enter a valid account number, not repeated digits.');
      }
      return true;
    }),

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
    .custom((val) => {
      const strVal = String(val).trim();
      if (!/^\d+(\.\d{1,2})?$/.test(strVal)) {
        throw new Error('Please enter a valid monetary amount.');
      }
      return true;
    })
    .bail()
    .isFloat({ min: 1 })
    .withMessage('Withdrawal amount must be at least ₹1.')
    .bail()
    .custom((value, { req }) => {
      const amt = Number(value);
      const bal = Number(req.user ? req.user.walletBalance : 0);
      if (amt > bal) {
        throw new Error(
          `Withdrawal amount cannot exceed available wallet balance of ₹${bal.toFixed(2)}.`
        );
      }
      return true;
    }),
];
