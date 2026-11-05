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

    let offerPrice = vOfferPrice;
    if (bestOfferPercent > 0) {
      const pctOfferPrice = Math.max(
        0,
        Math.round(itemBasePrice - (itemBasePrice * bestOfferPercent) / 100)
      );
      offerPrice = Math.min(vOfferPrice, pctOfferPrice);
    }
    const appliedOfferDiscount = Math.max(0, itemBasePrice - offerPrice);

    let productOfferDiscount = 0;
    let categoryOfferDiscount = 0;
    if (appliedOfferDiscount > 0) {
      if (pOfferPercent >= cOfferPercent && pOfferPercent > 0) {
        productOfferDiscount = appliedOfferDiscount;
      } else if (cOfferPercent > 0) {
        categoryOfferDiscount = appliedOfferDiscount;
      } else {
        productOfferDiscount = appliedOfferDiscount;
      }
    }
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
        disc = Math.round((baseEffectiveSubtotal * coupon.discountValue) / 100);
      } else {
        disc = Math.round(Number(coupon.discountValue || coupon.discountAmount || 0));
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
 * Calculate per-item price breakdown and allocations (discounts, coupon, tax, totals)
 * Reused consistently across Invoice PDF and Order Details page.
 */
export const calculateOrderItemBreakdowns = (order) => {
  if (!order) return [];
  const items = order.items || [];
  const orderSubtotal = order.subtotal || 0;
  const orderDiscount = order.discount || 0;
  const orderCouponDiscount = order.couponDiscount || 0;
  const orderTax = order.tax || 0;
  const gstRate = typeof order.taxRate === 'number' ? order.taxRate : 18;

  // Coupon Allocation: Allocated in proportion to itemTotal (effective subtotal before coupon)
  const totalItemTotals = items.reduce((sum, item) => sum + (item.itemTotal || 0), 0);
  const couponBase = totalItemTotals > 0 ? totalItemTotals : (orderSubtotal > 0 ? orderSubtotal : 1);

  let remainingCoupon = orderCouponDiscount;
  const allocatedCoupons = items.map((item, idx) => {
    if (orderCouponDiscount <= 0 || couponBase <= 0) return 0;
    if (idx === items.length - 1) return Math.max(0, remainingCoupon);
    const ratio = (item.itemTotal || 0) / couponBase;
    const alloc = Math.min(remainingCoupon, Math.round(orderCouponDiscount * ratio));
    remainingCoupon -= alloc;
    return alloc;
  });

  // Taxable amounts per item
  const itemTaxables = items.map((item, idx) => {
    const itemTot = item.itemTotal !== undefined ? item.itemTotal : (item.offerPrice || item.price || 0) * (item.quantity || 1);
    const couponAlloc = allocatedCoupons[idx] || 0;
    return Math.max(0, itemTot - couponAlloc);
  });
  const totalTaxable = itemTaxables.reduce((sum, t) => sum + t, 0);

  // GST Allocation: Allocated in proportion to taxable amount so sum exactly equals orderTax
  let remainingGst = orderTax;
  const allocatedGst = items.map((item, idx) => {
    if (orderTax <= 0 || totalTaxable <= 0) return 0;
    if (idx === items.length - 1) return Math.max(0, remainingGst);
    const ratio = totalTaxable > 0 ? itemTaxables[idx] / totalTaxable : 1 / items.length;
    const alloc = Math.min(remainingGst, Math.round(orderTax * ratio));
    remainingGst -= alloc;
    return alloc;
  });

  // Build item breakdown records
  return items.map((item, idx) => {
    const qty = item.quantity !== undefined && item.quantity !== null ? item.quantity : 1;
    const origUnitPrice = item.originalPrice || item.price || 0;
    const lineOrigSubtotal = origUnitPrice * qty;
    const unitOfferPrice = item.offerPrice !== undefined ? item.offerPrice : origUnitPrice;
    const itemTot = item.itemTotal !== undefined ? item.itemTotal : unitOfferPrice * qty;
    const lineAppliedOffer = Math.max(0, lineOrigSubtotal - itemTot);
    const unitProdOffer = item.productOfferDiscount || 0;
    const unitCatOffer = item.categoryOfferDiscount || 0;
    const lineProdOffer = unitProdOffer * qty;
    const lineCatOffer = unitCatOffer * qty;
    const couponAlloc = allocatedCoupons[idx] || 0;
    const taxableAmount = itemTaxables[idx];
    const gstAmount = allocatedGst[idx];
    const lineTotal = taxableAmount + gstAmount;

    return {
      item,
      qty,
      origUnitPrice,
      lineOrigSubtotal,
      unitOfferPrice,
      itemSubtotal: itemTot,
      lineAppliedOffer,
      lineProdOffer,
      lineCatOffer,
      couponAlloc,
      taxableAmount,
      gstRate,
      gstAmount,
      lineTotal,
    };
  });
};

/**
 * Generate PDF Invoice
 */
export const generateInvoicePdf = (rawOrder, stream = null) => {
  return new Promise((resolve, reject) => {
    try {
      const order =
        rawOrder && typeof rawOrder.toObject === 'function' ? rawOrder.toObject() : rawOrder || {};
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const buffers = [];

      doc.on('data', (chunk) => buffers.push(chunk));
      doc.on('end', () => {
        const pdfData = Buffer.concat(buffers);
        resolve(pdfData);
      });
      doc.on('error', (err) => reject(err));

      if (stream) {
        doc.pipe(stream);
        if (typeof stream.on === 'function') {
          stream.on('error', (err) => reject(err));
        }
      }

  const leftMargin = 40;
  const rightMargin = 555;
  const contentWidth = rightMargin - leftMargin;

  // Header & Livora Branding
  const invoiceId = order.orderId || order._id || 'N/A';
  const orderDateStr = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString('en-IN')
    : new Date().toLocaleDateString('en-IN');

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
    .text(`Invoice ID: ${invoiceId}`, 350, 58, { width: 205, align: 'right' })
    .text(`Date: ${orderDateStr}`, 350, 72, {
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

  // ══════════════════════════════════════════════════════════════
  // Complete Financial Calculation & Allocation
  // ══════════════════════════════════════════════════════════════
  const orderSubtotal = order.subtotal || 0;
  const orderDiscount = order.discount || 0;
  const orderCouponDiscount = order.couponDiscount || 0;
  const orderTax = order.tax || 0;
  const gstRate = typeof order.taxRate === 'number' ? order.taxRate : 18;
  const itemBreakdowns = calculateOrderItemBreakdowns(order);
  const totalTaxable = itemBreakdowns.reduce((sum, b) => sum + b.taxableAmount, 0);

  // Table Column Positions
  const colX = {
    desc: 40,
    qty: 180,
    unitPrice: 205,
    offerDisc: 253,
    coupon: 305,
    taxable: 351,
    gst: 401,
    total: 453,
  };

  // Table Header Function
  function drawTableHeader(tableY) {
    doc.rect(leftMargin, tableY - 4, contentWidth, 20).fillAndStroke('#F8FAFC', '#E2E8F0');
    doc
      .fontSize(7.5)
      .font('Helvetica-Bold')
      .fillColor('#374151')
      .text('Item / Variant Details', colX.desc + 4, tableY + 2, { width: 136, align: 'left' })
      .text('Qty', colX.qty, tableY + 2, { width: 25, align: 'center' })
      .text('Unit Price', colX.unitPrice, tableY + 2, { width: 48, align: 'right' })
      .text('Offer Disc', colX.offerDisc, tableY + 2, { width: 52, align: 'right' })
      .text('Coupon', colX.coupon, tableY + 2, { width: 46, align: 'right' })
      .text('Taxable', colX.taxable, tableY + 2, { width: 50, align: 'right' })
      .text('GST', colX.gst, tableY + 2, { width: 52, align: 'right' })
      .text('Line Total', colX.total, tableY + 2, { width: 98, align: 'right' });
    return tableY + 22;
  }

  y = drawTableHeader(y);

  // Render Line Items
  itemBreakdowns.forEach((b) => {
    const item = b.item;
    const vParts = [];
    if (item.color) vParts.push(`Color: ${item.color}`);
    if (item.size) vParts.push(`Size: ${item.size}`);
    if (item.fabric) vParts.push(`Fabric: ${item.fabric}`);
    const vStr = vParts.join(' | ');

    let qtyDisplay = b.qty.toString();
    if (item.originalQty && item.originalQty > item.quantity) {
      const diff = item.originalQty - item.quantity;
      if (item.status === 'Cancelled' || item.cancelledQty) {
        qtyDisplay = `${b.qty} (Canc: ${item.cancelledQty || diff})`;
      } else if (item.status === 'Returned' || item.returnedQty) {
        qtyDisplay = `${b.qty} (Ret: ${item.returnedQty || diff})`;
      }
    }

    const isFailedPayment =
      order.paymentStatus === 'Failed' ||
      (order.paymentStatus !== 'Paid' &&
        order.paymentStatus !== 'Refunded' &&
        order.paymentMethod === 'Online Payment');
    const activeReturnStatus =
      item.returnStatus && item.returnStatus !== 'None'
        ? item.returnStatus
        : item.returnRequest && item.returnRequest.status === 'Approved'
          ? 'Return Approved'
          : null;
    const itemStatus = isFailedPayment
      ? 'Payment Failed'
      : activeReturnStatus || item.status || order.orderStatus || 'Pending';

    const descHeight =
      doc.heightOfString(item.productName || 'Product', { width: 136 }) +
      (vStr ? doc.heightOfString(vStr, { width: 136 }) : 0) +
      (itemStatus && itemStatus !== 'Delivered' && itemStatus !== 'Confirmed' && itemStatus !== 'Pending' ? 10 : 0);
    const rowHeight = Math.max(24, descHeight + 8, b.lineProdOffer > 0 && b.lineCatOffer > 0 ? 30 : 24);

    if (y + rowHeight > 730) {
      doc.addPage();
      y = drawTableHeader(40);
    }

    // Item Name and Variant Details
    doc
      .fontSize(8)
      .font('Helvetica-Bold')
      .fillColor('#111827')
      .text(item.productName || 'Product', colX.desc + 4, y, { width: 136, align: 'left' });

    if (vStr) {
      doc
        .fontSize(6.5)
        .font('Helvetica')
        .fillColor('#64748B')
        .text(vStr, colX.desc + 4, doc.y + 1, { width: 136, align: 'left' });
    }

    if (itemStatus && itemStatus !== 'Delivered' && itemStatus !== 'Confirmed' && itemStatus !== 'Pending') {
      doc
        .fontSize(6.5)
        .font('Helvetica-Bold')
        .fillColor('#DC2626')
        .text(`[${itemStatus}]`, colX.desc + 4, doc.y + 1, { width: 136, align: 'left' });
    }

    // Quantity
    doc
      .fontSize(7.5)
      .font('Helvetica')
      .fillColor('#334155')
      .text(qtyDisplay, colX.qty, y + 2, { width: 25, align: 'center' });

    // Unit Price (Original Unit Price)
    doc
      .fontSize(7.5)
      .font('Helvetica')
      .fillColor('#334155')
      .text(`INR ${b.origUnitPrice.toLocaleString('en-IN')}`, colX.unitPrice, y + 2, { width: 48, align: 'right' });

    // Offer Discount (Product / Category Offer Discount)
    if (b.lineAppliedOffer > 0) {
      doc
        .fontSize(7.5)
        .font('Helvetica')
        .fillColor('#059669')
        .text(`-INR ${b.lineAppliedOffer.toLocaleString('en-IN')}`, colX.offerDisc, y + 2, { width: 52, align: 'right' });
      if (b.lineProdOffer > 0 && b.lineCatOffer > 0) {
        doc
          .fontSize(6)
          .font('Helvetica')
          .fillColor('#64748B')
          .text(`P: -${b.lineProdOffer}\nC: -${b.lineCatOffer}`, colX.offerDisc, y + 12, { width: 52, align: 'right' });
      }
    } else {
      doc
        .fontSize(7.5)
        .font('Helvetica')
        .fillColor('#94A3B8')
        .text('INR 0', colX.offerDisc, y + 2, { width: 52, align: 'right' });
    }

    // Coupon Discount Allocation
    if (b.couponAlloc > 0) {
      doc
        .fontSize(7.5)
        .font('Helvetica')
        .fillColor('#059669')
        .text(`-INR ${b.couponAlloc.toLocaleString('en-IN')}`, colX.coupon, y + 2, { width: 46, align: 'right' });
    } else {
      doc
        .fontSize(7.5)
        .font('Helvetica')
        .fillColor('#94A3B8')
        .text('INR 0', colX.coupon, y + 2, { width: 46, align: 'right' });
    }

    // Taxable Amount
    doc
      .fontSize(7.5)
      .font('Helvetica')
      .fillColor('#334155')
      .text(`INR ${b.taxableAmount.toLocaleString('en-IN')}`, colX.taxable, y + 2, { width: 50, align: 'right' });

    // GST Amount and Rate
    doc
      .fontSize(7.5)
      .font('Helvetica')
      .fillColor('#334155')
      .text(`INR ${b.gstAmount.toLocaleString('en-IN')}`, colX.gst, y + 2, { width: 52, align: 'right' });
    doc
      .fontSize(6.5)
      .font('Helvetica')
      .fillColor('#64748B')
      .text(`(${b.gstRate}%)`, colX.gst, y + 12, { width: 52, align: 'right' });

    // Final Unit Price / Line Total
    doc
      .fontSize(8)
      .font('Helvetica-Bold')
      .fillColor('#111827')
      .text(`INR ${b.lineTotal.toLocaleString('en-IN')}`, colX.total, y + 2, { width: 98, align: 'right' });

    y += rowHeight;
    doc.moveTo(leftMargin, y).lineTo(rightMargin, y).strokeColor('#F1F5F9').lineWidth(0.5).stroke();
    y += 3;
  });

  doc.moveTo(leftMargin, y).lineTo(rightMargin, y).strokeColor('#E5E7EB').lineWidth(1).stroke();

  // ══════════════════════════════════════════════════════════════
  // Order Summary & Authorized Signature Area
  // ══════════════════════════════════════════════════════════════
  const totalProdOffer = itemBreakdowns.reduce((sum, b) => sum + b.lineProdOffer, 0);
  const totalCatOffer = itemBreakdowns.reduce((sum, b) => sum + b.lineCatOffer, 0);

  const shippingState = (a.state || '').trim().toLowerCase();
  const isInterState = shippingState && shippingState !== 'kerala';
  const halfRate = (gstRate / 2).toFixed(1).replace(/\.0$/, '');
  const cgst = Math.round(orderTax / 2);
  const sgst = orderTax - cgst;

  const sumLines = [];
  sumLines.push({ label: 'Subtotal (before discounts):', val: `INR ${orderSubtotal.toLocaleString('en-IN')}` });

  if (totalProdOffer > 0 && totalCatOffer > 0) {
    sumLines.push({ label: 'Product Offer Discount:', val: `-INR ${totalProdOffer.toLocaleString('en-IN')}`, isGreen: true });
    sumLines.push({ label: 'Category Offer Discount:', val: `-INR ${totalCatOffer.toLocaleString('en-IN')}`, isGreen: true });
  } else if (orderDiscount > 0) {
    sumLines.push({ label: 'Offer Discount:', val: `-INR ${orderDiscount.toLocaleString('en-IN')}`, isGreen: true });
  }

  if (orderCouponDiscount > 0) {
    sumLines.push({
      label: `Coupon (${order.couponCode || 'Applied'}):`,
      val: `-INR ${orderCouponDiscount.toLocaleString('en-IN')}`,
      isGreen: true,
    });
  }

  sumLines.push({ label: 'Taxable Total:', val: `INR ${totalTaxable.toLocaleString('en-IN')}` });

  if (isInterState) {
    sumLines.push({ label: `IGST (${gstRate}%):`, val: `INR ${orderTax.toLocaleString('en-IN')}` });
  } else {
    sumLines.push({ label: `CGST (${halfRate}%):`, val: `INR ${cgst.toLocaleString('en-IN')}` });
    sumLines.push({ label: `SGST (${halfRate}%):`, val: `INR ${sgst.toLocaleString('en-IN')}` });
    sumLines.push({ label: `Total GST (${gstRate}%):`, val: `INR ${orderTax.toLocaleString('en-IN')}` });
  }

  sumLines.push({
    label: 'Shipping Charges:',
    val: (order.shippingFee || 0) > 0 ? `INR ${(order.shippingFee || 0).toLocaleString('en-IN')}` : 'FREE',
  });

  const boxPadding = 8;
  const lineGap = 12;
  const summaryBoxH = boxPadding * 2 + 16 + sumLines.length * lineGap + 26 + (order.refundedAmount > 0 ? 14 : 0);
  const requiredBottomSpace = Math.max(summaryBoxH, 155) + 25;

  if (y + requiredBottomSpace > 750) {
    doc.addPage();
    y = 40;
  } else {
    y += 12;
  }

  // Left Column: Payment Details & Authorized Signature Area
  const leftColX = leftMargin;
  const leftColW = 225;

  doc.fontSize(8).font('Helvetica-Bold').fillColor('#111827').text('PAYMENT DETAILS', leftColX, y);
  doc
    .fontSize(7.5)
    .font('Helvetica')
    .fillColor('#4B5563')
    .text(`Payment Method: ${order.paymentMethod || 'Online'}`, leftColX, y + 12)
    .text(`Payment Status: ${order.paymentStatus || 'Pending'}`, leftColX, y + 23)
    .text(`Order Status: ${order.orderStatus || 'Pending'}`, leftColX, y + 34);

  // Authorized Signature Area
  const sigY = y + 54;
  doc.fontSize(8).font('Helvetica-Bold').fillColor('#111827').text('For LIVORA', leftColX, sigY);
  doc.fontSize(7).font('Helvetica').fillColor('#6B7280').text('Authorized Signatory & Seal', leftColX, sigY + 11);

  // Blank signing space of 42 points
  const sigLineY = sigY + 54;
  doc.moveTo(leftColX, sigLineY).lineTo(leftColX + 160, sigLineY).strokeColor('#9CA3AF').lineWidth(1).stroke();
  doc.fontSize(8).font('Helvetica-Bold').fillColor('#1F2937').text('Authorized Signature', leftColX, sigLineY + 6);
  doc.fontSize(6.5).font('Helvetica').fillColor('#6B7280').text('(Sign & Stamp)', leftColX, sigLineY + 18);

  // Right Column: Order Summary Box
  const sumBoxX = 285;
  const sumBoxW = 270;

  doc.rect(sumBoxX, y, sumBoxW, summaryBoxH).fillAndStroke('#F8FAFC', '#E2E8F0');
  doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#111827').text('ORDER SUMMARY', sumBoxX + 10, y + boxPadding);

  let curLineY = y + boxPadding + 16;
  sumLines.forEach((sl) => {
    doc.fontSize(7.5).font('Helvetica').fillColor('#475569').text(sl.label, sumBoxX + 10, curLineY, { width: 140, align: 'left' });
    doc.fontSize(7.5).font('Helvetica').fillColor(sl.isGreen ? '#059669' : '#1E293B').text(sl.val, sumBoxX + 155, curLineY, { width: sumBoxW - 165, align: 'right' });
    curLineY += lineGap;
  });

  // Divider inside summary box
  doc.moveTo(sumBoxX + 10, curLineY + 2).lineTo(sumBoxX + sumBoxW - 10, curLineY + 2).strokeColor('#CBD5E1').lineWidth(0.75).stroke();
  curLineY += 8;

  // Final Amount Paid
  doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#111827').text('Final Amount Paid:', sumBoxX + 10, curLineY, { width: 140, align: 'left' });
  doc.fontSize(9).font('Helvetica-Bold').fillColor('#4F46E5').text(`INR ${(order.totalAmount || 0).toLocaleString('en-IN')}`, sumBoxX + 155, curLineY, { width: sumBoxW - 165, align: 'right' });

  // Optional Refund Banner
  if (order.refundedAmount && order.refundedAmount > 0) {
    curLineY += 14;
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor('#047857').text('Refunded to Wallet:', sumBoxX + 10, curLineY, { width: 140, align: 'left' });
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor('#047857').text(`INR ${order.refundedAmount.toLocaleString('en-IN')}`, sumBoxX + 155, curLineY, { width: sumBoxW - 165, align: 'right' });
  }

  // Footer (Placed cleanly at the bottom without overlapping any above elements)
  doc
    .fontSize(8)
    .font('Helvetica')
    .fillColor('#9CA3AF')
    .text(
      'Thank you for shopping with Livora. For support contact support@livora.com',
      leftMargin,
      800,
      { width: contentWidth, align: 'center' }
    );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
};
