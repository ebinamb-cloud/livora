import Coupon from '../../models/Coupon.js';
import Cart from '../../models/Cart.js';
import AppError from '../../utils/AppError.js';
import mongoose from 'mongoose';

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

const SORT_MAP = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  code_asc: { code: 1 },
  code_desc: { code: -1 },
  expiry_asc: { expiryDate: 1 },
  expiry_desc: { expiryDate: -1 },
};

/**
 * Fetch paginated & filtered coupons for Admin listing (includes active and soft-deleted)
 */
export const getAdminCoupons = async ({ search = '', sort = 'newest', page = 1, limit = 5 }) => {
  const skip = (page - 1) * limit;
  const query = {};

  if (search && search.trim().length > 0) {
    const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');
    query.$or = [{ code: searchRegex }, { description: searchRegex }];
  }

  const sortObj = SORT_MAP[sort] || SORT_MAP.newest;

  const totalCoupons = await Coupon.countDocuments(query);
  const totalPages = Math.ceil(totalCoupons / limit) || 1;

  const coupons = await Coupon.find(query).sort(sortObj).skip(skip).limit(limit);

  return {
    coupons,
    totalCoupons,
    totalPages,
    currentPage: page,
    limit,
    skip,
  };
};

/**
 * Get coupon by ID
 */
export const getCouponById = async (id) => {
  const coupon = await Coupon.findById(id);
  return coupon;
};

/**
 * Admin: Create Coupon
 */
export const createCoupon = async (couponData) => {
  const {
    code,
    discountType = 'fixed',
    discountValue,
    minPurchase = 0,
    maxDiscount = null,
    startDate,
    expiryDate,
    usageLimit = null,
    description = '',
    status = 'active',
  } = couponData;

  const cleanCode = code.trim().toUpperCase();
  const numericValue = parseFloat(discountValue);
  const minPurch = parseFloat(minPurchase) || 0;
  const maxDisc =
    maxDiscount !== null && maxDiscount !== '' && maxDiscount !== undefined
      ? parseFloat(maxDiscount)
      : null;
  const sDate = startDate ? new Date(startDate) : new Date();
  const eDate = expiryDate ? new Date(expiryDate) : null;
  const limitVal =
    usageLimit !== null && usageLimit !== '' && usageLimit !== undefined
      ? parseInt(usageLimit, 10)
      : null;

  // Legacy fallback field
  const discountAmount = discountType === 'fixed' ? numericValue : maxDisc || numericValue;

  const coupon = await Coupon.create({
    code: cleanCode,
    discountType,
    discountValue: numericValue,
    discountAmount,
    maxDiscount: maxDisc,
    minPurchase: minPurch,
    startDate: sDate,
    expiryDate: eDate,
    usageLimit: limitVal,
    description: description ? description.trim() : '',
    isListed: status === 'active',
    isDeleted: false,
  });

  return coupon;
};

/**
 * Admin: Update Coupon
 */
export const updateCoupon = async (id, couponData) => {
  const coupon = await Coupon.findById(id);
  if (!coupon) {
    throw new AppError('Coupon not found.', 404);
  }

  const {
    code,
    discountType = 'fixed',
    discountValue,
    minPurchase = 0,
    maxDiscount = null,
    startDate,
    expiryDate,
    usageLimit = null,
    description = '',
    status = 'active',
  } = couponData;

  const cleanCode = code.trim().toUpperCase();
  const numericValue = parseFloat(discountValue);
  const minPurch = parseFloat(minPurchase) || 0;
  const maxDisc =
    maxDiscount !== null && maxDiscount !== '' && maxDiscount !== undefined
      ? parseFloat(maxDiscount)
      : null;
  const sDate = startDate ? new Date(startDate) : new Date();
  const eDate = expiryDate ? new Date(expiryDate) : null;
  const limitVal =
    usageLimit !== null && usageLimit !== '' && usageLimit !== undefined
      ? parseInt(usageLimit, 10)
      : null;

  const discountAmount = discountType === 'fixed' ? numericValue : maxDisc || numericValue;

  coupon.code = cleanCode;
  coupon.discountType = discountType;
  coupon.discountValue = numericValue;
  coupon.discountAmount = discountAmount;
  coupon.maxDiscount = maxDisc;
  coupon.minPurchase = minPurch;
  coupon.startDate = sDate;
  coupon.expiryDate = eDate;
  coupon.usageLimit = limitVal;
  coupon.description = description ? description.trim() : '';
  coupon.isListed = status === 'active';

  await coupon.save();
  return coupon;
};

