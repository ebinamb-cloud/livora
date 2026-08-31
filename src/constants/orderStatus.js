/**
 * Centralized Order & Request Status Constants for Livora
 */

const ORDER_STATUS = {
  PENDING: 'Pending',
  SHIPPED: 'Shipped',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled'
};

const ORDER_TRANSITIONS = {
  [ORDER_STATUS.PENDING]: [ORDER_STATUS.SHIPPED, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.SHIPPED]: [ORDER_STATUS.OUT_FOR_DELIVERY, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.OUT_FOR_DELIVERY]: [ORDER_STATUS.DELIVERED, ORDER_STATUS.CANCELLED],
  [ORDER_STATUS.DELIVERED]: [],
  [ORDER_STATUS.CANCELLED]: []
};

const RETURN_STATUS = {
  NONE: 'None',
  APPROVED: 'Return Approved',
  PICKUP_INITIATED: 'Pickup Initiated',
  PICKED_UP: 'Picked Up',
  REFUND_PROCESSED: 'Refund Processed'
};

const RETURN_TRANSITIONS = {
  [RETURN_STATUS.APPROVED]: [RETURN_STATUS.PICKUP_INITIATED],
  [RETURN_STATUS.PICKUP_INITIATED]: [RETURN_STATUS.PICKED_UP],
  [RETURN_STATUS.PICKED_UP]: [RETURN_STATUS.REFUND_PROCESSED]
};

const REQUEST_STATUS = {
  NONE: 'None',
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected'
};

const CANCELLATION_REASONS = [
  'Ordered by mistake',
  'Found a better product',
  'Delivery is taking too long',
  'Changed my mind',
  'Other'
];

const RETURN_REASONS = [
  'Damaged product',
  'Wrong product received',
  'Size/fit issue',
  'Product differs from description',
  'Quality issue',
  'Other'
];

const LOW_STOCK_LIMIT = 5;
const RETURN_WINDOW_DAYS = 7;

module.exports = {
  ORDER_STATUS,
  ORDER_TRANSITIONS,
  RETURN_STATUS,
  RETURN_TRANSITIONS,
  REQUEST_STATUS,
  CANCELLATION_REASONS,
  RETURN_REASONS,
  LOW_STOCK_LIMIT,
  RETURN_WINDOW_DAYS
};
