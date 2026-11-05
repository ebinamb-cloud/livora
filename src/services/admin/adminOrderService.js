import Order from '../../models/Order.js';
import User from '../../models/User.js';
import Product from '../../models/Product.js';
import Coupon from '../../models/Coupon.js';
import AppError from '../../utils/AppError.js';
import {
  ORDER_STATUS,
  ORDER_TRANSITIONS,
  RETURN_STATUS,
  RETURN_TRANSITIONS,
  REQUEST_STATUS,
} from '../../constants/orderStatus.js';
import {
  calculateOrderStatus,
  restoreProductVariantStock,
  deductProductVariantStock,
} from '../user/orderService.js';
import mongoose from 'mongoose';
import * as walletService from '../user/walletService.js';

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

const SORT_MAP = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  amount_asc: { totalAmount: 1 },
  amount_desc: { totalAmount: -1 },
  id_asc: { orderId: 1 },
  id_desc: { orderId: -1 },
};

/**
 * Fetch paginated & filtered orders for Admin
 */
export const getAdminOrders = async ({
  search = '',
  sort = 'newest',
  status = 'all',
  page = 1,
  limit = 5,
}) => {
  const skip = (page - 1) * limit;
  const query = { paymentStatus: { $ne: 'Failed' } };

  if (status && status !== 'all') {
    query.$or = [
      { orderStatus: status },
      { 'items.status': status },
      { 'items.returnStatus': status },
    ];
  }

  if (search && search.trim().length > 0) {
    const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');

    // Search matching users
    const matchingUsers = await User.find({
      $or: [{ name: searchRegex }, { email: searchRegex }, { phone: searchRegex }],
    }).select('_id');

    const userIds = matchingUsers.map((u) => u._id);

    const searchConditions = [
      { orderId: searchRegex },
      { user: { $in: userIds } },
      { 'shippingAddress.fullName': searchRegex },
      { 'shippingAddress.phone': searchRegex },
    ];

    if (query.$or) {
      query.$and = [{ $or: query.$or }, { $or: searchConditions }];
      delete query.$or;
    } else {
      query.$or = searchConditions;
    }
  }

  const sortObj = SORT_MAP[sort] || SORT_MAP.newest;

  const totalOrders = await Order.countDocuments(query);
  const totalPages = Math.ceil(totalOrders / limit) || 1;

  const orders = await Order.find(query)
    .populate('user', 'name email phone')
    .sort(sortObj)
    .skip(skip)
    .limit(limit);

  return {
    orders,
    totalOrders,
    totalPages,
    currentPage: page,
    limit,
    skip,
  };
};

/**
 * Fetch single order by Order ID or ObjectId for Admin
 */
export const getAdminOrderById = async (identifier, shouldPopulate = true) => {
  let query = {};

  if (mongoose.Types.ObjectId.isValid(identifier)) {
    query.$or = [{ _id: identifier }, { orderId: identifier }];
  } else {
    query.orderId = identifier;
  }

  let orderQuery = Order.findOne(query);
  if (shouldPopulate) {
    orderQuery = orderQuery
      .populate('user', 'name email phone')
      .populate('items.product', 'name price images');
  }

  const order = await orderQuery;
  if (!order) {
    throw new AppError('Order not found.', 404);
  }

  return order;
};

/**
 * Check if the return/exchange period (7 days) for a delivered item has expired
 */
export const isReturnPeriodExpired = (item) => {
  if (!item || item.status !== ORDER_STATUS.DELIVERED) return false;

  let deliveredDate = item.deliveredAt;
  if (!deliveredDate && item.statusHistory) {
    const delEntry = item.statusHistory.find((e) => e.newStatus === ORDER_STATUS.DELIVERED);
    if (delEntry) deliveredDate = delEntry.changedAt;
  }
  if (!deliveredDate) return false;

  const expiryDate = new Date(deliveredDate);
  expiryDate.setDate(expiryDate.getDate() + 7);

  return new Date() > expiryDate;
};

/**
 * Calculate refund amount attributable to a specific item based on stored historical order totals.
 * Never recalculates from current Product/Offer/Coupon data.
 * Adheres strictly to:
 * - Paid amount only (returns 0 if order was not paid / free)
 * - Returns: shipping is non-refundable (delivered order)
 * - Cancellations: shipping is refundable only if full order is cancelled before delivery
 * - Partial returns: adjusts for coupon invalidation if retained items drop below coupon.minPurchase
 * - Prevents duplicate refunds (checks item.refunded)
 * - Caps refund so total refunds cannot exceed order.totalAmount
 */
