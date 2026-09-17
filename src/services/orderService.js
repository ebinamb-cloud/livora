const Order = require('../models/Order');
const Cart = require('../models/Cart');
const Address = require('../models/Address');
const Product = require('../models/Product');
const AppError = require('../utils/AppError');
const { ORDER_STATUS, RETURN_STATUS, REQUEST_STATUS } = require('../constants/orderStatus');
const mongoose = require('mongoose');
const PDFDocument = require('pdfkit');
const variantService = require('./variantService');

/**
 * Dynamic overall order status calculator from item statuses
 */
function calculateOrderStatus(items) {
  if (!items || items.length === 0) return ORDER_STATUS.PENDING;

  const nonCancelled = items.filter((i) => i.status !== ORDER_STATUS.CANCELLED);
  if (nonCancelled.length === 0) return ORDER_STATUS.CANCELLED;

  if (nonCancelled.every((i) => i.returnStatus === RETURN_STATUS.REFUND_PROCESSED || i.status === RETURN_STATUS.REFUND_PROCESSED)) {
    return RETURN_STATUS.REFUND_PROCESSED;
  }
  if (nonCancelled.some((i) => i.returnStatus === 'Picked Up')) return 'Picked Up';
  if (nonCancelled.some((i) => i.returnStatus === 'Pickup Initiated')) return 'Pickup Initiated';
  if (nonCancelled.some((i) => i.returnStatus === 'Return Approved' || i.returnRequest?.status === 'Approved')) {
    return 'Return Approved';
  }
  if (nonCancelled.every((i) => i.status === ORDER_STATUS.DELIVERED || i.returnStatus === 'Refund Processed')) {
    return ORDER_STATUS.DELIVERED;
  }
  if (nonCancelled.some((i) => i.status === ORDER_STATUS.OUT_FOR_DELIVERY)) return ORDER_STATUS.OUT_FOR_DELIVERY;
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

  const c = (itemColor || '').trim(), s = (itemSize || '').trim(), f = (itemFabric || '').trim();
  let updated = false;

  if (product.variantRows?.length > 0) {
    const match = product.variantRows.find(v => (v.color || '').trim() === c && (v.size || '').trim() === s && (v.fabric || '').trim() === f);
    if (match) {
      if (qtyChange < 0 && match.stock < Math.abs(qtyChange)) throw new AppError(`Insufficient stock for product "${product.name}".`, 400);
      match.stock += qtyChange;
      updated = true;
    }
  } else if (product.colorVariants?.length > 0) {
    for (const group of product.colorVariants) {
      if ((group.color || '').trim() === c && (group.fabric || '').trim() === f) {
        const sz = group.sizes.find(se => (se.size || '').trim() === s);
        if (sz) {
          if (qtyChange < 0 && sz.stock < Math.abs(qtyChange)) throw new AppError(`Insufficient stock for product "${product.name}".`, 400);
          sz.stock += qtyChange;
          updated = true;
          break;
        }
      }
    }
  }

  
  await product.save();
}

async function deductProductVariantStock(productId, color, size, fabric, quantity) {
  return modifyVariantStock(productId, color, size, fabric, -quantity);
}

async function restoreProductVariantStock(productId, color, size, fabric, quantity) {
  return modifyVariantStock(productId, color, size, fabric, quantity);
}

/** 
 * Get available variant stock helper
 */
function getVariantStock(product, item) {
  if (!product) return 0;
  const c = (item.color || '').trim(), s = (item.size || '').trim(), f = (item.fabric || '').trim();
  if (product.variantRows?.length > 0) {
    const match = product.variantRows.find(v => (v.color || '').trim() === c && (v.size || '').trim() === s && (v.fabric || '').trim() === f);
    if (match) return match.stock;
  }
  if (product.variantStocks?.length > 0) {
    const match = product.variantStocks.find(v => (v.color || '').trim() === c && (v.size || '').trim() === s && (v.fabric || '').trim() === f);
    if (match) return match.stock;
  }
  return typeof product.stock === 'number' ? product.stock : 0;
}

