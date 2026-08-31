const { body, param } = require('express-validator');
const { ORDER_STATUS } = require('../constants/orderStatus');

exports.updateStatusValidation = [
  body('orderStatus')
    .trim()
    .notEmpty().withMessage('Order status is required')
    .isIn(Object.values(ORDER_STATUS))
    .withMessage('Invalid order status value')
];

exports.requestDecisionValidation = [
  param('action')
    .trim()
    .notEmpty().withMessage('Action is required')
    .isIn(['approve', 'reject']).withMessage('Action must be either approve or reject')
];
