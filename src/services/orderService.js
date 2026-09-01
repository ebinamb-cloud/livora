const Order = require('../models/Order');
const Cart = require('../models/Cart');
const Address = require('../models/Address');
const Product = require('../models/Product');
const AppError = require('../utils/AppError');
const { ORDER_STATUS, RETURN_STATUS, REQUEST_STATUS } = require('../constants/orderStatus');
const mongoose = require('mongoose');
const PDFDocument = require('pdfkit');

/**
 * Calculate dynamic overall order status from individual item statuses
 */
function calculateOrderStatus(items) {
  if (!items || items.length === 0) return ORDER_STATUS.PENDING;

  const nonCancelled = items.filter((i) => i.status !== ORDER_STATUS.CANCELLED);
  if (nonCancelled.length === 0) {
    return ORDER_STATUS.CANCELLED;
  }

  const allRefunded = nonCancelled.every(
    (i) => i.returnStatus === RETURN_STATUS.REFUND_PROCESSED || i.status === RETURN_STATUS.REFUND_PROCESSED
  );
  if (allRefunded) {
    return RETURN_STATUS.REFUND_PROCESSED;
  }

  const anyPickedUp = nonCancelled.some(
    (i) => i.returnStatus === 'Picked Up'
  );
  if (anyPickedUp) {
    return 'Picked Up';
  }

  const anyPickupInitiated = nonCancelled.some(
    (i) => i.returnStatus === 'Pickup Initiated'
  );
  if (anyPickupInitiated) {
    return 'Pickup Initiated';
  }

  const anyReturnApproved = nonCancelled.some(
    (i) => i.returnStatus === 'Return Approved' || (i.returnRequest && i.returnRequest.status === 'Approved')
  );
  if (anyReturnApproved) {
    return 'Return Approved';
  }

  const allDeliveredOrRefunded = nonCancelled.every(
    (i) => i.status === ORDER_STATUS.DELIVERED || i.returnStatus === 'Refund Processed'
  );
  if (allDeliveredOrRefunded) {
    return ORDER_STATUS.DELIVERED;
  }

  const anyOutForDelivery = nonCancelled.some((i) => i.status === ORDER_STATUS.OUT_FOR_DELIVERY);
  if (anyOutForDelivery) {
    return ORDER_STATUS.OUT_FOR_DELIVERY;
  }

  const anyShipped = nonCancelled.some((i) => i.status === ORDER_STATUS.SHIPPED);
  if (anyShipped) {
    return ORDER_STATUS.SHIPPED;
  }

  return ORDER_STATUS.PENDING;
}

/**
 * Generate a unique and consistent user-facing Order ID
 * Format: LIV-YYYYMMDD-XXXXXX
 */
async function generateUniqueOrderId() {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  let isUnique = false;
  let orderId = '';

  while (!isUnique) {
    const randomHex = Math.random().toString(36).substring(2, 8).toUpperCase();
    orderId = `LIV-${dateStr}-${randomHex}`;
    const existing = await Order.findOne({ orderId });
    if (!existing) {
      isUnique = true;
    }
  }
  return orderId;
}

/**
 * Helper to deduct variant stock from Product
 */
async function deductProductVariantStock(productId, itemColor, itemSize, itemFabric, quantity) {
  const product = await Product.findById(productId);
  if (!product) {
    throw new AppError('Product not found for stock update.', 400);
  }

  const c = (itemColor || '').trim();
  const s = (itemSize || '').trim();
  const f = (itemFabric || '').trim();

  let stockUpdated = false;

  if (product.variantRows && product.variantRows.length > 0) {
    const match = product.variantRows.find(
      (v) =>
        (v.color || '').trim() === c &&
        (v.size || '').trim() === s &&
        (v.fabric || '').trim() === f
    );
    if (match) {
      if (match.stock < quantity) {
        throw new AppError(`Insufficient stock for product "${product.name}".`, 400);
      }
      match.stock -= quantity;
      stockUpdated = true;
    }
  } else if (product.colorVariants && product.colorVariants.length > 0) {
    for (const group of product.colorVariants) {
      if ((group.color || '').trim() === c && (group.fabric || '').trim() === f) {
        for (const sizeEntry of group.sizes) {
          if ((sizeEntry.size || '').trim() === s) {
            if (sizeEntry.stock < quantity) {
              throw new AppError(`Insufficient stock for product "${product.name}".`, 400);
            }
            sizeEntry.stock -= quantity;
            stockUpdated = true;
            break;
          }
        }
      }
      if (stockUpdated) break;
    }
  }

  if (!stockUpdated) {
    if (typeof product.stock === 'number') {
      if (product.stock < quantity) {
        throw new AppError(`Insufficient stock for product "${product.name}".`, 400);
      }
      product.stock -= quantity;
    }
  }

  await product.save();
}