/**
 * Admin: Get All Coupons (non-paginated helper if needed)
 */
export const getAllCoupons = async () => {
  return Coupon.find({ isDeleted: false }).sort({ createdAt: -1 });
};

/**
 * Admin: Soft Delete Coupon (preserves historical order data)
 */
export const deleteCoupon = async (couponId) => {
  const coupon = await Coupon.findById(couponId);
  if (!coupon) {
    throw new AppError('Coupon not found.', 404);
  }
  if (coupon.isDeleted) {
    throw new AppError('Coupon is already deleted.', 400);
  }

  coupon.isDeleted = true;
  await coupon.save();
  return coupon;
};

/**
 * Admin: Restore Soft-Deleted Coupon
 */
export const restoreCoupon = async (couponId) => {
  const coupon = await Coupon.findById(couponId);
  if (!coupon) {
    throw new AppError('Coupon not found.', 404);
  }
  if (!coupon.isDeleted) {
    throw new AppError('Coupon is not deleted.', 400);
  }

  coupon.isDeleted = false;
  await coupon.save();
  return coupon;
};

/**
 * Get available coupons for user checkout (active, non-deleted, within date range and usage limits)
 */
export const getAvailableCoupons = async (userId) => {
  const now = new Date();
  const coupons = await Coupon.find({
    isDeleted: false,
    isListed: true,
    $and: [
      { $or: [{ startDate: { $eq: null } }, { startDate: { $lte: now } }] },
      { $or: [{ expiryDate: { $eq: null } }, { expiryDate: { $gte: now } }] },
    ],
  }).sort({ createdAt: -1 });

  return coupons.filter(
    (c) =>
      (c.usageLimit === null || c.usageLimit === undefined || c.usedCount < c.usageLimit) &&
      (!userId || !c.usedBy || !c.usedBy.some((id) => id.toString() === userId.toString()))
  );
};

/**
 * Validate and Apply Coupon to User Cart at Checkout
 * Correctly distinguishes between invalid, inactive, expired, min purchase, already used, and usage limit reached.
 */
