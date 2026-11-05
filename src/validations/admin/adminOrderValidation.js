import { body, param } from 'express-validator';
import { ORDER_STATUS } from '../../constants/orderStatus.js';

export const updateStatusValidation = [
  body('orderStatus')
    .trim()
    .notEmpty()
    .withMessage('Order status is required')
    .isIn(Object.values(ORDER_STATUS))
    .withMessage('Invalid order status value')
    .custom((val) => {
      if (val === ORDER_STATUS.CANCELLED) {
        throw new Error('Admins are not permitted to cancel customer orders.');
      }
      return true;
    }),
];

export const requestDecisionValidation = [
  param('action')
    .trim()
    .notEmpty()
    .withMessage('Action is required')
    .isIn(['approve', 'reject'])
    .withMessage('Action must be either approve or reject'),
];