async function getItemRefundAmount(order, item) {
  if (!order || !item) return 0;

  // Prevent duplicate refunds
  if (item.refunded || (item.refundAmount && item.refundAmount > 0)) {
    return 0;
  }

  // Refund is 0 if order payment was not completed
  const wasPaid =
    order.paymentStatus === 'Paid' ||
    order.paymentStatus === 'Refunded' ||
    order.paymentMethod === 'Wallet' ||
    (order.paymentMethod === 'Cash on Delivery' && item.status === ORDER_STATUS.DELIVERED);

  if (!wasPaid) {
    return 0;
  }

  if (!order.items || order.items.length === 0 || !order.totalAmount || order.totalAmount <= 0) {
    return 0;
  }

  const alreadyRefundedTotal = order.items.reduce((sum, i) => sum + (i.refundAmount || 0), 0);
  const maxAllowedRefund = Math.max(0, Math.round(order.totalAmount - alreadyRefundedTotal));
  if (maxAllowedRefund <= 0) {
    return 0;
  }

  const totalItemsSum = order.items.reduce((sum, i) => sum + (i.itemTotal || 0), 0);
  if (totalItemsSum <= 0) {
    return 0;
  }

  const itemItemId = (item._id || item.id || '').toString();

  // Find other items in the order that are NOT this item
  const otherItems = order.items.filter((i) => (i._id || i.id || '').toString() !== itemItemId);
  const unrefundedOthers = otherItems.filter(
    (i) =>
      !i.refunded &&
      i.status !== ORDER_STATUS.CANCELLED &&
      i.returnStatus !== RETURN_STATUS.REFUND_PROCESSED
  );

  const isReturn =
    item.returnStatus === RETURN_STATUS.REFUND_PROCESSED ||
    item.status === ORDER_STATUS.RETURNED ||
    (item.returnRequest && item.returnRequest.status === REQUEST_STATUS.APPROVED) ||
    item.status === ORDER_STATUS.DELIVERED;

  // Amount paid specifically for products (excluding shipping fee)
  const shippingFee = order.shippingFee || 0;
  const paidProductsTotal = Math.max(0, order.totalAmount - shippingFee);

  // If no other unrefunded items remain:
  if (unrefundedOthers.length === 0) {
    if (isReturn) {
      // Returns do not refund shipping fee
      const remainingReturnMax = Math.max(0, Math.round(paidProductsTotal - alreadyRefundedTotal));
      return Math.min(remainingReturnMax, maxAllowedRefund);
    } else {
      // Full cancellation prior to delivery refunds all remaining paid amount including shipping
      return maxAllowedRefund;
    }
  }

  // Partial return or partial cancellation:
  // Base proportional share of paid products
  const itemShare = (item.itemTotal || 0) / totalItemsSum;
  let itemRefund = Math.round(paidProductsTotal * itemShare);

  // Coupon adjustment check for partial returns:
  if (isReturn && order.couponCode && order.couponDiscount > 0) {
    try {
      const coupon = await Coupon.findOne({ code: order.couponCode });
      if (coupon && coupon.minPurchase && coupon.minPurchase > 0) {
        const remainingSubtotal = unrefundedOthers.reduce((sum, i) => sum + (i.itemTotal || 0), 0);
        if (remainingSubtotal < coupon.minPurchase) {
          // Retained items do not meet coupon minPurchase; adjust coupon benefit with tax
          const taxMultiplier = 1 + (order.taxRate || 18) / 100;
          const couponClawback = Math.round(order.couponDiscount * taxMultiplier);
          itemRefund = Math.max(0, itemRefund - couponClawback);
        }
      }
    } catch (e) {
      console.warn('Coupon lookup warning in refund calculation:', e.message);
    }
  }

  // Cap at remaining product total and total order amount
  if (isReturn) {
    const maxReturnCap = Math.max(0, Math.round(paidProductsTotal - alreadyRefundedTotal));
    itemRefund = Math.min(itemRefund, maxReturnCap);
  }
  itemRefund = Math.min(itemRefund, maxAllowedRefund);

  return Math.max(0, itemRefund);
}

/**
 * Update Individual Item Status
 */