/**
 * Helper to restore variant stock to Product
 */
async function restoreProductVariantStock(productId, itemColor, itemSize, itemFabric, quantity) {
  const product = await Product.findById(productId);
  if (!product) return;

  const c = (itemColor || '').trim();
  const s = (itemSize || '').trim();
  const f = (itemFabric || '').trim();

  let stockUpdated = false;

  if (product.variantRows && product.variantRows.length > 0) {
    const match = product.variantRows.find(
      (v) =>
        (v.color || '').trim() === c &&
        (v.size || '').trim() === s &&
        (v.fabric || '').trim() === f
    );
    if (match) {
      match.stock += quantity;
      stockUpdated = true;
    }
  } else if (product.colorVariants && product.colorVariants.length > 0) {
    for (const group of product.colorVariants) {
      if ((group.color || '').trim() === c && (group.fabric || '').trim() === f) {
        for (const sizeEntry of group.sizes) {
          if ((sizeEntry.size || '').trim() === s) {
            sizeEntry.stock += quantity;
            stockUpdated = true;
            break;
          }
        }
      }
      if (stockUpdated) break;
    }
  }

  if (!stockUpdated) {
    if (typeof product.stock === 'number') {
      product.stock += quantity;
    }
  }

  try {
    await product.save();
  } catch (err) {
    console.error('Warning: Stock restoration product save error:', err.message);
  }
}

/**
 * Get available variant stock helper
 */
function getVariantStock(product, item) {
  if (!product) return 0;
  const itemColor = (item.color || '').trim();
  const itemSize = (item.size || '').trim();
  const itemFabric = (item.fabric || '').trim();

  if (product.variantStocks && product.variantStocks.length > 0) {
    const match = product.variantStocks.find(
      (v) =>
        (v.color || '').trim() === itemColor &&
        (v.size || '').trim() === itemSize &&
        (v.fabric || '').trim() === itemFabric
    );
    return match ? match.stock : 0;
  }
  return typeof product.stock === 'number' ? product.stock : 0;
}

/**
 * Create COD Order
 */
