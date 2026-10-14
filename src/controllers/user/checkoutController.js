import * as addressService from '../../services/user/addressService.js';
import * as orderService from '../../services/user/orderService.js';
import * as couponService from '../../services/user/couponService.js';
import * as razorpayService from '../../services/user/razorpayService.js';
import Cart from '../../models/Cart.js';
import Coupon from '../../models/Coupon.js';
import catchAsync from '../../utils/catchAsync.js';

function getVariantPrice(product, item) {
  if (!product) return { price: 0, offerPrice: 0 };
  const itemColor = (item.color || '').trim().toLowerCase();
  const itemSize = (item.size || '').trim().toLowerCase();
  const itemFabric = (item.fabric || '').trim().toLowerCase();

  let match = null;
  if (product.variantRows && product.variantRows.length > 0) {
    match = product.variantRows.find(
      (v) =>
        (v.color || '').trim().toLowerCase() === itemColor &&
        (v.size || '').trim().toLowerCase() === itemSize &&
        (v.fabric || '').trim().toLowerCase() === itemFabric
    );
  }
  if (!match && product.variantStocks && product.variantStocks.length > 0) {
    match = product.variantStocks.find(
      (v) =>
        (v.color || '').trim().toLowerCase() === itemColor &&
        (v.size || '').trim().toLowerCase() === itemSize &&
        (v.fabric || '').trim().toLowerCase() === itemFabric
    );
  }

  if (match && typeof match.price === 'number' && match.price > 0) {
    return {
      price: match.price,
      offerPrice: typeof match.offerPrice === 'number' ? match.offerPrice : 0,
    };
  }
  return {
    price: typeof product.price === 'number' ? product.price : 0,
    offerPrice: typeof product.offerPrice === 'number' ? product.offerPrice : 0,
  };
}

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
    if (item.isSelected === false) return;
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
    if (product.variantRows && product.variantRows.length > 0) {
      const match = product.variantRows.find(
        (v) =>
          (v.color || '').trim() === (item.color || '').trim() &&
          (v.size || '').trim() === (item.size || '').trim() &&
          (v.fabric || '').trim() === (item.fabric || '').trim()
      );
      if (match) varStock = match.stock;
    } else if (product.variantStocks && product.variantStocks.length > 0) {
      const match = product.variantStocks.find(
        (v) =>
          (v.color || '').trim() === (item.color || '').trim() &&
          (v.size || '').trim() === (item.size || '').trim() &&
          (v.fabric || '').trim() === (item.fabric || '').trim()
      );
      if (match) varStock = match.stock;
    }

    if (varStock <= 0 || item.quantity > varStock) {
      hasOutOfStock = true;
    }

    validItemsCount += item.quantity;
    const variantPricing = getVariantPrice(product, item);
    const price = variantPricing.price;
    let offerPrice = price;

    if (variantPricing.offerPrice > 0 && variantPricing.offerPrice < price) {
      offerPrice = variantPricing.offerPrice;
    }

    const pOffer = product.productOffer || 0;
    const cOffer =
      product.category &&
      typeof product.category === 'object' &&
      !product.category.isDeleted &&
      product.category.isListed
        ? product.category.categoryOffer || 0
        : 0;
    const bestOffer = Math.max(pOffer, cOffer);
    if (bestOffer > 0) {
      const pctOfferPrice = Math.max(0, Math.round(price - (price * bestOffer) / 100));
      offerPrice = Math.min(offerPrice, pctOfferPrice);
    }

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
    canCheckout: !hasUnavailable && !hasOutOfStock && validItemsCount > 0 && selectedCount > 0,
  };
}