export const validateAndApplyCoupon = async (userId, couponCode, effectiveSubtotal) => {
  let rawCode = couponCode;
  if (Array.isArray(rawCode)) {
    rawCode = rawCode[0];
  }
  const strCode = typeof rawCode === 'string' ? rawCode : rawCode ? String(rawCode) : '';

  if (!strCode || !strCode.trim()) {
    throw new AppError('Coupon code is required.', 400);
  }

  const cleanCode = strCode.trim().toUpperCase();

  const cart = await Cart.findOne({ user: userId });
  if (!cart) throw new AppError('Cart not found.', 404);

  const coupon = await Coupon.findOne({
    code: cleanCode,
    isDeleted: false,
  });

  if (!coupon) {
    throw new AppError('Invalid coupon code.', 400);
  }

  if (coupon.isListed === false) {
    throw new AppError('Coupon is currently inactive.', 400);
  }

  const now = new Date();
  if (coupon.startDate && new Date(coupon.startDate) > now) {
    throw new AppError('Coupon is currently inactive.', 400);
  }

  if (coupon.expiryDate && new Date(coupon.expiryDate) < now) {
    throw new AppError('Coupon has expired.', 400);
  }

  if (coupon.usedBy && coupon.usedBy.some((id) => id.toString() === userId.toString())) {
    throw new AppError('You have already used this coupon.', 400);
  }

  if (
    coupon.usageLimit !== null &&
    coupon.usageLimit !== undefined &&
    coupon.usedCount >= coupon.usageLimit
  ) {
    throw new AppError('This coupon has reached its usage limit.', 400);
  }

  const minPurchaseNum = Number(coupon.minPurchase) || 0;
  const effectiveSubtotalNum = Number(effectiveSubtotal) || 0;

  if (effectiveSubtotalNum < minPurchaseNum) {
    throw new AppError(
      `Minimum purchase amount for this coupon is ₹${minPurchaseNum.toLocaleString('en-IN')}.`,
      400
    );
  }

  let calculatedDiscount = 0;
  if (coupon.discountType === 'percentage') {
    calculatedDiscount = Math.round((effectiveSubtotal * coupon.discountValue) / 100);
  } else {
    calculatedDiscount = Math.round(Number(coupon.discountValue || coupon.discountAmount || 0));
  }

  if (coupon.maxDiscount && coupon.maxDiscount > 0) {
    calculatedDiscount = Math.min(calculatedDiscount, coupon.maxDiscount);
  }

  const finalDiscount = Math.min(calculatedDiscount, effectiveSubtotal);

  cart.couponCode = coupon.code;
  cart.couponDiscount = finalDiscount;
  await cart.save();

  return {
    couponCode: coupon.code,
    couponDiscount: finalDiscount,
    message: `Coupon "${coupon.code}" applied successfully! You saved ₹${finalDiscount.toLocaleString('en-IN')}.`,
  };
};

/**
 * Permanently consume a coupon after a successful order creation / payment completion.
 * Atomically increments usedCount and records userId in usedBy.
 */
export const consumeCoupon = async (couponCode, userId) => {
  if (!couponCode || !userId) return null;
  const cleanCode = typeof couponCode === 'string' ? couponCode.trim().toUpperCase() : '';
  if (!cleanCode) return null;

  const coupon = await Coupon.findOne({ code: cleanCode, isDeleted: false });
  if (!coupon) return null;

  if (coupon.usedBy && coupon.usedBy.some((id) => id.toString() === userId.toString())) {
    throw new AppError('You have already used this coupon.', 400);
  }

  const query = {
    _id: coupon._id,
    usedBy: { $ne: userId },
  };
  if (coupon.usageLimit !== null && coupon.usageLimit !== undefined) {
    query.usedCount = { $lt: coupon.usageLimit };
  }

  const updated = await Coupon.findOneAndUpdate(
    query,
    {
      $inc: { usedCount: 1 },
      $addToSet: { usedBy: userId },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    if (coupon.usedBy && coupon.usedBy.some((id) => id.toString() === userId.toString())) {
      throw new AppError('You have already used this coupon.', 400);
    } else {
      throw new AppError('This coupon has reached its usage limit.', 400);
    }
  }
  return updated;
};

/**
 * Remove Coupon from User Cart
 */
export const removeCoupon = async (userId) => {
  const cart = await Cart.findOne({ user: userId });
  if (!cart) throw new AppError('Cart not found.', 404);

  cart.couponCode = '';
  cart.couponDiscount = 0;
  await cart.save();

  return {
    message: 'Coupon removed successfully.',
  };
};

/**
 * Soft delete a coupon.
 */
export const softDeleteCoupon = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  return await Coupon.findByIdAndUpdate(
    id,
    { $set: { isDeleted: true, isListed: false } },
    { returnDocument: 'after' }
  );
};

/**
 * Restore a soft-deleted coupon.
 */
export const restoreCouponById = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  return await Coupon.findByIdAndUpdate(
    id,
    { $set: { isDeleted: false, isListed: true } },
    { returnDocument: 'after' }
  );
};