export const updateAdminItemStatus = async (identifier, itemId, newStatus) => {
  if (newStatus === ORDER_STATUS.CANCELLED) {
    throw new AppError('Admins are not permitted to cancel customer order items.', 403);
  }
  const order = await getAdminOrderById(identifier, false);

  const allowedStatuses = Object.values(ORDER_STATUS);
  if (!allowedStatuses.includes(newStatus)) {
    throw new AppError('Invalid order status value.', 400);
  }

  let item = order.items.id(itemId);
  if (!item && itemId) {
    const idStr = itemId.toString();
    item = order.items.find(
      (i) =>
        (i._id && i._id.toString() === idStr) ||
        (i.product &&
          (i.product.toString() === idStr || (i.product._id && i.product._id.toString() === idStr)))
    );
  }

  if (!item) {
    throw new AppError('Order item not found.', 404);
  }

  if (item.status === newStatus) {
    return order;
  }

  // Prevent modifying items in terminal states or return workflow
  if (
    item.status === ORDER_STATUS.CANCELLED ||
    item.status === ORDER_STATUS.RETURNED ||
    item.returnStatus === RETURN_STATUS.REFUND_PROCESSED ||
    (item.returnStatus && item.returnStatus !== 'None') ||
    (item.returnRequest && item.returnRequest.status === REQUEST_STATUS.APPROVED)
  ) {
    throw new AppError(`Cannot change status of a ${item.status || 'returned'} item.`, 400);
  }

  const allowedTransitions = ORDER_TRANSITIONS[item.status] || [];
  if (!allowedTransitions.includes(newStatus)) {
    throw new AppError(
      `Invalid status transition from "${item.status}" to "${newStatus}".`,
      400
    );
  }

  const oldStatus = item.status;
  item.status = newStatus;

  if (newStatus === ORDER_STATUS.CANCELLED) {
    if (!item.cancelRequest) item.cancelRequest = { requested: false };
    item.cancelRequest.status = REQUEST_STATUS.APPROVED;
    item.cancellationReason = item.cancelRequest.reason || 'Cancelled by Admin';
    item.cancelledAt = new Date();

    if ((order.paymentStatus === 'Paid' || order.paymentMethod === 'Wallet' || order.paymentStatus === 'Refunded') && !item.refunded) {
      const itemRefund = await getItemRefundAmount(order, item);
      if (itemRefund > 0) {
        await walletService.creditWallet(
          order.user._id || order.user,
          itemRefund,
          `Refund for cancelled item (${item.productName}) in order #${order.orderId}`,
          'Order Cancellation Refund',
          order.orderId
        );
        item.refundAmount = itemRefund;
      }
      item.refunded = true;
      order.refundedAmount = order.items.reduce((sum, i) => sum + (i.refundAmount || 0), 0);
    }

    try {
      await restoreProductVariantStock(
        item.product ? item.product._id || item.product : null,
        item.color,
        item.size,
        item.fabric,
        item.quantity
      );
    } catch (err) {
      console.error('Non-fatal stock restoration warning:', err.message);
    }
  }

  if (newStatus === ORDER_STATUS.DELIVERED && !item.deliveredAt) {
    item.deliveredAt = new Date();
  }

  if (!item.statusHistory) item.statusHistory = [];
  item.statusHistory.push({
    previousStatus: oldStatus,
    newStatus: newStatus,
    changedAt: new Date(),
    undone: false,
  });

  order.markModified('items');
  order.orderStatus = calculateOrderStatus(order.items);
  if (order.orderStatus === ORDER_STATUS.DELIVERED) {
    if (order.paymentMethod === 'Cash on Delivery') {
      order.paymentStatus = 'Paid';
    }
    if (!order.deliveredAt) {
      order.deliveredAt = new Date();
    }
  }

  const activeNonRefunded = order.items.filter(
    (i) =>
      i.status !== ORDER_STATUS.CANCELLED &&
      i.returnStatus !== RETURN_STATUS.REFUND_PROCESSED &&
      !i.refunded
  );
  if (
    activeNonRefunded.length === 0 &&
    (order.paymentStatus === 'Paid' ||
      order.paymentMethod === 'Wallet' ||
      order.paymentStatus === 'Refunded') &&
    order.refundedAmount > 0
  ) {
    order.paymentStatus = 'Refunded';
  }

  await order.save();
  return order;
};

/**
 * Update Overall Order Status (Applies to all eligible items)
 */
