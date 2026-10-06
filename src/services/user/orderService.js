import Order from '../../models/Order.js';
import Cart from '../../models/Cart.js';
import Address from '../../models/Address.js';
import Product from '../../models/Product.js';
import AppError from '../../utils/AppError.js';
import { ORDER_STATUS, RETURN_STATUS, REQUEST_STATUS } from '../../constants/orderStatus.js';
import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import * as variantService from './variantService.js';
import * as walletService from './walletService.js';
import * as razorpayService from './razorpayService.js';
import Coupon from '../../models/Coupon.js';
import * as couponService from './couponService.js';
import PendingOrder from '../../models/PendingOrder.js';

/**
 * Dynamic overall order status calculator from item statuses
 */
export function calculateOrderStatus(items) {
  if (!items || items.length === 0) return ORDER_STATUS.PENDING;

  const nonCancelled = items.filter((i) => i.status !== ORDER_STATUS.CANCELLED);
  if (nonCancelled.length === 0) return ORDER_STATUS.CANCELLED;

  if (
    nonCancelled.every(
      (i) =>
        i.returnStatus === RETURN_STATUS.REFUND_PROCESSED ||
        i.status === RETURN_STATUS.REFUND_PROCESSED
    )
  ) {
    return RETURN_STATUS.REFUND_PROCESSED;
  }
  if (nonCancelled.some((i) => i.returnStatus === 'Picked Up')) return 'Picked Up';
  if (nonCancelled.some((i) => i.returnStatus === 'Pickup Initiated')) return 'Pickup Initiated';
  if (
    nonCancelled.some(
      (i) => i.returnStatus === 'Return Approved' || i.returnRequest?.status === 'Approved'
    )
  ) {
    return 'Return Approved';
  }
  if (
    nonCancelled.every(
      (i) => i.status === ORDER_STATUS.DELIVERED || i.returnStatus === 'Refund Processed'
    )
  ) {
    return ORDER_STATUS.DELIVERED;
  }
  if (nonCancelled.some((i) => i.status === ORDER_STATUS.OUT_FOR_DELIVERY))
    return ORDER_STATUS.OUT_FOR_DELIVERY;
  if (nonCancelled.some((i) => i.status === ORDER_STATUS.SHIPPED)) return ORDER_STATUS.SHIPPED;

  return ORDER_STATUS.PENDING;
}

/**
 * Generate unique Order ID (Format: LIV-YYYYMMDD-XXXXXX)
 */
