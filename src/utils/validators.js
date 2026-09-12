const { body } = require('express-validator');

// Common Regular Expressions
exports.PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
exports.PHONE_REGEX = /^[6-9][0-9]{9}$/;
exports.PINCODE_REGEX = /^[1-9][0-9]{5}$/;

/**
 * Validates that a phone number is not just repeated digits or common invalid patterns
 */
exports.isValidPhonePattern = (phone) => {
  if (!phone) return false;
  
  // Reject repeated digits (e.g., 9999999999, 8888888888)
  if (/^(\d)\1{9}$/.test(phone)) return false;
  
  // Reject sequential/common invalid patterns
  const invalidPatterns = ['1234567890', '0987654321', '0123456789'];
  if (invalidPatterns.includes(phone)) return false;
  
  return true;
};

/**
 * Validates that a string is not just symbols/punctuation
 */
exports.isSymbolsOnly = (str) => {
  if (!str) return false;
  // \w includes underscore, so we use [A-Za-z0-9] to correctly detect symbol-only strings
  const hasAlphanumeric = /[A-Za-z0-9]/.test(str);
  return !hasAlphanumeric;
};

/**
 * Validates that a string is not just numbers
 */
exports.isNumbersOnly = (str) => {
  if (!str) return false;
  return /^\d+$/.test(str.trim());
};

/**
 * Validates that a string does not consist of just repeated punctuation (e.g. "----", "...,")
 */
exports.hasRepeatedPunctuation = (str) => {
  if (!str) return false;
  // Matches strings made of only 1 repeated non-alphanumeric character (e.g. "-----", "_____", "....")
  return /^([^A-Za-z0-9])\1+$/.test(str.trim());
};

/**
 * Validates that a string is not just whitespace
 */
exports.isWhitespaceOnly = (str) => {
  if (!str) return false;
  return str.trim().length === 0;
};

/**
 * A combined custom validator for text inputs like names, addresses
 */
exports.sanitizeTextInput = (value) => {
  if (!value) return true; // Let notEmpty() handle empty fields
  
  if (exports.isWhitespaceOnly(value)) {
    throw new Error('Field cannot be only whitespace');
  }
  
  if (exports.isSymbolsOnly(value)) {
    throw new Error('Field cannot contain only symbols or punctuation');
  }

  if (exports.isNumbersOnly(value)) {
    throw new Error('Field cannot contain only numbers');
  }
  
  if (exports.hasRepeatedPunctuation(value)) {
    throw new Error('Field cannot contain repeated punctuation');
  }

  if (/[@!$%^*+=?<>~|_\[\]{}]/.test(value)) {
    throw new Error('Field contains invalid special characters (e.g. @, !, $)');
  }
  
  return true;
};


/**
 * Validates that text is meaningful (rejects repeated characters)
 */
exports.validateMeaningfulText = (value) => {
  if (!value) return true;

  const text = value.trim().toLowerCase();

  // Reject same character repeated 4 or more times (e.g. qqqq, aaaa, xxxx, 1111)
  if (/(.)\1{3,}/.test(text)) {
    throw new Error('Please enter a meaningful value, not repeated characters');
  }

  return true;
};