export const updateOrderStatus = async (identifier, newStatus) => {
  if (newStatus === ORDER_STATUS.CANCELLED) {
    throw new AppError('Admins are not permitted to cancel customer orders.', 403);
  }
  const order = await getAdminOrderById(identifier, false);

  const allowedStatuses = Object.values(ORDER_STATUS);
  if (!allowedStatuses.includes(newStatus)) {
    throw new AppError('Invalid order status value.', 400);
  }

  if (order.orderStatus === newStatus) {
    return order;
  }

  if (
    order.orderStatus === ORDER_STATUS.CANCELLED ||
    order.orderStatus === ORDER_STATUS.RETURNED ||
    order.orderStatus === RETURN_STATUS.REFUND_PROCESSED
  ) {
    throw new AppError(`Cannot update status of a ${order.orderStatus.toLowerCase()} order.`, 400);
  }

  const isTerminalItem = (item) => {
    return (
      item.status === ORDER_STATUS.CANCELLED ||
      item.status === ORDER_STATUS.RETURNED ||
      item.status === ORDER_STATUS.DELIVERED ||
      item.returnStatus === RETURN_STATUS.REFUND_PROCESSED ||
      (item.returnStatus && item.returnStatus !== 'None') ||
      (item.returnRequest && item.returnRequest.status === REQUEST_STATUS.APPROVED)
    );
  };

  const eligibleItems = order.items.filter((item) => !isTerminalItem(item));

  if (eligibleItems.length === 0) {
    throw new AppError(
      `No eligible items available to update to "${newStatus}".`,
      400
    );
  }

  // Validate that the requested transition is valid for EVERY eligible item
  for (const item of eligibleItems) {
    if (item.status === newStatus) continue;
    const allowed = ORDER_TRANSITIONS[item.status] || [];
    if (!allowed.includes(newStatus)) {
      throw new AppError(
        `Cannot update overall order to "${newStatus}". Item "${item.productName}" cannot transition from "${item.status}" to "${newStatus}".`,
        400
      );
    }
  }

  const statusDate = new Date();

  for (const item of eligibleItems) {
    if (item.status === newStatus) continue;

    const oldStatus = item.status;
    item.status = newStatus;

    if (!item.statusHistory) item.statusHistory = [];
    item.statusHistory.push({
      previousStatus: oldStatus,
      newStatus: newStatus,
      changedAt: statusDate,
      undone: false,
    });

    if (newStatus === ORDER_STATUS.DELIVERED && !item.deliveredAt) {
      item.deliveredAt = statusDate;
    }

    if (newStatus === ORDER_STATUS.CANCELLED) {
      if (!item.cancelRequest) item.cancelRequest = { requested: false };
      item.cancelRequest.status = REQUEST_STATUS.APPROVED;
      item.cancellationReason = item.cancelRequest.reason || 'Cancelled by Admin';
      item.cancelledAt = statusDate;

      if (
        (order.paymentStatus === 'Paid' ||
          order.paymentMethod === 'Wallet' ||
          order.paymentStatus === 'Refunded') &&
        !item.refunded
      ) {
        const itemRefund = await getItemRefundAmount(order, item);
        if (itemRefund > 0) {
          await walletService.creditWallet(
            order.user._id || order.user,
            itemRefund,
            `Refund for cancelled item (${item.productName}) in order #${order.orderId}`,
            'Order Cancellation Refund',
            order.orderId
          );
          item.refundAmount = itemRefund;
        }
        item.refunded = true;
      }

      try {
        await restoreProductVariantStock(
          item.product ? item.product._id || item.product : null,
          item.color,
          item.size,
          item.fabric,
          item.quantity
        );
      } catch (err) {
        console.error('Non-fatal stock restoration warning:', err.message);
      }
    }
  }

  order.markModified('items');
  order.refundedAmount = order.items.reduce((sum, i) => sum + (i.refundAmount || 0), 0);
  order.orderStatus = calculateOrderStatus(order.items);

  if (order.orderStatus === ORDER_STATUS.DELIVERED) {
    if (order.paymentMethod === 'Cash on Delivery') {
      order.paymentStatus = 'Paid';
    }
    if (!order.deliveredAt) {
      order.deliveredAt = statusDate;
    }
  }

  const activeNonRefundedOverall = order.items.filter(
    (i) =>
      i.status !== ORDER_STATUS.CANCELLED &&
      i.returnStatus !== RETURN_STATUS.REFUND_PROCESSED &&
      !i.refunded
  );
  if (
    activeNonRefundedOverall.length === 0 &&
    (order.paymentStatus === 'Paid' ||
      order.paymentMethod === 'Wallet' ||
      order.paymentStatus === 'Refunded') &&
    order.refundedAmount > 0
  ) {
    order.paymentStatus = 'Refunded';
  }

  await order.save();
  return order;
};

