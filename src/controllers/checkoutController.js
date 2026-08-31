const addressService = require('../services/addressService');
const orderService = require('../services/orderService');
const Cart = require('../models/Cart');
const catchAsync = require('../utils/catchAsync');

/**
 * Calculate cart totals helper (reused pattern)
 */
function calculateCartTotals(items) {
  let subtotal = 0;
  let productDiscount = 0;
  let hasUnavailable = false;
  let hasOutOfStock = false;
  let validItemsCount = 0;

  items.forEach((item) => {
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

    // Stock check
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

  const effectiveSubtotal = subtotal - productDiscount;
  const shipping = effectiveSubtotal > 0 && effectiveSubtotal < 5000 ? 150 : 0;
  const grandTotal = Math.max(0, effectiveSubtotal + shipping);

  return {
    subtotal,
    productDiscount,
    effectiveSubtotal,
    shipping,
    grandTotal,
    hasUnavailable,
    hasOutOfStock,
    canCheckout: !hasUnavailable && !hasOutOfStock && validItemsCount > 0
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

  const totals = calculateCartTotals(cart.items);
  if (!totals.canCheckout) {
    req.session.error_msg = 'Some items in your cart are currently out of stock or unavailable. Please review your cart.';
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
    oldInput,
    errors,
    success_msg,
    error_msg
  });
});

exports.postPlaceOrder = catchAsync(async (req, res, next) => {
  const { addressId } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  try {
    const order = await orderService.createOrder(req.user._id, addressId);

    if (isAjax) {
      return res.json({
        success: true,
        message: 'Order placed successfully!',
        orderId: order.orderId,
        redirectUrl: `/checkout/success/${order.orderId}`
      });
    }

    req.session.success_msg = 'Order placed successfully!';
    res.redirect(`/checkout/success/${order.orderId}`);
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

exports.getOrderSuccess = catchAsync(async (req, res, next) => {
  const orderId = req.params.orderId;
  const order = await orderService.getOrderById(orderId, req.user._id);

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;

  res.render('user/order-success', {
    title: 'Order Placed Successfully - Livora',
    order,
    success_msg
  });
});