exports.createOrder = async (userId, addressId) => {
  const address = await Address.findOne({ _id: addressId, userId });
  if (!address) {
    throw new AppError('Selected delivery address was not found or does not belong to you.', 400);
  }

  const cart = await Cart.findOne({ user: userId }).populate({
    path: 'items.product',
    populate: { path: 'category' }
  });

  if (!cart || !cart.items || cart.items.length === 0) {
    throw new AppError('Your cart is empty. Please add items before checkout.', 400);
  }

  const orderItems = [];
  let subtotal = 0;
  let productDiscount = 0;

  // Stock & Availability validation
  for (const item of cart.items) {
    const product = item.product;

    if (
      !product ||
      product.isDeleted ||
      !product.isListed ||
      !product.category ||
      product.category.isDeleted ||
      !product.category.isListed
    ) {
      throw new AppError(
        `Product "${product ? product.name : 'Unknown'}" is currently unavailable. Please remove it from your cart.`,
        400
      );
    }

    const availableStock = getVariantStock(product, item);
    if (availableStock <= 0) {
      throw new AppError(`Product "${product.name}" is out of stock.`, 400);
    }

    if (item.quantity > availableStock) {
      throw new AppError(
        `Only ${availableStock} item(s) available for "${product.name}". Please reduce the quantity.`,
        400
      );
    }

    const price = product.price || 0;
    const offerPrice = product.offerPrice && product.offerPrice > 0 ? product.offerPrice : price;
    const itemTotal = offerPrice * item.quantity;

    subtotal += price * item.quantity;
    if (price > offerPrice) {
      productDiscount += (price - offerPrice) * item.quantity;
    }

    let imageUrl = '';
    if (product.images && product.images.length > 0 && product.images[0].url) {
      imageUrl = product.images[0].url;
    }

    orderItems.push({
      product: product._id,
      productName: product.name,
      productImage: imageUrl,
      color: item.color || '',
      size: item.size || '',
      fabric: item.fabric || '',
      quantity: item.quantity,
      price,
      offerPrice,
      itemTotal,
      status: ORDER_STATUS.PENDING,
      cancelRequest: {
        requested: false,
        reason: '',
        status: REQUEST_STATUS.NONE
      },
      returnRequest: {
        requested: false,
        reason: '',
        status: REQUEST_STATUS.NONE
      }
    });
  }

  const effectiveSubtotal = subtotal - productDiscount;
  const shippingFee = effectiveSubtotal > 0 && effectiveSubtotal < 5000 ? 150 : 0;
  const grandTotal = Math.max(0, effectiveSubtotal + shippingFee);

  // Deduct stock for all items
  for (const item of cart.items) {
    await deductProductVariantStock(
      item.product._id,
      item.color,
      item.size,
      item.fabric,
      item.quantity
    );
  }

  const orderId = await generateUniqueOrderId();

  const shippingAddressSnapshot = {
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
    addressType: address.addressType || 'Home'
  };

  const order = new Order({
    orderId,
    user: userId,
    items: orderItems,
    shippingAddress: shippingAddressSnapshot,
    subtotal,
    discount: productDiscount,
    shippingFee,
    totalAmount: grandTotal,
    paymentMethod: 'Cash on Delivery',
    paymentStatus: 'Pending',
    orderStatus: ORDER_STATUS.PENDING
  });

  await order.save();

  // Clear cart
  cart.items = [];
  await cart.save();

  return order;
};

/**
 * Get user orders with optional Order ID search and sorting
 */
exports.getUserOrders = async (userId, searchQuery = '', sort = 'newest') => {
  const query = { user: userId };

  if (searchQuery && searchQuery.trim().length > 0) {
    query.orderId = { $regex: searchQuery.trim(), $options: 'i' };
  }

  const SORT_MAP = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    amount_asc: { totalAmount: 1 },
    amount_desc: { totalAmount: -1 }
  };

  const sortOption = SORT_MAP[sort] || SORT_MAP.newest;

  const orders = await Order.find(query).sort(sortOption);
  return orders;
};

/**
 * Get single order with ownership check
 */
exports.getOrderById = async (identifier, userId) => {
  let query = { user: userId };

  if (mongoose.Types.ObjectId.isValid(identifier)) {
    query.$or = [{ _id: identifier }, { orderId: identifier }];
  } else {
    query.orderId = identifier;
  }

  const order = await Order.findOne(query);
  if (!order) {
    throw new AppError('Order not found or access denied.', 404);
  }
  return order;
};

/**
 * Request cancellation for an individual order item
 */
exports.cancelOrderItem = async (identifier, itemId, userId, reasonOption, customReason = '') => {
  const order = await exports.getOrderById(identifier, userId);

  const item = order.items.id(itemId);
  if (!item) {
    throw new AppError('Item not found in this order.', 404);
  }

  if (item.status !== ORDER_STATUS.PENDING) {
    throw new AppError(`Item cannot be cancelled because it is currently "${item.status}". Cancellation is only allowed before shipping.`, 400);
  }

  if (item.cancelRequest && item.cancelRequest.requested) {
    throw new AppError('A cancellation request has already been submitted for this item.', 400);
  }

  const finalReason = reasonOption === 'Other' ? customReason : reasonOption;
  item.cancelRequest = {
    requested: true,
    reason: finalReason,
    status: REQUEST_STATUS.PENDING,
    requestedAt: new Date()
  };

  await order.save();
  return order;
};