export const getCheckoutPage = catchAsync(async (req, res, next) => {
  const userId = req.user._id;
  const retryOrderId = req.query.retryOrderId || req.session.retryOrderId || null;

  if (retryOrderId) {
    let retryOrder;
    try {
      retryOrder = await orderService.getOrderById(retryOrderId.trim(), userId);
    } catch (e) {
      retryOrder = null;
    }

    if (retryOrder && retryOrder.paymentStatus !== 'Paid') {
      if (!orderService.isRetryEligible(retryOrder)) {
        req.session.error_msg =
          'The 5-minute window for Retrying Payment has expired. Please place a new order.';
        delete req.session.retryOrderId;
        return res.redirect('/checkout');
      }

      const addresses = await addressService.getAddresses(userId);
      const availableCoupons = await couponService.getAvailableCoupons(userId);

      const totals = {
        subtotal: retryOrder.subtotal,
        productDiscount: retryOrder.discount,
        couponDiscount: retryOrder.couponDiscount,
        effectiveSubtotal: Math.max(
          0,
          retryOrder.subtotal - retryOrder.discount - retryOrder.couponDiscount
        ),
        tax: retryOrder.tax,
        taxRate: retryOrder.taxRate || 18,
        shipping: retryOrder.shippingFee,
        grandTotal: retryOrder.totalAmount,
        canCheckout: true,
      };

      const checkoutCart = {
        items: retryOrder.items.map((i) => ({
          _id: i._id,
          product: {
            _id: i.product,
            name: i.productName,
            images: i.productImage ? [{ url: i.productImage }] : [],
            price: i.price,
            offerPrice: i.offerPrice,
          },
          quantity: i.quantity,
          color: i.color,
          size: i.size,
          fabric: i.fabric,
        })),
      };

      const oldInput = req.session.oldInput || {};
      delete req.session.oldInput;
      const errors = req.session.validationErrors || [];
      delete req.session.validationErrors;
      const success_msg = req.session.success_msg || null;
      delete req.session.success_msg;
      const error_msg = req.session.error_msg || null;
      delete req.session.error_msg;

      return res.render('user/checkout', {
        title: 'Retry Payment - Livora',
        cart: checkoutCart,
        totals,
        addresses,
        availableCoupons,
        user: req.user,
        couponCode: retryOrder.couponCode || '',
        couponDiscount: retryOrder.couponDiscount || 0,
        keyId: razorpayService.getKeyId(),
        retryOrderId: retryOrder.orderId,
        oldInput,
        errors,
        success_msg,
        error_msg,
      });
    }
  }

  const cart = await Cart.findOne({ user: userId }).populate({
    path: 'items.product',
    populate: { path: 'category' },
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

  let appliedCouponCode = cart.couponCode || '';
  let couponDiscount = 0;

  const baseTotals = calculateCartTotals(cart.items, 0);
  const baseEffectiveSubtotal = baseTotals.subtotal - baseTotals.productDiscount;

  if (appliedCouponCode) {
    const coupon = await Coupon.findOne({
      code: appliedCouponCode,
      isListed: true,
      isDeleted: false,
    });
    const now = new Date();
    const isExpired = coupon?.expiryDate && new Date(coupon.expiryDate) < now;
    const isNotStarted = coupon?.startDate && new Date(coupon.startDate) > now;
    const hasUsed = coupon?.usedBy?.some((id) => id.toString() === userId.toString());
    const limitReached =
      coupon &&
      coupon.usageLimit !== null &&
      coupon.usageLimit !== undefined &&
      coupon.usedCount >= coupon.usageLimit;
    const minPurchase = Number(coupon?.minPurchase) || 0;

    if (
      coupon &&
      !isExpired &&
      !isNotStarted &&
      !hasUsed &&
      !limitReached &&
      baseEffectiveSubtotal >= minPurchase
    ) {
      let disc = 0;
      if (coupon.discountType === 'percentage') {
        disc = Math.round((baseEffectiveSubtotal * coupon.discountValue) / 100);
      } else {
        disc = Math.round(Number(coupon.discountValue || coupon.discountAmount || 0));
      }
      if (coupon.maxDiscount && coupon.maxDiscount > 0) {
        disc = Math.min(disc, coupon.maxDiscount);
      }
      couponDiscount = Math.min(disc, baseEffectiveSubtotal);
      if (cart.couponDiscount !== couponDiscount) {
        cart.couponDiscount = couponDiscount;
        await cart.save();
      }
    } else {
      appliedCouponCode = '';
      couponDiscount = 0;
      cart.couponCode = '';
      cart.couponDiscount = 0;
      await cart.save();
      delete req.session.appliedCouponInSession;
    }
  }

  const totals = calculateCartTotals(cart.items, couponDiscount);

  if (!totals.canCheckout) {
    req.session.error_msg =
      'Some selected items in your cart are out of stock or unavailable. Please review your cart.';
    return res.redirect('/cart');
  }

  const addresses = await addressService.getAddresses(userId);
  const availableCoupons = await couponService.getAvailableCoupons(userId);

  const oldInput = req.session.oldInput || {};
  delete req.session.oldInput;

  const errors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;

  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  // Filter cart.items so only selected items are passed to the view
  const checkoutCart = cart.toObject();
  checkoutCart.items = selectedItems;

  res.render('user/checkout', {
    title: 'Checkout - Livora',
    cart: checkoutCart,
    totals,
    addresses,
    availableCoupons,
    user: req.user,
    couponCode: appliedCouponCode,
    couponDiscount: totals.couponDiscount,
    keyId: razorpayService.getKeyId(),
    oldInput,
    errors,
    success_msg,
    error_msg,
  });
});

export const postApplyCoupon = catchAsync(async (req, res) => {
  let { couponCode } = req.body;
  const userId = req.user._id;

  if (Array.isArray(couponCode)) {
    couponCode = couponCode[0];
  }

  const strCode =
    typeof couponCode === 'string' ? couponCode : couponCode ? String(couponCode) : '';

  try {
    if (!strCode || !strCode.trim()) {
      throw new Error('Coupon code is required.');
    }

    const cart = await Cart.findOne({ user: userId }).populate({
      path: 'items.product',
      populate: { path: 'category' },
    });
    if (!cart || !cart.items?.length) {
      throw new Error('Your cart is empty.');
    }

    const baseTotals = calculateCartTotals(cart.items, 0);
    const result = await couponService.validateAndApplyCoupon(
      userId,
      strCode.trim(),
      baseTotals.effectiveSubtotal
    );

    req.session.appliedCouponInSession = true;
    req.session.success_msg = result.message;
    return res.redirect('/checkout');
  } catch (err) {
    req.session.oldInput = {
      ...(req.session.oldInput || {}),
      couponCode: strCode ? strCode.trim() : '',
    };
    req.session.validationErrors = [
      ...(req.session.validationErrors || []).filter((e) => e.path !== 'couponCode'),
      { path: 'couponCode', msg: err.message || 'Invalid coupon code.' },
    ];
    return res.redirect('/checkout');
  }
});

export const postRemoveCoupon = catchAsync(async (req, res) => {
  delete req.session.appliedCouponInSession;
  const result = await couponService.removeCoupon(req.user._id);

  req.session.success_msg = result.message;
  res.redirect('/checkout');
});

export const postPlaceOrder = catchAsync(async (req, res, next) => {
  const { addressId, paymentMethod, retryOrderId } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  try {
    let result;
    if (retryOrderId && retryOrderId.trim()) {
      result = await orderService.processOrderRetry(
        req.user._id,
        retryOrderId.trim(),
        addressId,
        paymentMethod
      );
    } else {
      result = await orderService.createOrder(req.user._id, addressId, paymentMethod);
    }

    if (result.isRazorpay) {
      if (isAjax) {
        return res.json({
          success: true,
          isRazorpay: true,
          razorpayOrder: result.razorpayOrder,
          keyId: result.keyId,
          orderId: result.order.orderId,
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
        redirectUrl: `/checkout/payment-success/${result.order.orderId}`,
      });
    }

    req.session.success_msg = 'Order placed successfully!';
    res.redirect(`/checkout/payment-success/${result.order.orderId}`);
  } catch (err) {
    const errorMsg = err.message || 'Failed to place order. Please try again.';

    if (isAjax) {
      return res.status(err.statusCode || 400).json({
        success: false,
        message: errorMsg,
      });
    }

    req.session.error_msg = errorMsg;
    req.session.oldInput = req.body;
    res.redirect(retryOrderId ? `/checkout?retryOrderId=${retryOrderId}` : '/checkout');
  }
});

export const postVerifyPayment = catchAsync(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  try {
    const verification = await orderService.verifyOnlinePayment(req.user._id, {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    });

    if (isAjax) {
      return res.json({
        success: true,
        message: 'Payment verified successfully!',
        orderId: verification.order.orderId,
        redirectUrl: `/checkout/payment-success/${verification.order.orderId}`,
      });
    }

    res.redirect(`/checkout/payment-success/${verification.order.orderId}`);
  } catch (err) {
    if (isAjax) {
      return res.status(400).json({
        success: false,
        message: err.message || 'Payment verification failed.',
      });
    }
    req.session.error_msg = err.message || 'Payment verification failed.';
    res.redirect('/checkout');
  }
});

export const postRetryPayment = catchAsync(async (req, res) => {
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
        orderId: result.order.orderId,
      });
    }

    res.redirect(`/checkout/payment-failure/${orderId}`);
  } catch (err) {
    if (isAjax) {
      return res.status(400).json({
        success: false,
        message: err.message || 'Failed to retry payment.',
      });
    }
    req.session.error_msg = err.message || 'Failed to retry payment.';
    res.redirect(`/checkout/payment-failure/${orderId}`);
  }
});

export const getPaymentSuccessPage = catchAsync(async (req, res) => {
  const orderId = req.params.orderId;
  const order = await orderService.getOrderById(orderId, req.user._id);

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;

  res.render('user/checkout/payment-success', {
    title: 'Payment Successful - Livora',
    order,
    success_msg,
  });
});

export const getPaymentFailurePage = catchAsync(async (req, res) => {
  const orderId = req.params.orderId;
  const order = await orderService.getOrderById(orderId, req.user._id);

  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  const isRetryAvailable = orderService.isRetryEligible(order);

  res.render('user/checkout/payment-failure', {
    title: 'Payment Failed - Livora',
    order,
    keyId: razorpayService.getKeyId(),
    isRetryAvailable,
    error_msg,
  });
});

export const getOrderSuccess = catchAsync(async (req, res) => {
  return res.redirect(`/checkout/payment-success/${req.params.orderId}`);
});