async function generateUniqueOrderId() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  let orderId = '';
  do {
    orderId = `LIV-${dateStr}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
  } while (await Order.exists({ orderId }));
  return orderId;
}

/**
 * Modify product variant stock (+ for restore, - for deduct)
 */
async function modifyVariantStock(productId, itemColor, itemSize, itemFabric, qtyChange) {
  if (!productId) return;
  const product = await Product.findById(productId);
  if (!product) {
    if (qtyChange < 0) throw new AppError('Product not found for stock update.', 400);
    return;
  }

  const c = (itemColor || '').trim(),
    s = (itemSize || '').trim(),
    f = (itemFabric || '').trim();
  let updated = false;

  if (product.variantRows?.length > 0) {
    const match = product.variantRows.find(
      (v) =>
        (v.color || '').trim() === c && (v.size || '').trim() === s && (v.fabric || '').trim() === f
    );
    if (match) {
      if (qtyChange < 0 && match.stock < Math.abs(qtyChange))
        throw new AppError(`Insufficient stock for product "${product.name}".`, 400);
      match.stock += qtyChange;
      updated = true;
    }
  } else if (product.colorVariants?.length > 0) {
    for (const group of product.colorVariants) {
      if ((group.color || '').trim() === c && (group.fabric || '').trim() === f) {
        const sz = group.sizes.find((se) => (se.size || '').trim() === s);
        if (sz) {
          if (qtyChange < 0 && sz.stock < Math.abs(qtyChange))
            throw new AppError(`Insufficient stock for product "${product.name}".`, 400);
          sz.stock += qtyChange;
          updated = true;
          break;
        }
      }
    }
  }

  await product.save();
}

export async function deductProductVariantStock(productId, color, size, fabric, quantity) {
  return modifyVariantStock(productId, color, size, fabric, -quantity);
}

export async function restoreProductVariantStock(productId, color, size, fabric, quantity) {
  return modifyVariantStock(productId, color, size, fabric, quantity);
}

/**
 * Get available variant stock helper
 */
function getVariantStock(product, item) {
  if (!product) return 0;
  const c = (item.color || '').trim(),
    s = (item.size || '').trim(),
    f = (item.fabric || '').trim();
  if (product.variantRows?.length > 0) {
    const match = product.variantRows.find(
      (v) =>
        (v.color || '').trim() === c && (v.size || '').trim() === s && (v.fabric || '').trim() === f
    );
    if (match) return match.stock;
  }
  if (product.variantStocks?.length > 0) {
    const match = product.variantStocks.find(
      (v) =>
        (v.color || '').trim() === c && (v.size || '').trim() === s && (v.fabric || '').trim() === f
    );
    if (match) return match.stock;
  }
  return typeof product.stock === 'number' ? product.stock : 0;
}

/**
 * Create Order (supports COD, Wallet & Online Payment)
 */
export const createOrder = async (userId, addressId, paymentMethod = 'Cash on Delivery') => {
  const address = await Address.findOne({ _id: addressId, userId });
  if (!address)
    throw new AppError('Selected delivery address was not found or does not belong to you.', 400);

  const cart = await Cart.findOne({ user: userId }).populate({
    path: 'items.product',
    populate: { path: 'category' },
  });
  if (!cart?.items?.length)
    throw new AppError('Your cart is empty. Please add items before checkout.', 400);

  const selectedCartItems = cart.items.filter((i) => i.isSelected !== false);
  if (!selectedCartItems || selectedCartItems.length === 0) {
    throw new AppError('Please select at least one item to proceed to checkout.', 400);
  }

  let subtotal = 0,
    productDiscount = 0;

  const orderItems = selectedCartItems.map((item) => {
    const p = item.product;
    if (
      !p ||
      p.isDeleted ||
      !p.isListed ||
      !p.category ||
      p.category.isDeleted ||
      !p.category.isListed
    ) {
      throw new AppError(`Product "${p ? p.name : 'Unknown'}" is currently unavailable.`, 400);
    }

    const avail = getVariantStock(p, item);
    if (avail <= 0) throw new AppError(`Product "${p.name}" is out of stock.`, 400);
    if (item.quantity > avail)
      throw new AppError(`Only ${avail} item(s) available for "${p.name}".`, 400);

    const variantPricing = variantService.getVariantPricing(p, item.color, item.size, item.fabric);
    const itemBasePrice = variantPricing.price || p.price || 0;
    const originalPrice = itemBasePrice;
    let vOfferPrice =
      variantPricing.offerPrice > 0 && variantPricing.offerPrice < itemBasePrice
        ? variantPricing.offerPrice
        : itemBasePrice;

    const pOfferPercent = p.productOffer || 0;
    const cOfferPercent =
      p.category && typeof p.category === 'object' && !p.category.isDeleted && p.category.isListed
        ? p.category.categoryOffer || 0
        : 0;
    const bestOfferPercent = Math.max(pOfferPercent, cOfferPercent);

    let productOfferDiscount = 0;
    let categoryOfferDiscount = 0;
    if (pOfferPercent > 0) productOfferDiscount = Math.round((itemBasePrice * pOfferPercent) / 100);
    if (cOfferPercent > 0)
      categoryOfferDiscount = Math.round((itemBasePrice * cOfferPercent) / 100);

    let offerPrice = vOfferPrice;
    if (bestOfferPercent > 0) {
      const pctOfferPrice = Math.max(
        0,
        Math.round(itemBasePrice - (itemBasePrice * bestOfferPercent) / 100)
      );
      offerPrice = Math.min(vOfferPrice, pctOfferPrice);
    }
    const appliedOfferDiscount = Math.max(0, itemBasePrice - offerPrice);
    const itemTotal = offerPrice * item.quantity;

    subtotal += itemBasePrice * item.quantity;
    if (itemBasePrice > offerPrice) productDiscount += (itemBasePrice - offerPrice) * item.quantity;

    return {
      product: p._id,
      productName: p.name,
      productImage: p.images?.[0]?.url || '',
      color: item.color || '',
      size: item.size || '',
      fabric: item.fabric || '',
      quantity: item.quantity,
      price: itemBasePrice,
      originalPrice,
      variantPrice: itemBasePrice,
      productOfferDiscount,
      categoryOfferDiscount,
      appliedOfferDiscount,
      offerPrice,
      itemTotal,
      status: ORDER_STATUS.PENDING,
      cancelRequest: { requested: false, reason: '', status: REQUEST_STATUS.NONE },
      returnRequest: { requested: false, reason: '', status: REQUEST_STATUS.NONE },
    };
  });

  const baseEffectiveSubtotal = subtotal - productDiscount;

  // Server-side recalculation of coupon discount
  let couponCode = cart.couponCode || '';
  let couponDiscount = 0;

  if (couponCode) {
    const coupon = await Coupon.findOne({ code: couponCode, isListed: true, isDeleted: false });
    const hasUsed = coupon?.usedBy?.some((id) => id.toString() === userId.toString());
    const limitReached =
      coupon &&
      coupon.usageLimit !== null &&
      coupon.usageLimit !== undefined &&
      coupon.usedCount >= coupon.usageLimit;
    if (coupon && baseEffectiveSubtotal >= coupon.minPurchase && !hasUsed && !limitReached) {
      let disc = 0;
      if (coupon.discountType === 'percentage') {
        disc = (baseEffectiveSubtotal * coupon.discountValue) / 100;
      } else {
        disc = coupon.discountValue || coupon.discountAmount || 0;
      }
      if (coupon.maxDiscount && coupon.maxDiscount > 0) {
        disc = Math.min(disc, coupon.maxDiscount);
      }
      couponDiscount = Math.min(disc, baseEffectiveSubtotal);
    } else {
      couponCode = '';
      couponDiscount = 0;
    }
  }

  const effectiveSubtotal = Math.max(0, baseEffectiveSubtotal - couponDiscount);
  const taxRate = 18;
  const tax = Math.round(effectiveSubtotal * (taxRate / 100));
  const shippingFee = effectiveSubtotal > 0 && effectiveSubtotal < 5000 ? 150 : 0;
  const totalAmount = Math.max(0, effectiveSubtotal + tax + shippingFee);

  let selectedPaymentMethod = 'Cash on Delivery';
  if (paymentMethod === 'Wallet') selectedPaymentMethod = 'Wallet';
  else if (paymentMethod === 'Online Payment') selectedPaymentMethod = 'Online Payment';

  let initialPaymentStatus = 'Pending';
  if (selectedPaymentMethod === 'Online Payment') {
    initialPaymentStatus = 'Failed';
  }
  const orderId = await generateUniqueOrderId();

  // Handle Wallet Payment
  if (selectedPaymentMethod === 'Wallet') {
    await walletService.debitWallet(
      userId,
      totalAmount,
      `Payment for Order #${orderId}`,
      'Order Placement Payment',
      orderId
    );
    initialPaymentStatus = 'Paid';
  }

  const estimatedDeliveryDate = new Date();
  estimatedDeliveryDate.setDate(estimatedDeliveryDate.getDate() + 7);

  const orderData = {
    orderId,
    user: userId,
    items: orderItems,
    shippingAddress: {
      fullName: address.fullName,
      phone: address.phone,
      alternatePhone: address.alternatePhone || '',
      house: address.house,
      street: address.street,
      landmark: address.landmark || '',
      city: address.city,
      district: address.district,
      state: address.state,
      country: address.country || 'India',
      pincode: address.pincode,
      addressType: address.addressType || 'Home',
    },
    subtotal,
    discount: productDiscount,
    couponCode,
    couponDiscount,
    tax,
    taxRate,
    shippingFee,
    totalAmount,
    paymentMethod: selectedPaymentMethod,
    paymentStatus: initialPaymentStatus,
    orderStatus: ORDER_STATUS.PENDING,
    paymentFailedAt: initialPaymentStatus === 'Failed' ? new Date() : null,
    estimatedDeliveryDate,
  };

  // If Online Payment, create PendingOrder without creating final Order doc or deducting stock
  if (selectedPaymentMethod === 'Online Payment') {
    const razorpayOrder = await razorpayService.createRazorpayOrder(totalAmount, orderId);
    orderData.razorpayOrderId = razorpayOrder.id;

    const pendingOrder = await PendingOrder.create(orderData);

    cart.couponCode = '';
    cart.couponDiscount = 0;
    await cart.save();

    return {
      order: pendingOrder,
      isRazorpay: true,
      razorpayOrder,
      keyId: razorpayService.getKeyId(),
    };
  }

  // Deduct stock and clear cart ONLY for completed immediate placement (COD & Wallet)
  for (const item of selectedCartItems) {
    await deductProductVariantStock(
      item.product._id,
      item.color,
      item.size,
      item.fabric,
      item.quantity
    );
  }

  const order = await Order.create(orderData);

  // Remove only selected items from user cart
  cart.items = cart.items.filter((item) => item.isSelected === false);
  cart.couponCode = '';
  cart.couponDiscount = 0;
  await cart.save();

  if (couponCode) {
    await couponService.consumeCoupon(couponCode, userId);
  }

  return { order, isRazorpay: false };
};