const walletService = require('./walletService');
const razorpayService = require('./razorpayService');
const Coupon = require('../models/Coupon');
const couponService = require('./couponService');

/**
 * Create Order (supports COD, Wallet & Online Payment)
 */
exports.createOrder = async (userId, addressId, paymentMethod = 'Cash on Delivery') => {
  const address = await Address.findOne({ _id: addressId, userId });
  if (!address) throw new AppError('Selected delivery address was not found or does not belong to you.', 400);

  const cart = await Cart.findOne({ user: userId }).populate({ path: 'items.product', populate: { path: 'category' } });
  if (!cart?.items?.length) throw new AppError('Your cart is empty. Please add items before checkout.', 400);

  const selectedCartItems = cart.items.filter((i) => i.isSelected !== false);
  if (!selectedCartItems || selectedCartItems.length === 0) {
    throw new AppError('Please select at least one item to proceed to checkout.', 400);
  }

  let subtotal = 0, productDiscount = 0;

  const orderItems = selectedCartItems.map((item) => {
    const p = item.product;
    if (!p || p.isDeleted || !p.isListed || !p.category || p.category.isDeleted || !p.category.isListed) {
      throw new AppError(`Product "${p ? p.name : 'Unknown'}" is currently unavailable.`, 400);
    }

    const avail = getVariantStock(p, item);
    if (avail <= 0) throw new AppError(`Product "${p.name}" is out of stock.`, 400);
    if (item.quantity > avail) throw new AppError(`Only ${avail} item(s) available for "${p.name}".`, 400);

    const originalPrice = p.price || 0;
    const variantPrice = variantService.getVariantPrice(p, item.color, item.size, item.fabric);
    const itemBasePrice = variantPrice > 0 ? variantPrice : originalPrice;

    const pOfferPercent = p.productOffer || 0;
    const cOfferPercent = (p.category && typeof p.category === 'object' && !p.category.isDeleted && p.category.isListed) ? (p.category.categoryOffer || 0) : 0;
    let productOfferDiscount = 0;
    let categoryOfferDiscount = 0;
    if (pOfferPercent > 0) {
      productOfferDiscount = Math.round((itemBasePrice * pOfferPercent) / 100);
    }
    if (cOfferPercent > 0) {
      categoryOfferDiscount = Math.round((itemBasePrice * cOfferPercent) / 100);
    }
    const appliedOfferDiscount = Math.max(productOfferDiscount, categoryOfferDiscount);
    const offerPrice = Math.max(0, itemBasePrice - appliedOfferDiscount);
    const itemTotal = offerPrice * item.quantity;

    subtotal += itemBasePrice * item.quantity;
    if (itemBasePrice > offerPrice) productDiscount += (itemBasePrice - offerPrice) * item.quantity;

    return {
      product: p._id, productName: p.name, productImage: p.images?.[0]?.url || '',
      color: item.color || '', size: item.size || '', fabric: item.fabric || '',
      quantity: item.quantity, price: itemBasePrice, originalPrice, variantPrice: itemBasePrice,
      productOfferDiscount, categoryOfferDiscount, appliedOfferDiscount,
      offerPrice, itemTotal, status: ORDER_STATUS.PENDING,
      cancelRequest: { requested: false, reason: '', status: REQUEST_STATUS.NONE },
      returnRequest: { requested: false, reason: '', status: REQUEST_STATUS.NONE }
    };
  });

  const baseEffectiveSubtotal = subtotal - productDiscount;

  // Server-side recalculation of coupon discount
  let couponCode = cart.couponCode || '';
  let couponDiscount = 0;

  if (couponCode) {
    const coupon = await Coupon.findOne({ code: couponCode, isListed: true, isDeleted: false });
    const hasUsed = coupon?.usedBy?.some((id) => id.toString() === userId.toString());
    const limitReached = coupon && coupon.usageLimit !== null && coupon.usageLimit !== undefined && coupon.usedCount >= coupon.usageLimit;
    if (coupon && baseEffectiveSubtotal >= coupon.minPurchase && !hasUsed && !limitReached) {
      if (coupon.discountType === 'percentage') {
        let disc = (baseEffectiveSubtotal * coupon.discountValue) / 100;
        if (coupon.maxDiscount && coupon.maxDiscount > 0) {
          disc = Math.min(disc, coupon.maxDiscount);
        }
        couponDiscount = Math.min(disc, baseEffectiveSubtotal);
      } else {
        couponDiscount = Math.min(coupon.discountValue || coupon.discountAmount || 0, baseEffectiveSubtotal);
      }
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

  // Deduct stock and clear cart ONLY for completed immediate placement (COD & Wallet)
  if (selectedPaymentMethod !== 'Online Payment') {
    for (const item of selectedCartItems) {
      await deductProductVariantStock(item.product._id, item.color, item.size, item.fabric, item.quantity);
    }
  }

  const estimatedDeliveryDate = new Date();
  estimatedDeliveryDate.setDate(estimatedDeliveryDate.getDate() + 7);

  const order = await Order.create({
    orderId, user: userId, items: orderItems,
    shippingAddress: {
      fullName: address.fullName, phone: address.phone, alternatePhone: address.alternatePhone || '',
      house: address.house, street: address.street, landmark: address.landmark || '',
      city: address.city, district: address.district, state: address.state,
      country: address.country || 'India', pincode: address.pincode, addressType: address.addressType || 'Home'
    },
    subtotal, discount: productDiscount, couponCode, couponDiscount, tax, taxRate, shippingFee, totalAmount,
    paymentMethod: selectedPaymentMethod, paymentStatus: initialPaymentStatus, orderStatus: ORDER_STATUS.PENDING,
    estimatedDeliveryDate
  });

  if (selectedPaymentMethod !== 'Online Payment') {
    // Remove only selected items from user cart
    cart.items = cart.items.filter((item) => item.isSelected === false);
    cart.couponCode = '';
    cart.couponDiscount = 0;
    await cart.save();

    if (couponCode) {
      await couponService.consumeCoupon(couponCode, userId);
    }
  }

  // If Online Payment, initialize Razorpay order without clearing cart or deducting stock yet
  if (selectedPaymentMethod === 'Online Payment') {
    const razorpayOrder = await razorpayService.createRazorpayOrder(totalAmount, order.orderId);
    order.razorpayOrderId = razorpayOrder.id;
    await order.save();

    return {
      order,
      isRazorpay: true,
      razorpayOrder,
      keyId: razorpayService.getKeyId()
    };
  }

  return { order, isRazorpay: false };
};

/**
 * Server-side verification of Razorpay payment
 */
exports.verifyOnlinePayment = async (userId, { razorpay_order_id, razorpay_payment_id, razorpay_signature }) => {
  const isVerified = razorpayService.verifyPaymentSignature({
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature
  });

  const order = await Order.findOne({
    $or: [{ razorpayOrderId: razorpay_order_id }, { orderId: razorpay_order_id }],
    user: userId
  });

  if (!order) {
    throw new AppError('Order not found for payment verification.', 404);
  }

  if (isVerified) {
    const wasAlreadyPaid = order.paymentStatus === 'Paid';
    order.paymentStatus = 'Paid';
    order.razorpayPaymentId = razorpay_payment_id;
    order.razorpaySignature = razorpay_signature;
    await order.save();

    if (!wasAlreadyPaid) {
      for (const item of order.items) {
        await deductProductVariantStock(item.product, item.color, item.size, item.fabric, item.quantity);
      }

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
    }

    return { success: true, order };
  } else {
    order.paymentStatus = 'Failed';
    await order.save();
    throw new AppError('Payment signature verification failed. Please try again.', 400);
  }
};

/**
 * Process order retry with selected payment method and address for existing order
 */
exports.processOrderRetry = async (userId, orderIdentifier, addressId, paymentMethod = 'Cash on Delivery') => {
  const order = await exports.getOrderById(orderIdentifier, userId);
  if (!order) throw new AppError('Order not found.', 404);
  if (order.paymentStatus === 'Paid') throw new AppError('This order has already been paid for.', 400);

  const address = await Address.findOne({ _id: addressId, userId });
  if (!address) throw new AppError('Selected delivery address was not found or does not belong to you.', 400);

  order.shippingAddress = {
    fullName: address.fullName, phone: address.phone, alternatePhone: address.alternatePhone || '',
    house: address.house, street: address.street, landmark: address.landmark || '',
    city: address.city, district: address.district, state: address.state,
    country: address.country || 'India', pincode: address.pincode, addressType: address.addressType || 'Home'
  };

  let selectedPaymentMethod = 'Cash on Delivery';
  if (paymentMethod === 'Wallet') selectedPaymentMethod = 'Wallet';
  else if (paymentMethod === 'Online Payment') selectedPaymentMethod = 'Online Payment';

  order.paymentMethod = selectedPaymentMethod;

  if (selectedPaymentMethod === 'Wallet') {
    await walletService.debitWallet(
      userId,
      order.totalAmount,
      `Payment for Order #${order.orderId}`,
      'Order Placement Payment',
      order.orderId
    );
    order.paymentStatus = 'Paid';
    for (const item of order.items) {
      await deductProductVariantStock(item.product, item.color, item.size, item.fabric, item.quantity);
    }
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
    await order.save();
    return { order, isRazorpay: false };
  }

  if (selectedPaymentMethod === 'Cash on Delivery') {
    order.paymentStatus = 'Pending';
    for (const item of order.items) {
      await deductProductVariantStock(item.product, item.color, item.size, item.fabric, item.quantity);
    }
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
    await order.save();
    return { order, isRazorpay: false };
  }

  if (selectedPaymentMethod === 'Online Payment') {
    const razorpayOrder = await razorpayService.createRazorpayOrder(order.totalAmount, order.orderId);
    order.razorpayOrderId = razorpayOrder.id;
    await order.save();
    return {
      order,
      isRazorpay: true,
      razorpayOrder,
      keyId: razorpayService.getKeyId()
    };
  }

  return { order, isRazorpay: false };
};

/**
 * Retry Razorpay Payment for existing pending/failed order
 */
exports.retryRazorpayPayment = async (userId, orderIdentifier) => {
  const order = await exports.getOrderById(orderIdentifier, userId);
  if (!order) throw new AppError('Order not found.', 404);

  if (order.paymentStatus === 'Paid') {
    throw new AppError('This order has already been paid for.', 400);
  }

  // Create new Razorpay Order attempt for existing order
  const razorpayOrder = await razorpayService.createRazorpayOrder(order.totalAmount, order.orderId);
  order.razorpayOrderId = razorpayOrder.id;
  order.paymentMethod = 'Online Payment';
  await order.save();

  return {
    order,
    razorpayOrder,
    keyId: razorpayService.getKeyId()
  };
};

/**
 * Get user orders
 */
exports.getUserOrders = async (userId, searchQuery = '', sort = 'newest', page = 1, limit = 5) => {
  const query = { user: userId };
  if (searchQuery?.trim()) query.orderId = { $regex: searchQuery.trim(), $options: 'i' };

  const SORT_MAP = {
    newest: { createdAt: -1 }, oldest: { createdAt: 1 },
    amount_asc: { totalAmount: 1 }, amount_desc: { totalAmount: -1 }
  };

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 5);
  const skip = (pageNum - 1) * limitNum;

  const [orders, totalCount] = await Promise.all([
    Order.find(query)
      .sort(SORT_MAP[sort] || SORT_MAP.newest)
      .skip(skip)
      .limit(limitNum),
    Order.countDocuments(query)
  ]);

  const totalPages = Math.ceil(totalCount / limitNum) || 1;

  return {
    orders,
    currentPage: pageNum,
    totalPages,
    totalCount,
    limit: limitNum
  };
};

/**
 * Get single order with user ownership check
 */
exports.getOrderById = async (identifier, userId) => {
  const query = { user: userId };
  if (mongoose.Types.ObjectId.isValid(identifier)) query.$or = [{ _id: identifier }, { orderId: identifier }];
  else query.orderId = identifier;

  const order = await Order.findOne(query);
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
    requestedAt: new Date()
  };
}

