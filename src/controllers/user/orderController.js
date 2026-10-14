import { validationResult } from 'express-validator';
import * as orderService from '../../services/user/orderService.js';
import catchAsync from '../../utils/catchAsync.js';
import AppError from '../../utils/AppError.js';
import { CANCELLATION_REASONS, RETURN_REASONS } from '../../constants/orderStatus.js';
import Razorpay from 'razorpay';

export const getOrders = catchAsync(async (req, res, next) => {
  const searchQuery = req.query.search || req.query.q || '';
  const sort = req.query.sort || 'newest';
  const page = parseInt(req.query.page, 10) || 1;

  const { orders, currentPage, totalPages, totalCount } = await orderService.getUserOrders(
    req.user._id,
    searchQuery,
    sort,
    page,
    5
  );

  const formattedOrders = (orders || []).map((o) => {
    const obj = o.toObject ? o.toObject() : { ...o };
    obj.isRetryAvailable = orderService.isRetryEligible(o);
    return obj;
  });

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;
  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  res.render('user/orders/list', {
    title: 'My Orders - Livora',
    orders: formattedOrders,
    searchQuery,
    sort,
    currentPage,
    totalPages,
    totalCount,
    success_msg,
    error_msg,
  });
});

export const getOrderDetails = catchAsync(async (req, res, next) => {
  const orderId = req.params.id;
  const order = await orderService.getOrderById(orderId, req.user._id);

  const orderObj = order.toObject ? order.toObject() : { ...order };
  orderObj.isRetryAvailable = orderService.isRetryEligible(order);

  const itemBreakdowns = orderService.calculateOrderItemBreakdowns(orderObj);

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;
  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  const oldInput = req.session.oldInput || {};
  delete req.session.oldInput;

  const errors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  const activeModal = req.session.activeModal || null;
  delete req.session.activeModal;

  const activeItemId = req.session.activeItemId || null;
  delete req.session.activeItemId;

  res.render('user/orders/detail', {
    title: `Order #${orderObj.orderId} - Livora`,
    order: orderObj,
    itemBreakdowns,
    cancellationReasons: CANCELLATION_REASONS,
    returnReasons: RETURN_REASONS,
    oldInput,
    errors,
    activeModal,
    activeItemId,
    success_msg,
    error_msg,
  });
});

export const postCancelOrder = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  const orderId = req.params.id;
  const { reasonOption, customReason } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  if (!errors.isEmpty()) {
    if (isAjax) {
      return res.status(400).json({
        success: false,
        message: errors.array()[0].msg,
        errors: errors.array(),
      });
    }
    req.session.validationErrors = errors.array();
    req.session.oldInput = req.body;
    req.session.activeModal = 'cancel-order';
    return req.session.save((err) => {
      if (err) return next(err);
      res.redirect(`/orders/${orderId}`);
    });
  }

  try {
    const updatedOrder = await orderService.cancelOrder(
      orderId,
      req.user._id,
      reasonOption,
      customReason
    );

    if (isAjax) {
      return res.json({
        success: true,
        message: 'Cancellation request submitted for order.',
        orderStatus: updatedOrder.orderStatus,
      });
    }

    req.session.success_msg = 'Cancellation request submitted for order.';
    res.redirect(`/orders/${updatedOrder.orderId}`);
  } catch (err) {
    if (isAjax) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Failed to submit cancellation request.',
      });
    }
    req.session.error_msg = err.message || 'Failed to submit cancellation request.';
    res.redirect(`/orders/${orderId}`);
  }
});