/**
 * Server-side verification of Razorpay payment
 */
export const verifyOnlinePayment = async (
  userId,
  { razorpay_order_id, razorpay_payment_id, razorpay_signature }
) => {
  const isVerified = razorpayService.verifyPaymentSignature({
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  });

  let pendingOrder = await PendingOrder.findOne({
    $or: [{ razorpayOrderId: razorpay_order_id }, { orderId: razorpay_order_id }],
    user: userId,
  });

  if (!pendingOrder) {
    const existingOrder = await Order.findOne({
      $or: [{ razorpayOrderId: razorpay_order_id }, { orderId: razorpay_order_id }],
      user: userId,
    });
    if (existingOrder) {
      return { success: true, order: existingOrder };
    }
    throw new AppError('Order not found for payment verification.', 404);
  }

  if (isVerified) {
    // Check stock for all items right before creating official Order
    for (const item of pendingOrder.items) {
      const p = await Product.findById(item.product);
      if (!p) throw new AppError(`Product "${item.productName}" not found.`, 400);
      const avail = getVariantStock(p, item);
      if (avail < item.quantity) {
        throw new AppError(
          `Insufficient stock for product "${item.productName}". Only ${avail} available.`,
          400
        );
      }
    }

    // Deduct stock now that payment is confirmed
    for (const item of pendingOrder.items) {
      await deductProductVariantStock(
        item.product,
        item.color,
        item.size,
        item.fabric,
        item.quantity
      );
    }

    const orderData = pendingOrder.toObject();
    delete orderData._id;
    delete orderData.createdAt;
    delete orderData.updatedAt;
    orderData.paymentStatus = 'Paid';
    orderData.razorpayPaymentId = razorpay_payment_id;
    orderData.razorpaySignature = razorpay_signature;
    orderData.paymentFailedAt = null;

    const order = await Order.create(orderData);

    const cart = await Cart.findOne({ user: userId });
    if (cart && cart.items) {
      cart.items = cart.items.filter((i) => i.isSelected === false);
      cart.couponCode = '';
      cart.couponDiscount = 0;
      await cart.save();
    }

    if (order.couponCode) {
      await couponService.consumeCoupon(order.couponCode, userId);
    }

    await PendingOrder.deleteOne({ _id: pendingOrder._id });

    return { success: true, order };
  } else {
    pendingOrder.paymentStatus = 'Failed';
    if (!pendingOrder.paymentFailedAt) {
      pendingOrder.paymentFailedAt = new Date();
    }
    await pendingOrder.save();
    throw new AppError('Payment signature verification failed. Please try again.', 400);
  }
};