/**
 * Cancellation requests
 */
exports.cancelOrderItem = async (identifier, itemId, userId, reasonOption, customReason = '') => {
  const order = await exports.getOrderById(identifier, userId);
  const item = order.items.id(itemId);
  if (!item) throw new AppError('Item not found in this order.', 404);
  if (item.status !== ORDER_STATUS.PENDING) throw new AppError(`Item cannot be cancelled because it is currently "${item.status}".`, 400);
  if (item.cancelRequest?.requested) throw new AppError('A cancellation request has already been submitted for this item.', 400);

  setRequest(item, 'cancelRequest', reasonOption, customReason);
  await order.save();
  return order;
};

exports.cancelOrder = async (identifier, userId, reasonOption, customReason = '') => {
  const order = await exports.getOrderById(identifier, userId);
  const activeItems = order.items.filter((i) => i.status !== ORDER_STATUS.CANCELLED);

  if (!activeItems.length) throw new AppError('This order has already been cancelled.', 400);
  if (activeItems.some((i) => i.status !== ORDER_STATUS.PENDING)) {
    throw new AppError('Some products in this order can no longer be cancelled.', 400);
  }

  activeItems.forEach((item) => {
    if (!item.cancelRequest?.requested) setRequest(item, 'cancelRequest', reasonOption, customReason);
  });
  await order.save();
  return order;
};

