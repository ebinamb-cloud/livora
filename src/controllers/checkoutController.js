const addressService = require('../services/addressService');
const orderService = require('../services/orderService');
const couponService = require('../services/couponService');
const razorpayService = require('../services/razorpayService');
const Cart = require('../models/Cart');
const catchAsync = require('../utils/catchAsync');

/**
 * Calculate cart totals helper (factors in coupon discount & tax)
 */
function calculateCartTotals(items, rawCouponDiscount = 0) {
  let subtotal = 0;
  let productDiscount = 0;
  let hasUnavailable = false;
  let hasOutOfStock = false;
  let validItemsCount = 0;
  let selectedCount = 0;

  items.forEach((item) => {
    if (item.isSelected === false) return; // Skip unselected items for checkout totals

    selectedCount++;
    const product = item.product;
    if (
      !product ||
      product.isDeleted ||
      !product.isListed ||
      !product.category ||
      product.category.isDeleted ||
      !product.category.isListed
    ) {
      hasUnavailable = true;
      return;
    }

    let varStock = typeof product.stock === 'number' ? product.stock : 0;
    if (product.variantStocks && product.variantStocks.length > 0) {
      const match = product.variantStocks.find(
        (v) =>
          (v.color || '').trim() === (item.color || '').trim() &&
          (v.size || '').trim() === (item.size || '').trim() &&
          (v.fabric || '').trim() === (item.fabric || '').trim()
      );
      varStock = match ? match.stock : 0;
    }

    if (varStock <= 0 || item.quantity > varStock) {
      hasOutOfStock = true;
    }

    validItemsCount += item.quantity;
    const price = product.price || 0;
    const offerPrice = product.offerPrice && product.offerPrice > 0 ? product.offerPrice : price;

    subtotal += price * item.quantity;
    if (price > offerPrice) {
      productDiscount += (price - offerPrice) * item.quantity;
    }
  });

  const baseEffectiveSubtotal = subtotal - productDiscount;
  const couponDiscount = Math.min(rawCouponDiscount || 0, baseEffectiveSubtotal);
  const effectiveSubtotal = Math.max(0, baseEffectiveSubtotal - couponDiscount);
  const taxRate = 18;
  const tax = Math.round(effectiveSubtotal * (taxRate / 100));
  const shipping = effectiveSubtotal > 0 && effectiveSubtotal < 5000 ? 150 : 0;
  const grandTotal = Math.max(0, effectiveSubtotal + tax + shipping);

  return {
    subtotal,
    productDiscount,
    couponDiscount,
    effectiveSubtotal,
    tax,
    taxRate,
    shipping,
    grandTotal,
    hasUnavailable,
    hasOutOfStock,
    selectedCount,
    canCheckout: !hasUnavailable && !hasOutOfStock && validItemsCount > 0 && selectedCount > 0
  };
}

exports.getCheckoutPage = catchAsync(async (req, res, next) => {
  const userId = req.user._id;

  const cart = await Cart.findOne({ user: userId }).populate({
    path: 'items.product',
    populate: { path: 'category' }
  });

  if (!cart || !cart.items || cart.items.length === 0) {
    req.session.error_msg = 'Your cart is empty. Please add items before checking out.';
    return res.redirect('/cart');
  }

  const selectedItems = cart.items.filter((i) => i.isSelected !== false);
  if (!selectedItems || selectedItems.length === 0) {
    req.session.error_msg = 'Please select at least one item to proceed to checkout.';
    return res.redirect('/cart');
  }

  const totals = calculateCartTotals(cart.items, cart.couponDiscount || 0);
  if (!totals.canCheckout) {
    req.session.error_msg = 'Some selected items in your cart are out of stock or unavailable. Please review your cart.';
    return res.redirect('/cart');
  }

  const addresses = await addressService.getAddresses(userId);

  const oldInput = req.session.oldInput || {};
  delete req.session.oldInput;

  const errors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;

  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  res.render('user/checkout', {
    title: 'Checkout - Livora',
    cart,
    totals,
    addresses,
    user: req.user,
    couponCode: cart.couponCode || '',
    couponDiscount: totals.couponDiscount,
    keyId: razorpayService.getKeyId(),
    oldInput,
    errors,
    success_msg,
    error_msg
  });
});

