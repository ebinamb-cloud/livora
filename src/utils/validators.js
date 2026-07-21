const { body } = require('express-validator');

// Common Regular Expressions
exports.PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
exports.PHONE_REGEX = /^[0-9]{10}$/;
exports.PINCODE_REGEX = /^[1-9][0-9]{5}$/;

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
  
  if (exports.hasRepeatedPunctuation(value)) {
    throw new Error('Field cannot contain repeated punctuation');
  }
  
  return true;
};