/**
 * Admin Approve Cancellation Request
 */
export const approveCancellation = async (identifier, itemId) => {
  const order = await getAdminOrderById(identifier);
  const item = order.items.id(itemId);

  if (!item) {
    throw new AppError('Order item not found.', 404);
  }

  if (!item.cancelRequest || !item.cancelRequest.requested) {
    throw new AppError('No cancellation request found for this item.', 400);
  }

  if (item.cancelRequest.status !== REQUEST_STATUS.PENDING) {
    throw new AppError(
      `Cancellation request has already been ${item.cancelRequest.status.toLowerCase()}.`,
      400
    );
  }

  const oldStatus = item.status;
  item.cancelRequest.status = REQUEST_STATUS.APPROVED;
  item.status = ORDER_STATUS.CANCELLED;
  item.cancellationReason = item.cancelRequest.reason;
  item.cancelledAt = new Date();

  if (!item.statusHistory) item.statusHistory = [];
  item.statusHistory.push({
    previousStatus: oldStatus,
    newStatus: ORDER_STATUS.CANCELLED,
    changedAt: new Date(),
    undone: false,
  });

  // Process Wallet Refund if order was paid and not already refunded
  if ((order.paymentStatus === 'Paid' || order.paymentMethod === 'Wallet' || order.paymentStatus === 'Refunded') && !item.refunded) {
    const itemRefund = await getItemRefundAmount(order, item);
    if (itemRefund > 0) {
      await walletService.creditWallet(
        order.user._id || order.user,
        itemRefund,
        `Refund for cancelled item (${item.productName}) in order #${order.orderId}`,
        'Order Cancellation Refund',
        order.orderId
      );
      item.refundAmount = itemRefund;
    }
    item.refunded = true;
    order.refundedAmount = order.items.reduce((sum, i) => sum + (i.refundAmount || 0), 0);
  }

  // Restore stock exactly once
  await restoreProductVariantStock(
    item.product ? item.product._id || item.product : null,
    item.color,
    item.size,
    item.fabric,
    item.quantity
  );

  order.orderStatus = calculateOrderStatus(order.items);

  const activeNonRefunded = order.items.filter(
    (i) => i.status !== ORDER_STATUS.CANCELLED && !i.refunded
  );
  if (activeNonRefunded.length === 0 && order.paymentStatus === 'Paid') {
    order.paymentStatus = 'Refunded';
  }

  await order.save();
  return order;
};

/**
 * Admin Reject Cancellation Request
 */
export const rejectCancellation = async (identifier, itemId) => {
  const order = await getAdminOrderById(identifier);
  const item = order.items.id(itemId);

  if (!item) {
    throw new AppError('Order item not found.', 404);
  }

  if (!item.cancelRequest || !item.cancelRequest.requested) {
    throw new AppError('No cancellation request found for this item.', 400);
  }

  if (item.cancelRequest.status !== REQUEST_STATUS.PENDING) {
    throw new AppError(
      `Cancellation request has already been ${item.cancelRequest.status.toLowerCase()}.`,
      400
    );
  }

  item.cancelRequest.status = REQUEST_STATUS.REJECTED;
  await order.save();
  return order;
};

/**
 * Stage 1: Admin Approve Return Request (Sets returnRequest.status to Approved and returnStatus to Return Approved)
 */
export const approveReturn = async (identifier, itemId) => {
  const order = await getAdminOrderById(identifier);
  const item = order.items.id(itemId);

  if (!item) {
    throw new AppError('Order item not found.', 404);
  }

  if (!item.returnRequest || !item.returnRequest.requested) {
    throw new AppError('No return request found for this item.', 400);
  }

  if (item.returnRequest.status !== REQUEST_STATUS.PENDING) {
    throw new AppError(
      `Return request has already been ${item.returnRequest.status.toLowerCase()}.`,
      400
    );
  }

  item.returnRequest.status = REQUEST_STATUS.APPROVED;
  item.returnStatus = RETURN_STATUS.APPROVED;
  item.returnReason = item.returnRequest.reason;

  order.markModified('items');
  order.orderStatus = calculateOrderStatus(order.items);
  await order.save();
  return order;
};