exports.postApplyCoupon = catchAsync(async (req, res) => {
  const { couponCode } = req.body;
  const userId = req.user._id;

  try {
    if (!couponCode || !couponCode.trim()) {
      throw new Error('Coupon code is required.');
    }

    const cart = await Cart.findOne({ user: userId }).populate({
      path: 'items.product',
      populate: { path: 'category' }
    });
    if (!cart || !cart.items?.length) {
      throw new Error('Your cart is empty.');
    }

    const baseTotals = calculateCartTotals(cart.items, 0);
    const result = await couponService.validateAndApplyCoupon(
      userId,
      couponCode.trim(),
      baseTotals.effectiveSubtotal
    );

    req.session.success_msg = result.message;
    return res.redirect('/checkout');
  } catch (err) {
    req.session.oldInput = { ...(req.session.oldInput || {}), couponCode: couponCode ? couponCode.trim() : '' };
    req.session.validationErrors = [
      ...(req.session.validationErrors || []).filter((e) => e.path !== 'couponCode'),
      { path: 'couponCode', msg: err.message || 'Invalid coupon code.' }
    ];
    return res.redirect('/checkout');
  }
});

exports.postRemoveCoupon = catchAsync(async (req, res) => {
  const result = await couponService.removeCoupon(req.user._id);

  req.session.success_msg = result.message;
  res.redirect('/checkout');
});

exports.postPlaceOrder = catchAsync(async (req, res, next) => {
  const { addressId, paymentMethod } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  try {
    const result = await orderService.createOrder(req.user._id, addressId, paymentMethod);

    if (result.isRazorpay) {
      if (isAjax) {
        return res.json({
          success: true,
          isRazorpay: true,
          razorpayOrder: result.razorpayOrder,
          keyId: result.keyId,
          orderId: result.order.orderId
        });
      }
      // Non-AJAX fallback (unlikely in modern client, but safe)
      return res.redirect(`/checkout/payment-failure/${result.order.orderId}`);
    }

    if (isAjax) {
      return res.json({
        success: true,
        message: 'Order placed successfully!',
        orderId: result.order.orderId,
        redirectUrl: `/checkout/payment-success/${result.order.orderId}`
      });
    }

    req.session.success_msg = 'Order placed successfully!';
    res.redirect(`/checkout/payment-success/${result.order.orderId}`);
  } catch (err) {
    const errorMsg = err.message || 'Failed to place order. Please try again.';

    if (isAjax) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: errorMsg
      });
    }

    req.session.error_msg = errorMsg;
    req.session.oldInput = req.body;
    res.redirect('/checkout');
  }
});

exports.postVerifyPayment = catchAsync(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  try {
    const verification = await orderService.verifyOnlinePayment(req.user._id, {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    });

    if (isAjax) {
      return res.json({
        success: true,
        message: 'Payment verified successfully!',
        orderId: verification.order.orderId,
        redirectUrl: `/checkout/payment-success/${verification.order.orderId}`
      });
    }

    res.redirect(`/checkout/payment-success/${verification.order.orderId}`);
  } catch (err) {
    if (isAjax) {
      return res.status(400).json({
        success: false,
        message: err.message || 'Payment verification failed.'
      });
    }
    req.session.error_msg = err.message || 'Payment verification failed.';
    res.redirect('/checkout');
  }
});

exports.postRetryPayment = catchAsync(async (req, res) => {
  const orderId = req.params.orderId;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  try {
    const result = await orderService.retryRazorpayPayment(req.user._id, orderId);

    if (isAjax) {
      return res.json({
        success: true,
        razorpayOrder: result.razorpayOrder,
        keyId: result.keyId,
        orderId: result.order.orderId
      });
    }

    res.redirect(`/checkout/payment-failure/${orderId}`);
  } catch (err) {
    if (isAjax) {
      return res.status(400).json({
        success: false,
        message: err.message || 'Failed to retry payment.'
      });
    }
    req.session.error_msg = err.message || 'Failed to retry payment.';
    res.redirect(`/checkout/payment-failure/${orderId}`);
  }
});

exports.getPaymentSuccessPage = catchAsync(async (req, res) => {
  const orderId = req.params.orderId;
  const order = await orderService.getOrderById(orderId, req.user._id);

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;

  res.render('user/checkout/payment-success', {
    title: 'Payment Successful - Livora',
    order,
    success_msg
  });
});

exports.getPaymentFailurePage = catchAsync(async (req, res) => {
  const orderId = req.params.orderId;
  const order = await orderService.getOrderById(orderId, req.user._id);

  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  res.render('user/checkout/payment-failure', {
    title: 'Payment Failed - Livora',
    order,
    keyId: razorpayService.getKeyId(),
    error_msg
  });
});

exports.getOrderSuccess = catchAsync(async (req, res) => {
  return res.redirect(`/checkout/payment-success/${req.params.orderId}`);
});