/**
 * Server-side helper to check if a failed-payment order is eligible for Retry Payment (5 min limit)
 */
export const isRetryEligible = (order) => {
  if (!order) return false;
  if (order.paymentStatus === 'Paid') return false;
  if (order.orderStatus === 'Cancelled') return false;

  const isFailedState =
    (order.paymentStatus === 'Failed' ||
      (order.paymentStatus !== 'Paid' && order.paymentMethod === 'Online Payment')) &&
    order.orderStatus !== 'Cancelled';
  if (!isFailedState) return false;

  const failureTime = order.paymentFailedAt || order.createdAt;
  if (!failureTime) return false;

  const elapsedTime = Date.now() - new Date(failureTime).getTime();
  const FIVE_MINUTES_MS = 5 * 60 * 1000;
  return elapsedTime <= FIVE_MINUTES_MS;
};

/**
 * Process order retry with selected payment method and address for existing order
 */
export const processOrderRetry = async (
  userId,
  orderIdentifier,
  addressId,
  paymentMethod = 'Cash on Delivery'
) => {
  const order = await getOrderById(orderIdentifier, userId);
  if (!order) throw new AppError('Order not found.', 404);
  if (order.paymentStatus === 'Paid')
    throw new AppError('This order has already been paid for.', 400);

  if (!isRetryEligible(order)) {
    throw new AppError(
      'The 5-minute window for Retrying Payment has expired. Please place a new order.',
      400
    );
  }

  const address = await Address.findOne({ _id: addressId, userId });
  if (!address)
    throw new AppError('Selected delivery address was not found or does not belong to you.', 400);

  const updatedAddress = {
    fullName: address.fullName,
    phone: address.phone,
    alternatePhone: address.alternatePhone || '',
    house: address.house,
    street: address.street,
    landmark: address.landmark || '',
    city: address.city,
    district: address.district,
    state: address.state,
    country: address.country || 'India',
    pincode: address.pincode,
    addressType: address.addressType || 'Home',
  };

  let selectedPaymentMethod = 'Cash on Delivery';
  if (paymentMethod === 'Wallet') selectedPaymentMethod = 'Wallet';
  else if (paymentMethod === 'Online Payment') selectedPaymentMethod = 'Online Payment';

  if (selectedPaymentMethod === 'Wallet') {
    await walletService.debitWallet(
      userId,
      order.totalAmount,
      `Payment for Order #${order.orderId}`,
      'Order Placement Payment',
      order.orderId
    );

    for (const item of order.items) {
      await deductProductVariantStock(
        item.product,
        item.color,
        item.size,
        item.fabric,
        item.quantity
      );
    }

    const orderData = order.toObject ? order.toObject() : { ...order };
    delete orderData._id;
    delete orderData.createdAt;
    delete orderData.updatedAt;
    orderData.shippingAddress = updatedAddress;
    orderData.paymentMethod = 'Wallet';
    orderData.paymentStatus = 'Paid';
    orderData.paymentFailedAt = null;

    const finalOrder = await Order.create(orderData);

    const cart = await Cart.findOne({ user: userId });
    if (cart && cart.items) {
      cart.items = cart.items.filter((i) => i.isSelected === false);
      cart.couponCode = '';
      cart.couponDiscount = 0;
      await cart.save();
    }
    if (finalOrder.couponCode) {
      await couponService.consumeCoupon(finalOrder.couponCode, userId);
    }

    await PendingOrder.deleteOne({ orderId: order.orderId });
    return { order: finalOrder, isRazorpay: false };
  }

  if (selectedPaymentMethod === 'Cash on Delivery') {
    for (const item of order.items) {
      await deductProductVariantStock(
        item.product,
        item.color,
        item.size,
        item.fabric,
        item.quantity
      );
    }

    const orderData = order.toObject ? order.toObject() : { ...order };
    delete orderData._id;
    delete orderData.createdAt;
    delete orderData.updatedAt;
    orderData.shippingAddress = updatedAddress;
    orderData.paymentMethod = 'Cash on Delivery';
    orderData.paymentStatus = 'Pending';
    orderData.paymentFailedAt = null;

    const finalOrder = await Order.create(orderData);

    const cart = await Cart.findOne({ user: userId });
    if (cart && cart.items) {
      cart.items = cart.items.filter((i) => i.isSelected === false);
      cart.couponCode = '';
      cart.couponDiscount = 0;
      await cart.save();
    }
    if (finalOrder.couponCode) {
      await couponService.consumeCoupon(finalOrder.couponCode, userId);
    }

    await PendingOrder.deleteOne({ orderId: order.orderId });
    return { order: finalOrder, isRazorpay: false };
  }

  if (selectedPaymentMethod === 'Online Payment') {
    const razorpayOrder = await razorpayService.createRazorpayOrder(
      order.totalAmount,
      order.orderId
    );
    order.razorpayOrderId = razorpayOrder.id;
    order.paymentMethod = 'Online Payment';
    order.shippingAddress = updatedAddress;
    await order.save();
    return {
      order,
      isRazorpay: true,
      razorpayOrder,
      keyId: razorpayService.getKeyId(),
    };
  }

  return { order, isRazorpay: false };
};