/**
 * Update Item Return Status (Return Approved -> Pickup Initiated -> Picked Up -> Refund Processed)
 */
export const updateAdminReturnStatus = async (identifier, itemId, newReturnStatus) => {
  const order = await getAdminOrderById(identifier, false);

  let item = order.items.id(itemId);
  if (!item && itemId) {
    const idStr = itemId.toString();
    item = order.items.find(
      (i) =>
        (i._id && i._id.toString() === idStr) ||
        (i.product &&
          (i.product.toString() === idStr || (i.product._id && i.product._id.toString() === idStr)))
    );
  }
  if (!item && order.items && order.items.length > 0) {
    item = order.items[0];
  }

  if (!item) {
    throw new AppError('Order item not found.', 404);
  }

  const isApprovedReturn =
    (item.returnRequest && item.returnRequest.status === REQUEST_STATUS.APPROVED) ||
    (item.returnStatus && item.returnStatus !== RETURN_STATUS.NONE);

  if (!isApprovedReturn) {
    throw new AppError('This item does not have an approved return request.', 400);
  }

  if (item.returnStatus === RETURN_STATUS.REFUND_PROCESSED) {
    throw new AppError('This item has been returned and its status cannot be changed.', 400);
  }

  if (item.returnStatus === newReturnStatus) {
    return order;
  }

  const currentReturnStatus =
    !item.returnStatus || item.returnStatus === RETURN_STATUS.NONE
      ? RETURN_STATUS.APPROVED
      : item.returnStatus;

  const validReturnStatuses = [
    RETURN_STATUS.APPROVED,
    RETURN_STATUS.PICKUP_INITIATED,
    RETURN_STATUS.PICKED_UP,
    RETURN_STATUS.REFUND_PROCESSED,
  ];

  if (!validReturnStatuses.includes(newReturnStatus)) {
    throw new AppError('Invalid return status value.', 400);
  }

  item.returnStatus = newReturnStatus;

  if (newReturnStatus === RETURN_STATUS.REFUND_PROCESSED) {
    item.returnedAt = new Date();

    if (!item.refunded) {
      const itemRefund = await getItemRefundAmount(order, item);
      if (itemRefund > 0) {
        await walletService.creditWallet(
          order.user._id || order.user,
          itemRefund,
          `Refund for returned product (${item.productName}) in order #${order.orderId}`,
          'Order Return Refund',
          order.orderId
        );
        item.refundAmount = itemRefund;
      }
      item.refunded = true;
      order.refundedAmount = order.items.reduce((sum, i) => sum + (i.refundAmount || 0), 0);
    }

    try {
      await restoreProductVariantStock(
        item.product ? item.product._id || item.product : null,
        item.color,
        item.size,
        item.fabric,
        item.quantity
      );
    } catch (stockErr) {
      console.error('Non-fatal stock restoration warning:', stockErr.message);
    }
  }

  order.markModified('items');
  order.orderStatus = calculateOrderStatus(order.items);
  await order.save();
  return order;
};

/**
 * Admin Reject Return Request
 */
export const rejectReturn = async (identifier, itemId) => {
  const order = await getAdminOrderById(identifier);
  const item = order.items.id(itemId);

  if (!item) {
    throw new AppError('Order item not found.', 404);
  }

  if (!item.returnRequest || !item.returnRequest.requested) {
    throw new AppError('No return request found for this item.', 400);
  }

  if (item.returnRequest.status !== REQUEST_STATUS.PENDING) {
    throw new AppError(
      `Return request has already been ${item.returnRequest.status.toLowerCase()}.`,
      400
    );
  }

  item.returnRequest.status = REQUEST_STATUS.REJECTED;
  await order.save();
  return order;
};

/**
 * Fetch pending cancellation and return requests
 */
export const getPendingRequests = async (type = 'all') => {
  let query = {};
  if (type === 'cancellation') {
    query['items.cancelRequest.status'] = REQUEST_STATUS.PENDING;
  } else if (type === 'return') {
    query['items.returnRequest.status'] = REQUEST_STATUS.PENDING;
  } else {
    query.$or = [
      { 'items.cancelRequest.status': REQUEST_STATUS.PENDING },
      { 'items.returnRequest.status': REQUEST_STATUS.PENDING },
    ];
  }

  const orders = await Order.find(query)
    .populate('user', 'name email phone')
    .sort({ updatedAt: -1 });

  return orders;
};