/**
 * Return requests
 */
exports.returnOrderItem = async (identifier, itemId, userId, reasonOption, customReason = '') => {
  const order = await exports.getOrderById(identifier, userId);
  const item = order.items.id(itemId);
  if (!item) throw new AppError('Item not found in this order.', 400);
  if (item.status !== ORDER_STATUS.DELIVERED) throw new AppError('Return requests are allowed only for delivered items.', 400);
  if (item.returnRequest?.requested) throw new AppError('A return request has already been submitted for this item.', 400);

  setRequest(item, 'returnRequest', reasonOption, customReason);
  await order.save();
  return order;
};

exports.returnOrder = async (identifier, userId, reasonOption, customReason = '') => {
  const order = await exports.getOrderById(identifier, userId);
  const activeItems = order.items.filter((i) => i.status !== ORDER_STATUS.CANCELLED && i.status !== ORDER_STATUS.REFUND_PROCESSED);

  if (!activeItems.length) throw new AppError('No eligible items found in this order to return.', 400);
  if (activeItems.some((i) => i.status !== ORDER_STATUS.DELIVERED)) {
    throw new AppError('Some products in this order cannot be returned.', 400);
  }

  activeItems.forEach((item) => {
    if (!item.returnRequest?.requested) setRequest(item, 'returnRequest', reasonOption, customReason);
  });
  await order.save();
  return order;                                                                       
};