export const postCancelItem = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  const { id: orderId, itemId } = req.params;
  const { reasonOption, customReason, quantity } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  if (!errors.isEmpty()) {
    if (isAjax) {
      return res.status(400).json({
        success: false,
        message: errors.array()[0].msg,
        errors: errors.array(),
      });
    }
    req.session.validationErrors = errors.array();
    req.session.oldInput = req.body;
    req.session.activeModal = 'cancel-item';
    req.session.activeItemId = itemId;
    return req.session.save((err) => {
      if (err) return next(err);
      res.redirect(`/orders/${orderId}`);
    });
  }

  try {
    const updatedOrder = await orderService.cancelOrderItem(
      orderId,
      itemId,
      req.user._id,
      reasonOption,
      customReason,
      quantity
    );

    if (isAjax) {
      return res.json({
        success: true,
        message: 'Cancellation request submitted for item.',
        orderStatus: updatedOrder.orderStatus,
      });
    }

    req.session.success_msg = 'Cancellation request submitted for item.';
    res.redirect(`/orders/${updatedOrder.orderId}`);
  } catch (err) {
    if (isAjax) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Failed to submit item cancellation request.',
      });
    }
    req.session.error_msg = err.message || 'Failed to submit item cancellation request.';
    res.redirect(`/orders/${orderId}`);
  }
});

export const postReturnOrder = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  const orderId = req.params.id;
  const { reasonOption, customReason } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  if (!errors.isEmpty()) {
    if (isAjax) {
      return res.status(400).json({
        success: false,
        message: errors.array()[0].msg,
        errors: errors.array(),
      });
    }
    req.session.validationErrors = errors.array();
    req.session.oldInput = req.body;
    req.session.activeModal = 'return-order';
    return req.session.save((err) => {
      if (err) return next(err);
      res.redirect(`/orders/${orderId}`);
    });
  }

  try {
    const updatedOrder = await orderService.returnOrder(
      orderId,
      req.user._id,
      reasonOption,
      customReason
    );

    if (isAjax) {
      return res.json({
        success: true,
        message: 'Return request submitted successfully.',
        orderStatus: updatedOrder.orderStatus,
      });
    }

    req.session.success_msg = 'Return request submitted successfully.';
    res.redirect(`/orders/${updatedOrder.orderId}`);
  } catch (err) {
    if (isAjax) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Failed to submit return request.',
      });
    }
    req.session.error_msg = err.message || 'Failed to submit return request.';
    res.redirect(`/orders/${orderId}`);
  }
});

export const postReturnItem = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  const { id: orderId, itemId } = req.params;
  const { reasonOption, customReason, quantity } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  if (!errors.isEmpty()) {
    if (isAjax) {
      return res.status(400).json({
        success: false,
        message: errors.array()[0].msg,
        errors: errors.array(),
      });
    }
    req.session.validationErrors = errors.array();
    req.session.oldInput = req.body;
    req.session.activeModal = 'return-item';
    req.session.activeItemId = itemId;
    return req.session.save((err) => {
      if (err) return next(err);
      res.redirect(`/orders/${orderId}`);
    });
  }

  try {
    const updatedOrder = await orderService.returnOrderItem(
      orderId,
      itemId,
      req.user._id,
      reasonOption,
      customReason,
      quantity
    );

    if (isAjax) {
      return res.json({
        success: true,
        message: 'Return request submitted for item successfully.',
        orderStatus: updatedOrder.orderStatus,
      });
    }

    req.session.success_msg = 'Return request submitted for item successfully.';
    res.redirect(`/orders/${updatedOrder.orderId}`);
  } catch (err) {
    if (isAjax) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Failed to submit return request for item.',
      });
    }
    req.session.error_msg = err.message || 'Failed to submit return request for item.';
    res.redirect(`/orders/${orderId}`);
  }
});

export const downloadInvoice = catchAsync(async (req, res, next) => {
  const orderId = req.params.id;
  const order = await orderService.getOrderById(orderId, req.user._id);

  const isFailedPayment =
    order.paymentStatus === 'Failed' ||
    (order.paymentStatus !== 'Paid' && order.paymentMethod === 'Online Payment');
  if (isFailedPayment) {
    throw new AppError('Invoice is not available for orders with failed payments.', 400);
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="Invoice-${order.orderId}.pdf"`);

  orderService.generateInvoicePdf(order, res);
});
