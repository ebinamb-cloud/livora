import * as adminOrderService from '../../services/admin/adminOrderService.js';
import catchAsync from '../../utils/catchAsync.js';
import { validationResult } from 'express-validator';
import {
  ORDER_STATUS,
  ORDER_TRANSITIONS,
  RETURN_STATUS,
  RETURN_TRANSITIONS,
} from '../../constants/orderStatus.js';

export const getOrders = catchAsync(async (req, res, next) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 5;
  const search = (req.query.search || '').trim();
  const sort = req.query.sort || 'newest';
  const status = req.query.status || 'all';
  const data = await adminOrderService.getAdminOrders({
    search,
    sort,
    status,
    page,
    limit,
  });

  const safeCurrentPage = Math.min(Math.max(1, page), Math.max(1, data.totalPages));
  const hasNext = safeCurrentPage < data.totalPages;
  const hasPrevious = safeCurrentPage > 1;

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;
  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  res.render('admin/orders/list', {
    title: 'Order Management - Livora Admin',
    orders: data.orders,
    totalOrders: data.totalOrders,
    totalPages: data.totalPages,
    currentPage: safeCurrentPage,
    limit: data.limit,
    startIndex: data.skip,
    hasNext,
    hasPrevious,
    search,
    sort,
    status,
    statuses: Object.values(ORDER_STATUS).filter((s) => s !== ORDER_STATUS.CANCELLED),
    success_msg,
    error_msg,
    layout: 'layouts/admin-layout',
    path: '/admin/orders',
  });
});

export const getOrderDetails = catchAsync(async (req, res, next) => {
  const orderId = req.params.id;
  const order = await adminOrderService.getAdminOrderById(orderId);

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;
  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  res.render('admin/orders/detail', {
    title: `Order #${order.orderId} - Livora Admin`,
    order,
    statuses: Object.values(ORDER_STATUS),
    ORDER_TRANSITIONS,
    RETURN_STATUS,
    RETURN_TRANSITIONS,
    success_msg,
    error_msg,
    layout: 'layouts/admin-layout',
    path: '/admin/orders',
  });
});

export const blockAdminOrderCancellation = (req, res) => {
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));
  const message = 'Admins are not permitted to cancel customer orders.';
  if (isAjax) {
    return res.status(403).json({ success: false, message });
  }
  req.session.error_msg = message;
  res.redirect(`/admin/orders/${req.params.id}`);
};

export const blockAdminItemCancellation = (req, res) => {
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));
  const message = 'Admins are not permitted to cancel customer order items.';
  if (isAjax) {
    return res.status(403).json({ success: false, message });
  }
  req.session.error_msg = message;
  res.redirect(`/admin/orders/${req.params.id}`);
};

export const updateOrderStatus = catchAsync(async (req, res, next) => {
  const orderId = req.params.id;
  const { orderStatus } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  if (orderStatus === ORDER_STATUS.CANCELLED) {
    if (isAjax) {
      return res.status(403).json({
        success: false,
        message: 'Admins are not permitted to cancel customer orders.',
      });
    }
    req.session.error_msg = 'Admins are not permitted to cancel customer orders.';
    return res.redirect(`/admin/orders/${orderId}`);
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorMsg = errors.array()[0].msg;
    if (isAjax) {
      return res.status(400).json({ success: false, message: errorMsg });
    }
    req.session.error_msg = errorMsg;
    return res.redirect(`/admin/orders/${orderId}`);
  }

  try {
    const updatedOrder = await adminOrderService.updateOrderStatus(orderId, orderStatus);

    if (isAjax) {
      return res.json({
        success: true,
        message: 'Order status updated successfully.',
        orderStatus: updatedOrder.orderStatus,
      });
    }

    req.session.success_msg = 'Order status updated successfully.';
    res.redirect(`/admin/orders/${updatedOrder.orderId}`);
  } catch (err) {
    if (isAjax) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Failed to update order status.',
      });
    }
    req.session.error_msg = err.message || 'Failed to update order status.';
    res.redirect(`/admin/orders/${orderId}`);
  }
});