/**
 * Generate PDF Invoice
 */
exports.generateInvoicePdf = (order, stream) => {
  const doc = new PDFDocument({ margin: 50 });
  doc.pipe(stream);

  // Header & Invoice Info
  doc.fontSize(24).fillColor('#4F46E5').text('LIVORA', 50, 40)
     .fontSize(10).fillColor('#6B7280').text('Bridal & Premium Fashion Couture', 50, 68)
     .fontSize(18).fillColor('#111827').text('TAX INVOICE', 400, 40, { align: 'right' })
     .fontSize(10).fillColor('#6B7280')
     .text(`Invoice ID: ${order.orderId}`, 400, 65, { align: 'right' })
     .text(`Date: ${new Date(order.createdAt).toLocaleDateString('en-IN')}`, 400, 80, { align: 'right' });
  doc.moveTo(50, 105).lineTo(550, 105).strokeColor('#E5E7EB').stroke();

  // Address & Summary
  const a = order.shippingAddress;
  doc.fontSize(12).fillColor('#111827').text('Billed & Shipped To:', 50, 120)
     .fontSize(10).fillColor('#374151')
     .text(a.fullName, 50, 140).text(`${a.house}, ${a.street}`, 50, 155)
     .text(`${a.city}, ${a.district}, ${a.state} - ${a.pincode}`, 50, 170).text(`Phone: ${a.phone}`, 50, 185);

  doc.fontSize(12).fillColor('#111827').text('Order Info:', 350, 120)
     .fontSize(10).fillColor('#374151')
     .text(`Payment Method: ${order.paymentMethod}`, 350, 140)
     .text(`Payment Status: ${order.paymentStatus}`, 350, 155)
     .text(`Order Status: ${order.orderStatus}`, 350, 170);
  doc.moveTo(50, 210).lineTo(550, 210).strokeColor('#E5E7EB').stroke();

  // Table Header
  let y = 225;
  doc.fontSize(10).fillColor('#111827')
     .text('Item Description', 50, y).text('Variant', 240, y)
     .text('Qty', 350, y, { width: 40, align: 'right' })
     .text('Price', 400, y, { width: 60, align: 'right' })
     .text('Total', 470, y, { width: 80, align: 'right' });
  doc.moveTo(50, y + 15).lineTo(550, y + 15).strokeColor('#9CA3AF').stroke();
  y += 25;

  // Items
  order.items.forEach((item) => {
    const variantStr = [item.color, item.size, item.fabric].filter(Boolean).join(' / ') || '-';
    doc.fontSize(9).fillColor('#374151')
       .text(item.productName, 50, y, { width: 180 })
       .text(variantStr, 240, y, { width: 100 })
       .text(item.quantity.toString(), 350, y, { width: 40, align: 'right' })
       .text(`INR ${item.offerPrice.toLocaleString('en-IN')}`, 400, y, { width: 60, align: 'right' })
       .text(`INR ${item.itemTotal.toLocaleString('en-IN')}`, 470, y, { width: 80, align: 'right' });
    y += 25;
    if (y > 700) { doc.addPage(); y = 50; }
  });

  doc.moveTo(50, y).lineTo(550, y).strokeColor('#E5E7EB').stroke();
  y += 15;

  // Totals
  doc.fontSize(10).fillColor('#374151')
     .text('Subtotal:', 350, y, { width: 100, align: 'right' })
     .text(`INR ${order.subtotal.toLocaleString('en-IN')}`, 460, y, { width: 90, align: 'right' });
  y += 18;

  if (order.discount > 0) {
    doc.text('Offer Discount:', 350, y, { width: 100, align: 'right' })
       .text(`- INR ${order.discount.toLocaleString('en-IN')}`, 460, y, { width: 90, align: 'right' });
    y += 18;
  }

  if (order.couponDiscount > 0) {
    doc.text(`Coupon (${order.couponCode || 'Applied'}):`, 350, y, { width: 100, align: 'right' })
       .text(`- INR ${order.couponDiscount.toLocaleString('en-IN')}`, 460, y, { width: 90, align: 'right' });
    y += 18;
  }

  const taxVal = order.tax || 0;
  doc.text(`Tax (${order.taxRate || 18}% GST):`, 350, y, { width: 100, align: 'right' })
     .text(`INR ${taxVal.toLocaleString('en-IN')}`, 460, y, { width: 90, align: 'right' });
  y += 18;

  doc.text('Shipping Fee:', 350, y, { width: 100, align: 'right' })
     .text(order.shippingFee > 0 ? `INR ${order.shippingFee}` : 'FREE', 460, y, { width: 90, align: 'right' });
  y += 20;

  doc.moveTo(350, y).lineTo(550, y).strokeColor('#111827').stroke();
  y += 8;

  doc.fontSize(12).fillColor('#111827')
     .text('Grand Total:', 350, y, { width: 100, align: 'right' })
     .text(`INR ${order.totalAmount.toLocaleString('en-IN')}`, 460, y, { width: 90, align: 'right' });

  doc.fontSize(9).fillColor('#9CA3AF')
     .text('Thank you for shopping with Livora. For support contact support@livora.com', 50, 730, { align: 'center' });

  doc.end();
};

exports.calculateOrderStatus = calculateOrderStatus;
exports.deductProductVariantStock = deductProductVariantStock;
exports.restoreProductVariantStock = restoreProductVariantStock;