/**
 * Request cancellation for entire order (All active non-cancelled items must be Pending)
 */
exports.cancelOrder = async (identifier, userId, reasonOption, customReason = '') => {
  const order = await exports.getOrderById(identifier, userId);
  const finalReason = reasonOption === 'Other' ? customReason : reasonOption;
  const now = new Date();

  const activeItems = order.items.filter((i) => i.status !== ORDER_STATUS.CANCELLED);

  if (activeItems.length === 0) {
    throw new AppError('This order has already been cancelled.', 400);
  }

  // Reject entire order cancellation if any active item is non-cancellable
  const nonCancellable = activeItems.find((i) => i.status !== ORDER_STATUS.PENDING);
  if (nonCancellable) {
    throw new AppError('Some products in this order can no longer be cancelled. Please cancel eligible products individually.', 400);
  }

  for (const item of activeItems) {
    if (!item.cancelRequest || !item.cancelRequest.requested) {
      item.cancelRequest = {
        requested: true,
        reason: finalReason,
        status: REQUEST_STATUS.PENDING,
        requestedAt: now
      };
    }
  }

  await order.save();
  return order;
};

/**
 * Request return for an individual delivered order item
 */
exports.returnOrderItem = async (identifier, itemId, userId, reasonOption, customReason = '') => {
  const order = await exports.getOrderById(identifier, userId);

  const item = order.items.id(itemId);
  if (!item) {
    throw new AppError('Item not found in this order.', 404);
  }

  if (item.status !== ORDER_STATUS.DELIVERED) {
    throw new AppError('Return requests are allowed only for delivered items.', 400);
  }

  if (item.returnRequest && item.returnRequest.requested) {
    throw new AppError('A return request has already been submitted for this item.', 400);
  }

  const finalReason = reasonOption === 'Other' ? customReason : reasonOption;
  item.returnRequest = {
    requested: true,
    reason: finalReason,
    status: REQUEST_STATUS.PENDING,
    requestedAt: new Date()
  };

  await order.save();
  return order;
};

/**
 * Request return for entire order (All active non-returned items must be Delivered)
 */
exports.returnOrder = async (identifier, userId, reasonOption, customReason = '') => {
  const order = await exports.getOrderById(identifier, userId);
  const finalReason = reasonOption === 'Other' ? customReason : reasonOption;
  const now = new Date();

  const activeItems = order.items.filter((i) => i.status !== ORDER_STATUS.CANCELLED && i.status !== ORDER_STATUS.REFUND_PROCESSED);

  if (activeItems.length === 0) {
    throw new AppError('No eligible items found in this order to return.', 400);
  }

  const nonReturnable = activeItems.find((i) => i.status !== ORDER_STATUS.DELIVERED);
  if (nonReturnable) {
    throw new AppError('Some products in this order cannot be returned. Please return eligible delivered products individually.', 400);
  }

  for (const item of activeItems) {
    if (!item.returnRequest || !item.returnRequest.requested) {
      item.returnRequest = {
        requested: true,
        reason: finalReason,
        status: REQUEST_STATUS.PENDING,
        requestedAt: now
      };
    }
  }

  await order.save();
  return order;
};

/**
 * Generate PDF Invoice
 */