/**
 * Retry Razorpay Payment for existing pending/failed order
 */
export const retryRazorpayPayment = async (userId, orderIdentifier) => {
  const order = await getOrderById(orderIdentifier, userId);
  if (!order) throw new AppError('Order not found.', 404);

  if (order.paymentStatus === 'Paid') {
    throw new AppError('This order has already been paid for.', 400);
  }

  if (!isRetryEligible(order)) {
    throw new AppError(
      'The 5-minute window for Retrying Payment has expired. Please place a new order.',
      400
    );
  }

  const razorpayOrder = await razorpayService.createRazorpayOrder(order.totalAmount, order.orderId);
  order.razorpayOrderId = razorpayOrder.id;
  order.paymentMethod = 'Online Payment';
  await order.save();

  return {
    order,
    razorpayOrder,
    keyId: razorpayService.getKeyId(),
  };
};

/**
 * Get user orders
 */
export const getUserOrders = async (
  userId,
  searchQuery = '',
  sort = 'newest',
  page = 1,
  limit = 5
) => {
  const query = { user: userId };
  if (searchQuery?.trim()) query.orderId = { $regex: searchQuery.trim(), $options: 'i' };

  const SORT_MAP = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    amount_asc: { totalAmount: 1 },
    amount_desc: { totalAmount: -1 },
  };

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 5);

  const pendingQuery = { user: userId };
  if (searchQuery?.trim()) pendingQuery.orderId = { $regex: searchQuery.trim(), $options: 'i' };

  let [orders, pendingOrders] = await Promise.all([
    Order.find(query).sort(SORT_MAP[sort] || SORT_MAP.newest),
    PendingOrder.find(pendingQuery).sort(SORT_MAP[sort] || SORT_MAP.newest),
  ]);

  // Combine and deduplicate orders by orderId (preferring final Order doc over PendingOrder)
  const orderMap = new Map();
  for (const p of pendingOrders) {
    orderMap.set(p.orderId, p);
  }
  for (const o of orders) {
    orderMap.set(o.orderId, o);
  }
  const allOrders = Array.from(orderMap.values());

  allOrders.sort((a, b) => {
    if (sort === 'oldest') return new Date(a.createdAt) - new Date(b.createdAt);
    if (sort === 'amount_asc') return a.totalAmount - b.totalAmount;
    if (sort === 'amount_desc') return b.totalAmount - a.totalAmount;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  const totalCount = allOrders.length;
  const totalPages = Math.ceil(totalCount / limitNum) || 1;
  const skip = (pageNum - 1) * limitNum;
  const paginatedOrders = allOrders.slice(skip, skip + limitNum);

  return {
    orders: paginatedOrders,
    currentPage: pageNum,
    totalPages,
    totalCount,
    limit: limitNum,
  };
};

/**
 * Get single order with user ownership check
 */
export const getOrderById = async (identifier, userId) => {
  const query = { user: userId };
  if (mongoose.Types.ObjectId.isValid(identifier))
    query.$or = [{ _id: identifier }, { orderId: identifier }];
  else query.orderId = identifier;

  let order = await Order.findOne(query);
  if (!order) {
    order = await PendingOrder.findOne(query);
  }
  if (!order) throw new AppError('Order not found or access denied.', 404);
  return order;
};

/**
 * Request payload helper
 */
function setRequest(item, field, reasonOption, customReason) {
  item[field] = {
    requested: true,
    reason: reasonOption === 'Other' ? customReason : reasonOption,
    status: REQUEST_STATUS.PENDING,
    requestedAt: new Date(),
  };
}

/**
 * Cancellation requests
 */
export const cancelOrderItem = async (
  identifier,
  itemId,
  userId,
  reasonOption,
  customReason = '',
  reqQty = null
) => {
  const order = await getOrderById(identifier, userId);
  if (
    order.paymentStatus === 'Failed' ||
    (order.paymentStatus !== 'Paid' && order.paymentMethod === 'Online Payment')
  ) {
    throw new AppError('Cancellation is not available for failed-payment orders.', 400);
  }
  const item = order.items.id(itemId);
  if (!item) throw new AppError('Item not found in this order.', 404);
  if (item.status !== ORDER_STATUS.PENDING)
    throw new AppError(`Item cannot be cancelled because it is currently "${item.status}".`, 400);
  if (item.cancelRequest?.requested)
    throw new AppError('A cancellation request has already been submitted for this item.', 400);

  let qtyToCancel = item.quantity;
  if (reqQty !== null && reqQty !== undefined && String(reqQty).trim() !== '') {
    const parsedQty = parseInt(reqQty, 10);
    if (isNaN(parsedQty) || parsedQty <= 0) {
      throw new AppError('Cancellation quantity must be at least 1.', 400);
    }
    if (parsedQty > item.quantity) {
      throw new AppError(
        `Cancellation quantity cannot exceed remaining cancellable quantity (${item.quantity}).`,
        400
      );
    }
    qtyToCancel = parsedQty;
  }

  if (qtyToCancel < item.quantity) {
    const remainingQty = item.quantity - qtyToCancel;
    const unitOfferPrice = item.offerPrice || Math.round(item.itemTotal / item.quantity);

    const cancelledItem = item.toObject();
    delete cancelledItem._id;
    cancelledItem._id = new mongoose.Types.ObjectId();
    cancelledItem.quantity = qtyToCancel;
    cancelledItem.itemTotal = unitOfferPrice * qtyToCancel;

    item.quantity = remainingQty;
    item.itemTotal = unitOfferPrice * remainingQty;

    order.items.push(cancelledItem);
    const newItemRef = order.items.id(cancelledItem._id);
    setRequest(newItemRef, 'cancelRequest', reasonOption, customReason);
  } else {
    setRequest(item, 'cancelRequest', reasonOption, customReason);
  }

  await order.save();
  return order;
};

export const cancelOrder = async (identifier, userId, reasonOption, customReason = '') => {
  const order = await getOrderById(identifier, userId);
  if (
    order.paymentStatus === 'Failed' ||
    (order.paymentStatus !== 'Paid' && order.paymentMethod === 'Online Payment')
  ) {
    throw new AppError('Cancellation is not available for failed-payment orders.', 400);
  }
  const activeItems = order.items.filter((i) => i.status !== ORDER_STATUS.CANCELLED);

  if (!activeItems.length) throw new AppError('This order has already been cancelled.', 400);
  if (activeItems.some((i) => i.status !== ORDER_STATUS.PENDING)) {
    throw new AppError('Some products in this order can no longer be cancelled.', 400);
  }

  activeItems.forEach((item) => {
    if (!item.cancelRequest?.requested)
      setRequest(item, 'cancelRequest', reasonOption, customReason);
  });
  await order.save();
  return order;
};

/**
 * Return requests
 */
export const returnOrderItem = async (
  identifier,
  itemId,
  userId,
  reasonOption,
  customReason = '',
  reqQty = null
) => {
  const order = await getOrderById(identifier, userId);
  if (
    order.paymentStatus === 'Failed' ||
    (order.paymentStatus !== 'Paid' && order.paymentMethod === 'Online Payment')
  ) {
    throw new AppError('Return requests are not available for failed-payment orders.', 400);
  }
  const item = order.items.id(itemId);
  if (!item) throw new AppError('Item not found in this order.', 404);
  if (item.status !== ORDER_STATUS.DELIVERED)
    throw new AppError('Return requests are allowed only for delivered items.', 400);
  if (item.returnRequest?.requested)
    throw new AppError('A return request has already been submitted for this item.', 400);

  let qtyToReturn = item.quantity;
  if (reqQty !== null && reqQty !== undefined && String(reqQty).trim() !== '') {
    const parsedQty = parseInt(reqQty, 10);
    if (isNaN(parsedQty) || parsedQty <= 0) {
      throw new AppError('Return quantity must be at least 1.', 400);
    }
    if (parsedQty > item.quantity) {
      throw new AppError(
        `Return quantity cannot exceed remaining returnable quantity (${item.quantity}).`,
        400
      );
    }
    qtyToReturn = parsedQty;
  }

  if (qtyToReturn < item.quantity) {
    const remainingQty = item.quantity - qtyToReturn;
    const unitOfferPrice = item.offerPrice || Math.round(item.itemTotal / item.quantity);

    const returnedItem = item.toObject();
    delete returnedItem._id;
    returnedItem._id = new mongoose.Types.ObjectId();
    returnedItem.quantity = qtyToReturn;
    returnedItem.itemTotal = unitOfferPrice * qtyToReturn;

    item.quantity = remainingQty;
    item.itemTotal = unitOfferPrice * remainingQty;

    order.items.push(returnedItem);
    const newItemRef = order.items.id(returnedItem._id);
    setRequest(newItemRef, 'returnRequest', reasonOption, customReason);
  } else {
    setRequest(item, 'returnRequest', reasonOption, customReason);
  }

  await order.save();
  return order;
};

export const returnOrder = async (identifier, userId, reasonOption, customReason = '') => {
  const order = await getOrderById(identifier, userId);
  if (
    order.paymentStatus === 'Failed' ||
    (order.paymentStatus !== 'Paid' && order.paymentMethod === 'Online Payment')
  ) {
    throw new AppError('Return requests are not available for failed-payment orders.', 400);
  }
  const activeItems = order.items.filter(
    (i) => i.status !== ORDER_STATUS.CANCELLED && i.status !== ORDER_STATUS.REFUND_PROCESSED
  );

  if (!activeItems.length)
    throw new AppError('No eligible items found in this order to return.', 400);
  if (activeItems.some((i) => i.status !== ORDER_STATUS.DELIVERED)) {
    throw new AppError('Some products in this order cannot be returned.', 400);
  }

  activeItems.forEach((item) => {
    if (!item.returnRequest?.requested)
      setRequest(item, 'returnRequest', reasonOption, customReason);
  });
  await order.save();
  return order;
};

/**
 * Generate PDF Invoice
 */
export const generateInvoicePdf = (order, stream) => {
  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  doc.pipe(stream);

  const leftMargin = 40;
  const rightMargin = 555;
  const contentWidth = rightMargin - leftMargin;

  // Header & Livora Branding
  doc
    .fontSize(22)
    .font('Helvetica-Bold')
    .fillColor('#4F46E5')
    .text('LIVORA', leftMargin, 35)
    .fontSize(9)
    .font('Helvetica')
    .fillColor('#6B7280')
    .text('Bridal & Premium Fashion Couture', leftMargin, 62)
    .fontSize(16)
    .font('Helvetica-Bold')
    .fillColor('#111827')
    .text('TAX INVOICE', 350, 35, { width: 205, align: 'right' })
    .fontSize(9)
    .font('Helvetica')
    .fillColor('#6B7280')
    .text(`Invoice ID: ${order.orderId}`, 350, 58, { width: 205, align: 'right' })
    .text(`Date: ${new Date(order.createdAt).toLocaleDateString('en-IN')}`, 350, 72, {
      width: 205,
      align: 'right',
    });

  doc.moveTo(leftMargin, 92).lineTo(rightMargin, 92).strokeColor('#E5E7EB').lineWidth(1).stroke();

  // Billed & Shipped Address vs Order Info Section
  const a = order.shippingAddress || {};
  const addressText = [
    a.fullName || '',
    [a.house, a.street].filter(Boolean).join(', '),
    a.landmark ? `Landmark: ${a.landmark}` : '',
    [a.city, a.district, a.state].filter(Boolean).join(', ') + (a.pincode ? ` - ${a.pincode}` : ''),
    `Phone: ${a.phone || ''}`,
  ]
    .filter(Boolean)
    .join('\n');

  let orderInfoText = [
    `Payment Method: ${order.paymentMethod || 'Online'}`,
    `Payment Status: ${order.paymentStatus || 'Pending'}`,
    `Order Status: ${order.orderStatus || 'Pending'}`,
  ];
  if (order.estimatedDeliveryDate) {
    orderInfoText.push(
      `Est. Delivery: ${new Date(order.estimatedDeliveryDate).toLocaleDateString('en-IN')}`
    );
  }
  if (order.deliveredAt) {
    orderInfoText.push(
      `Delivered Date: ${new Date(order.deliveredAt).toLocaleDateString('en-IN')}`
    );
  }
  const orderInfoStr = orderInfoText.join('\n');

  const addrHeight = doc.heightOfString(addressText, { width: 240 });
  const infoHeight = doc.heightOfString(orderInfoStr, { width: 240 });
  const sectionHeight = Math.max(addrHeight, infoHeight);

  const sectionTop = 105;
  doc
    .fontSize(10)
    .font('Helvetica-Bold')
    .fillColor('#111827')
    .text('Billed & Shipped To:', leftMargin, sectionTop)
    .text('Order Info:', 310, sectionTop);

  doc
    .fontSize(9)
    .font('Helvetica')
    .fillColor('#374151')
    .text(addressText, leftMargin, sectionTop + 16, { width: 240 })
    .text(orderInfoStr, 310, sectionTop + 16, { width: 245 });

  let y = sectionTop + 20 + sectionHeight + 15;
  doc.moveTo(leftMargin, y).lineTo(rightMargin, y).strokeColor('#E5E7EB').lineWidth(1).stroke();
  y += 15;

  // Table Header Function
  function drawTableHeader(tableY) {
    doc
      .fontSize(9.5)
      .font('Helvetica-Bold')
      .fillColor('#111827')
      .text('Item Description', leftMargin, tableY, { width: 155 })
      .text('Variant', 200, tableY, { width: 75 })
      .text('Qty', 280, tableY, { width: 45, align: 'right' })
      .text('Price', 330, tableY, { width: 60, align: 'right' })
      .text('Total', 395, tableY, { width: 65, align: 'right' })
      .text('Order Status', 465, tableY, { width: 90, align: 'left' });
    doc
      .moveTo(leftMargin, tableY + 14)
      .lineTo(rightMargin, tableY + 14)
      .strokeColor('#9CA3AF')
      .lineWidth(1)
      .stroke();
    return tableY + 22;
  }

  y = drawTableHeader(y);

  // Render Table Items
  order.items.forEach((item) => {
    const variantStr = [item.color, item.size, item.fabric].filter(Boolean).join(' / ') || '-';

    let qtyDisplay =
      item.quantity !== undefined && item.quantity !== null ? item.quantity.toString() : '1';
    if (item.originalQty && item.originalQty > item.quantity) {
      const diff = item.originalQty - item.quantity;
      if (item.status === 'Cancelled' || item.cancelledQty) {
        qtyDisplay = `Orig: ${item.originalQty}\nCanc: ${item.cancelledQty || diff}\nRem: ${item.quantity}`;
      } else if (item.status === 'Returned' || item.returnedQty) {
        qtyDisplay = `Orig: ${item.originalQty}\nRet: ${item.returnedQty || diff}\nRem: ${item.quantity}`;
      } else {
        qtyDisplay = `Orig: ${item.originalQty}\nRem: ${item.quantity}`;
      }
    } else if (item.originalQty) {
      qtyDisplay = item.originalQty.toString();
    }

    const isFailedPayment =
      order.paymentStatus === 'Failed' ||
      (order.paymentStatus !== 'Paid' && order.paymentMethod === 'Online Payment');
    const activeReturnStatus =
      item.returnStatus && item.returnStatus !== 'None'
        ? item.returnStatus
        : item.returnRequest && item.returnRequest.status === 'Approved'
          ? 'Return Approved'
          : null;
    const itemStatus = isFailedPayment
      ? 'Payment Failed'
      : activeReturnStatus || item.status || order.orderStatus || 'Pending';

    const hName = doc.heightOfString(item.productName || '', { width: 155 });
    const hVariant = doc.heightOfString(variantStr, { width: 75 });
    const hQty = doc.heightOfString(qtyDisplay, { width: 45 });
    const hStatus = doc.heightOfString(itemStatus, { width: 90 });
    const rowHeight = Math.max(20, hName, hVariant, hQty, hStatus) + 8;

    if (y + rowHeight > 760) {
      doc.addPage();
      y = drawTableHeader(40);
    }

    doc
      .fontSize(8.5)
      .font('Helvetica')
      .fillColor('#374151')
      .text(item.productName || '', leftMargin, y, { width: 155 })
      .text(variantStr, 200, y, { width: 75 })
      .text(qtyDisplay, 280, y, { width: 45, align: 'right' })
      .text(`INR ${item.offerPrice.toLocaleString('en-IN')}`, 330, y, { width: 60, align: 'right' })
      .text(`INR ${item.itemTotal.toLocaleString('en-IN')}`, 395, y, { width: 65, align: 'right' })
      .text(itemStatus, 465, y, { width: 90, align: 'left' });

    y += rowHeight;
  });

  doc.moveTo(leftMargin, y).lineTo(rightMargin, y).strokeColor('#E5E7EB').lineWidth(1).stroke();
  y += 15;

  // Order Summary & Totals
  if (y + 140 > 770) {
    doc.addPage();
    y = 40;
  }

  const labelX = 320;
  const valX = 455;
  const summaryWidth = 100;

  doc
    .fontSize(9.5)
    .font('Helvetica')
    .fillColor('#374151')
    .text('Subtotal:', labelX, y, { width: 130, align: 'right' })
    .text(`INR ${order.subtotal.toLocaleString('en-IN')}`, valX, y, {
      width: summaryWidth,
      align: 'right',
    });
  y += 16;

  if (order.discount > 0) {
    doc
      .text('Offer Discount:', labelX, y, { width: 130, align: 'right' })
      .text(`- INR ${order.discount.toLocaleString('en-IN')}`, valX, y, {
        width: summaryWidth,
        align: 'right',
      });
    y += 16;
  }

  if (order.couponDiscount > 0) {
    doc
      .text(`Coupon (${order.couponCode || 'Applied'}):`, labelX, y, { width: 130, align: 'right' })
      .text(`- INR ${order.couponDiscount.toLocaleString('en-IN')}`, valX, y, {
        width: summaryWidth,
        align: 'right',
      });
    y += 16;
  }

  const taxVal = order.tax || 0;
  doc
    .text(`Tax (${order.taxRate || 18}% GST):`, labelX, y, { width: 130, align: 'right' })
    .text(`INR ${taxVal.toLocaleString('en-IN')}`, valX, y, {
      width: summaryWidth,
      align: 'right',
    });
  y += 16;

  doc
    .text('Shipping Fee:', labelX, y, { width: 130, align: 'right' })
    .text(order.shippingFee > 0 ? `INR ${order.shippingFee}` : 'FREE', valX, y, {
      width: summaryWidth,
      align: 'right',
    });
  y += 18;

  doc.moveTo(labelX, y).lineTo(rightMargin, y).strokeColor('#111827').lineWidth(1).stroke();
  y += 8;

  doc
    .fontSize(11)
    .font('Helvetica-Bold')
    .fillColor('#111827')
    .text('Grand Total:', labelX, y, { width: 130, align: 'right' })
    .text(`INR ${order.totalAmount.toLocaleString('en-IN')}`, valX, y, {
      width: summaryWidth,
      align: 'right',
    });

  // Optional Refund Banner
  if (order.refundedAmount && order.refundedAmount > 0) {
    y += 20;
    doc
      .fontSize(9.5)
      .font('Helvetica-Bold')
      .fillColor('#047857')
      .text(`Refunded to Wallet: INR ${order.refundedAmount.toLocaleString('en-IN')}`, labelX, y, {
        width: 235,
        align: 'right',
      });
  }

  // Footer
  doc
    .fontSize(8.5)
    .font('Helvetica')
    .fillColor('#9CA3AF')
    .text(
      'Thank you for shopping with Livora. For support contact support@livora.com',
      leftMargin,
      800,
      { width: contentWidth, align: 'center' }
    );

  doc.end();
};