export const updateItemStatus = catchAsync(async (req, res, next) => {
  const { id: orderId, itemId } = req.params;
  const { orderStatus } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  if (orderStatus === ORDER_STATUS.CANCELLED) {
    if (isAjax) {
      return res.status(403).json({
        success: false,
        message: 'Admins are not permitted to cancel customer order items.',
      });
    }
    req.session.error_msg = 'Admins are not permitted to cancel customer order items.';
    return res.redirect(`/admin/orders/${orderId}`);
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorMsg = errors.array()[0].msg;
    if (isAjax) {
      return res.status(400).json({ success: false, message: errorMsg });
    }
    req.session.error_msg = errorMsg;
    return res.redirect(`/admin/orders/${orderId}`);
  }

  try {
    const updatedOrder = await adminOrderService.updateAdminItemStatus(
      orderId,
      itemId,
      orderStatus
    );

    if (isAjax) {
      return res.json({
        success: true,
        message: 'Status updated successfully.',
        orderStatus: updatedOrder.orderStatus,
      });
    }

    req.session.success_msg = 'Status updated successfully.';
    res.redirect(`/admin/orders/${updatedOrder.orderId}`);
  } catch (err) {
    if (isAjax) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Unable to update product status.',
      });
    }
    req.session.error_msg = err.message || 'Unable to update product status.';
    res.redirect(`/admin/orders/${orderId}`);
  }
});

export const updateReturnStatus = catchAsync(async (req, res, next) => {
  const orderId = req.params.id || req.body.orderId;
  const itemId = req.params.itemId || req.body.itemId;
  const { returnStatus } = req.body;

  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  try {
    const updatedOrder = await adminOrderService.updateAdminReturnStatus(
      orderId,
      itemId,
      returnStatus
    );
    const message = 'Return status updated successfully.';

    if (isAjax) {
      return res.json({ success: true, message });
    }

    req.session.success_msg = message;
    res.redirect(`/admin/orders/${updatedOrder.orderId}`);
  } catch (err) {
    if (isAjax) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Unable to update return status.',
      });
    }
    req.session.error_msg = err.message || 'Unable to update return status.';
    res.redirect(`/admin/orders/${orderId}`);
  }
});

export const handleCancellationRequest = catchAsync(async (req, res, next) => {
  const { id: orderId, itemId, action } = req.params;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorMsg = errors.array()[0].msg;
    if (isAjax) {
      return res.status(400).json({ success: false, message: errorMsg });
    }
    req.session.error_msg = errorMsg;
    return res.redirect(`/admin/orders/${orderId}`);
  }

  try {
    let updatedOrder;
    let message = '';
    if (action === 'approve') {
      updatedOrder = await adminOrderService.approveCancellation(orderId, itemId);
      message = 'Cancellation request approved successfully.';
    } else {
      updatedOrder = await adminOrderService.rejectCancellation(orderId, itemId);
      message = 'Cancellation request rejected.';
    }

    if (isAjax) {
      return res.json({ success: true, message });
    }

    req.session.success_msg = message;
    res.redirect(`/admin/orders/${updatedOrder.orderId}`);
  } catch (err) {
    if (isAjax) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Failed to process cancellation request.',
      });
    }
    req.session.error_msg = err.message || 'Failed to process cancellation request.';
    res.redirect(`/admin/orders/${orderId}`);
  }
});

export const handleReturnRequest = catchAsync(async (req, res, next) => {
  const { id: orderId, itemId, action } = req.params;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorMsg = errors.array()[0].msg;
    if (isAjax) {
      return res.status(400).json({ success: false, message: errorMsg });
    }
    req.session.error_msg = errorMsg;
    return res.redirect(`/admin/orders/${orderId}`);
  }

  try {
    let updatedOrder;
    let message = '';
    if (action === 'approve') {
      updatedOrder = await adminOrderService.approveReturn(orderId, itemId);
      message = 'Return request approved successfully.';
    } else {
      updatedOrder = await adminOrderService.rejectReturn(orderId, itemId);
      message = 'Return request rejected.';
    }

    if (isAjax) {
      return res.json({ success: true, message });
    }

    req.session.success_msg = message;
    res.redirect(`/admin/orders/${updatedOrder.orderId}`);
  } catch (err) {
    if (isAjax) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Failed to process return request.',
      });
    }
    req.session.error_msg = err.message || 'Failed to process return request.';
    res.redirect(`/admin/orders/${orderId}`);
  }
});

export const getCancellationRequests = catchAsync(async (req, res, next) => {
  const orders = await adminOrderService.getPendingRequests('cancellation');

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;
  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  res.render('admin/orders/requests', {
    title: 'Cancellation Requests - Livora Admin',
    requestType: 'cancellation',
    orders,
    success_msg,
    error_msg,
    layout: 'layouts/admin-layout',
    path: '/admin/orders/cancellation-requests',
  });
});

export const getReturnRequests = catchAsync(async (req, res, next) => {
  const orders = await adminOrderService.getPendingRequests('return');

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;
  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  res.render('admin/orders/requests', {
    title: 'Return Requests - Livora Admin',
    requestType: 'return',
    orders,
    success_msg,
    error_msg,
    layout: 'layouts/admin-layout',
    path: '/admin/orders/return-requests',
  });
});