exports.generateInvoicePdf = (order, res) => {
  const doc = new PDFDocument({ margin: 50 });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename=Invoice-${order.orderId}.pdf`
  );

  doc.pipe(res);

  // Brand Header
  doc
    .fontSize(24)
    .fillColor('#4F46E5')
    .text('LIVORA', 50, 40, { align: 'left' })
    .fontSize(10)
    .fillColor('#6B7280')
    .text('Bridal & Premium Fashion Couture', 50, 68);

  doc
    .fontSize(18)
    .fillColor('#111827')
    .text('TAX INVOICE', 400, 40, { align: 'right' })
    .fontSize(10)
    .fillColor('#6B7280')
    .text(`Invoice ID: ${order.orderId}`, 400, 65, { align: 'right' })
    .text(`Date: ${new Date(order.createdAt).toLocaleDateString('en-IN')}`, 400, 80, { align: 'right' });

  doc.moveTo(50, 105).lineTo(550, 105).strokeColor('#E5E7EB').stroke();

  // Address & Customer Info
  const addr = order.shippingAddress;
  doc
    .fontSize(12)
    .fillColor('#111827')
    .text('Billed & Shipped To:', 50, 120)
    .fontSize(10)
    .fillColor('#374151')
    .text(addr.fullName, 50, 140)
    .text(`${addr.house}, ${addr.street}`, 50, 155)
    .text(`${addr.city}, ${addr.district}, ${addr.state} - ${addr.pincode}`, 50, 170)
    .text(`Phone: ${addr.phone}`, 50, 185);

  doc
    .fontSize(12)
    .fillColor('#111827')
    .text('Order Info:', 350, 120)
    .fontSize(10)
    .fillColor('#374151')
    .text(`Payment Method: ${order.paymentMethod}`, 350, 140)
    .text(`Payment Status: ${order.paymentStatus}`, 350, 155)
    .text(`Order Status: ${order.orderStatus}`, 350, 170);

  doc.moveTo(50, 210).lineTo(550, 210).strokeColor('#E5E7EB').stroke();

  // Table Header
  let y = 225;
  doc
    .fontSize(10)
    .fillColor('#111827')
    .text('Item Description', 50, y)
    .text('Variant', 240, y)
    .text('Qty', 350, y, { width: 40, align: 'right' })
    .text('Price', 400, y, { width: 60, align: 'right' })
    .text('Total', 470, y, { width: 80, align: 'right' });

  doc.moveTo(50, y + 15).lineTo(550, y + 15).strokeColor('#9CA3AF').stroke();
  y += 25;

  // Table Items
  order.items.forEach((item) => {
    const variantParts = [item.color, item.size, item.fabric].filter(Boolean);
    const variantStr = variantParts.length > 0 ? variantParts.join(' / ') : '-';

    doc
      .fontSize(9)
      .fillColor('#374151')
      .text(item.productName, 50, y, { width: 180 })
      .text(variantStr, 240, y, { width: 100 })
      .text(item.quantity.toString(), 350, y, { width: 40, align: 'right' })
      .text(`INR ${item.offerPrice.toLocaleString('en-IN')}`, 400, y, { width: 60, align: 'right' })
      .text(`INR ${item.itemTotal.toLocaleString('en-IN')}`, 470, y, { width: 80, align: 'right' });

    y += 25;

    if (y > 700) {
      doc.addPage();
      y = 50;
    }
  });

  doc.moveTo(50, y).lineTo(550, y).strokeColor('#E5E7EB').stroke();
  y += 15;

  // Summary
  doc
    .fontSize(10)
    .fillColor('#374151')
    .text('Subtotal:', 350, y, { width: 100, align: 'right' })
    .text(`INR ${order.subtotal.toLocaleString('en-IN')}`, 460, y, { width: 90, align: 'right' });
  y += 18;

  if (order.discount > 0) {
    doc
      .text('Discount:', 350, y, { width: 100, align: 'right' })
      .text(`- INR ${order.discount.toLocaleString('en-IN')}`, 460, y, { width: 90, align: 'right' });
    y += 18;
  }

  doc
    .text('Shipping Fee:', 350, y, { width: 100, align: 'right' })
    .text(order.shippingFee > 0 ? `INR ${order.shippingFee}` : 'FREE', 460, y, { width: 90, align: 'right' });
  y += 20;

  doc.moveTo(350, y).lineTo(550, y).strokeColor('#111827').stroke();
  y += 8;

  doc
    .fontSize(12)
    .fillColor('#111827')
    .text('Grand Total:', 350, y, { width: 100, align: 'right' })
    .text(`INR ${order.totalAmount.toLocaleString('en-IN')}`, 460, y, { width: 90, align: 'right' });

  // Footer
  doc
    .fontSize(9)
    .fillColor('#9CA3AF')
    .text('Thank you for shopping with Livora. For support contact support@livora.com', 50, 730, { align: 'center' });

  doc.end();
};

exports.calculateOrderStatus = calculateOrderStatus;
exports.restoreProductVariantStock = restoreProductVariantStock;
