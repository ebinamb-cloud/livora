import Offer from '../../models/Offer.js';
import Product from '../../models/Product.js';
import Category from '../../models/Category.js';
import AppError from '../../utils/AppError.js';
import mongoose from 'mongoose';

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

const SORT_MAP = {
  oldest: { createdAt: 1 },
  discount_high: { discountPercentage: -1 },
  discount_low: { discountPercentage: 1 },
  start_date: { startDate: -1 },
  expiry_date: { expiryDate: 1 },
  newest: { createdAt: -1 },
};

function getSortObject(sortKey) {
  return SORT_MAP[sortKey] || SORT_MAP.newest;
}

/**
 * Calculates highest valid offer for a product considering product & category offers.
 * ALWAYS chooses ONLY the offer that gives the HIGHEST discount percentage. They NEVER STACK.
 */
export function calculateBestOffer(price, productOffer = 0, categoryOffer = 0) {
  const pOffer = typeof productOffer === 'number' ? Math.max(0, productOffer) : 0;
  const cOffer = typeof categoryOffer === 'number' ? Math.max(0, categoryOffer) : 0;
  const bestOfferPercent = Math.max(pOffer, cOffer);

  if (bestOfferPercent <= 0) {
    return { bestOfferPercent: 0, offerPrice: 0 };
  }

  const discountAmount = (price * bestOfferPercent) / 100;
  const offerPrice = Math.max(0, Math.round(price - discountAmount));

  return {
    bestOfferPercent,
    offerPrice,
  };
}

/**
 * Sync offer prices for all active products based on active, listed, non-deleted, started, and unexpired offers.
 */
export async function syncAllProductOffers() {
  const now = new Date();

  // Fetch ONLY active, listed, non-deleted, started (startDate <= now), and unexpired (expiryDate >= now) offers
  const activeOffers = await Offer.find({
    isDeleted: false,
    isListed: true,
    $and: [
      { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
      { $or: [{ expiryDate: null }, { expiryDate: { $gte: now } }] },
    ],
  });

  const products = await Product.find({ isDeleted: false }).populate('category');

  for (const product of products) {
    let bestProductOffer = product.productOffer || 0;
    let bestCategoryOffer =
      product.category &&
      typeof product.category === 'object' &&
      !product.category.isDeleted &&
      product.category.isListed
        ? product.category.categoryOffer || 0
        : 0;

    // Check specific active Offer documents
    activeOffers.forEach((off) => {
      if (
        off.offerType === 'Product' &&
        off.product &&
        off.product.toString() === product._id.toString()
      ) {
        bestProductOffer = Math.max(bestProductOffer, off.discountPercentage || 0);
      } else if (
        off.offerType === 'Category' &&
        off.category &&
        product.category &&
        !product.category.isDeleted &&
        product.category.isListed &&
        off.category.toString() === product.category._id?.toString()
      ) {
        bestCategoryOffer = Math.max(bestCategoryOffer, off.discountPercentage || 0);
      }
    });

    const { bestOfferPercent, offerPrice } = calculateBestOffer(
      product.price,
      bestProductOffer,
      bestCategoryOffer
    );
    if (bestOfferPercent > 0 && offerPrice > 0) {
      product.offerPrice = offerPrice;
    } else {
      product.offerPrice = undefined;
    }

    // Sync variant rows
    if (product.variantRows && product.variantRows.length > 0) {
      for (const row of product.variantRows) {
        if (bestOfferPercent > 0 && typeof row.price === 'number' && row.price > 0) {
          row.offerPrice = Math.max(0, Math.round(row.price - (row.price * bestOfferPercent) / 100));
        } else {
          row.offerPrice = undefined;
        }
      }
    }

    // Sync legacy colorVariants if present
    if (product.colorVariants && product.colorVariants.length > 0) {
      for (const group of product.colorVariants) {
        if (group.sizes && group.sizes.length > 0) {
          for (const s of group.sizes) {
            if (bestOfferPercent > 0 && typeof s.price === 'number' && s.price > 0) {
              s.offerPrice = Math.max(0, Math.round(s.price - (s.price * bestOfferPercent) / 100));
            } else {
              s.offerPrice = undefined;
            }
          }
        }
      }
    }

    await product.save();
  }
}

/**
 * Single product offer price sync helper.
 */
export async function syncProductOfferPrice(product, categoryOfferPercent = null) {
  if (!product) return;

  const now = new Date();
  const activeOffers = await Offer.find({
    isDeleted: false,
    isListed: true,
    $and: [
      { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
      { $or: [{ expiryDate: null }, { expiryDate: { $gte: now } }] },
    ],
  });

  let bestProductOffer = product.productOffer || 0;
  let catIdStr = product.category
    ? product.category._id
      ? product.category._id.toString()
      : product.category.toString()
    : '';
  let bestCategoryOffer =
    categoryOfferPercent !== null
      ? categoryOfferPercent
      : product.category &&
          typeof product.category === 'object' &&
          !product.category.isDeleted &&
          product.category.isListed
        ? product.category.categoryOffer || 0
        : 0;

  activeOffers.forEach((off) => {
    if (
      off.offerType === 'Product' &&
      off.product &&
      off.product.toString() === product._id.toString()
    ) {
      bestProductOffer = Math.max(bestProductOffer, off.discountPercentage || 0);
    } else if (
      off.offerType === 'Category' &&
      off.category &&
      catIdStr &&
      off.category.toString() === catIdStr
    ) {
      bestCategoryOffer = Math.max(bestCategoryOffer, off.discountPercentage || 0);
    }
  });

  const { bestOfferPercent, offerPrice } = calculateBestOffer(
    product.price,
    bestProductOffer,
    bestCategoryOffer
  );
  if (bestOfferPercent > 0 && offerPrice > 0) {
    product.offerPrice = offerPrice;
  } else {
    product.offerPrice = undefined;
  }

  // Sync variant rows
  if (product.variantRows && product.variantRows.length > 0) {
    for (const row of product.variantRows) {
      if (bestOfferPercent > 0 && typeof row.price === 'number' && row.price > 0) {
        row.offerPrice = Math.max(0, Math.round(row.price - (row.price * bestOfferPercent) / 100));
      } else {
        row.offerPrice = undefined;
      }
    }
  }

  if (product.colorVariants && product.colorVariants.length > 0) {
    for (const group of product.colorVariants) {
      if (group.sizes && group.sizes.length > 0) {
        for (const s of group.sizes) {
          if (bestOfferPercent > 0 && typeof s.price === 'number' && s.price > 0) {
            s.offerPrice = Math.max(0, Math.round(s.price - (s.price * bestOfferPercent) / 100));
          } else {
            s.offerPrice = undefined;
          }
        }
      }
    }
  }

  await product.save();
  return product;
}

/**
 * Fetch active Referral offer if present
 */
export const getActiveReferralOffer = async () => {
  const now = new Date();
  return await Offer.findOne({
    offerType: 'Referral',
    isDeleted: false,
    isListed: true,
    $and: [
      { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
      { $or: [{ expiryDate: null }, { expiryDate: { $gte: now } }] },
    ],
  }).sort({ createdAt: -1 });
};

/**
 * Fetch paginated & filtered offers for Admin listing.
 * ALL offers (active, inactive, upcoming, expired, deleted) are returned on the SAME admin page.
 */
export const getOffers = async ({ search = '', sort = 'newest', page = 1, limit = 5 }) => {
  const skip = (page - 1) * limit;
  const query = {};

  if (search) {
    const searchRegex = new RegExp(escapeRegex(search), 'i');

    // Find matching products and categories for text search
    const matchingProducts = await Product.find({ name: searchRegex }).select('_id');
    const matchingCategories = await Category.find({ name: searchRegex }).select('_id');

    query.$or = [
      { title: searchRegex },
      { offerType: searchRegex },
      { product: { $in: matchingProducts.map((p) => p._id) } },
      { category: { $in: matchingCategories.map((c) => c._id) } },
    ];
  }

  const totalOffers = await Offer.countDocuments(query);
  const totalPages = Math.ceil(totalOffers / limit) || 1;

  const offers = await Offer.find(query)
    .populate('product', 'name price offerPrice')
    .populate('category', 'name categoryOffer')
    .sort(getSortObject(sort))
    .skip(skip)
    .limit(limit);

  return {
    offers,
    totalOffers,
    totalPages,
    currentPage: page,
    limit,
    skip,
  };
};

/**
 * Get offer by ID
 */
export const getOfferById = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  return await Offer.findById(id).populate('product').populate('category');
};

/**
 * Create new Offer
 */
export const createOffer = async (offerData) => {
  const {
    title,
    offerType,
    productId,
    categoryId,
    discountPercentage,
    referralRewardAmount,
    startDate,
    expiryDate,
    status,
  } = offerData;

  const cleanProduct =
    offerType === 'Product' &&
    productId &&
    typeof productId === 'string' &&
    productId.trim() &&
    mongoose.Types.ObjectId.isValid(productId.trim())
      ? productId.trim()
      : null;

  const cleanCategory =
    offerType === 'Category' &&
    categoryId &&
    typeof categoryId === 'string' &&
    categoryId.trim() &&
    mongoose.Types.ObjectId.isValid(categoryId.trim())
      ? categoryId.trim()
      : null;

  let cleanStart = null;
  if (startDate && typeof startDate === 'string' && startDate.trim()) {
    const sDate = new Date(startDate);
    if (!isNaN(sDate.getTime())) {
      sDate.setHours(0, 0, 0, 0);
      cleanStart = sDate;
    }
  }

  let cleanExpiry = null;
  if (expiryDate && typeof expiryDate === 'string' && expiryDate.trim()) {
    const eDate = new Date(expiryDate);
    if (!isNaN(eDate.getTime())) {
      eDate.setHours(23, 59, 59, 999);
      cleanExpiry = eDate;
    }
  }

  const rewardAmt = offerType === 'Referral' ? parseFloat(referralRewardAmount) || 100 : 100;
  const discountPct = offerType === 'Referral' ? 0 : parseFloat(discountPercentage) || 0;

  const newOffer = new Offer({
    title: title.trim(),
    offerType,
    product: cleanProduct,
    category: cleanCategory,
    discountPercentage: discountPct,
    referralRewardAmount: rewardAmt,
    startDate: cleanStart,
    expiryDate: cleanExpiry,
    isListed: status === 'active',
    isDeleted: false,
  });

  await newOffer.save();
  await syncAllProductOffers();
  return newOffer;
};

/**
 * Update existing Offer
 */
export const updateOffer = async (id, offerData) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const offer = await Offer.findOne({ _id: id });
  if (!offer) return null;

  const {
    title,
    offerType,
    productId,
    categoryId,
    discountPercentage,
    referralRewardAmount,
    startDate,
    expiryDate,
    status,
  } = offerData;

  const cleanProduct =
    offerType === 'Product' &&
    productId &&
    typeof productId === 'string' &&
    productId.trim() &&
    mongoose.Types.ObjectId.isValid(productId.trim())
      ? productId.trim()
      : null;

  const cleanCategory =
    offerType === 'Category' &&
    categoryId &&
    typeof categoryId === 'string' &&
    categoryId.trim() &&
    mongoose.Types.ObjectId.isValid(categoryId.trim())
      ? categoryId.trim()
      : null;

  let cleanStart = null;
  if (startDate && typeof startDate === 'string' && startDate.trim()) {
    const sDate = new Date(startDate);
    if (!isNaN(sDate.getTime())) {
      sDate.setHours(0, 0, 0, 0);
      cleanStart = sDate;
    }
  }

  let cleanExpiry = null;
  if (expiryDate && typeof expiryDate === 'string' && expiryDate.trim()) {
    const eDate = new Date(expiryDate);
    if (!isNaN(eDate.getTime())) {
      eDate.setHours(23, 59, 59, 999);
      cleanExpiry = eDate;
    }
  }

  const rewardAmt = offerType === 'Referral' ? parseFloat(referralRewardAmount) || 100 : 100;
  const discountPct = offerType === 'Referral' ? 0 : parseFloat(discountPercentage) || 0;

  offer.title = title.trim();
  offer.offerType = offerType;
  offer.product = cleanProduct;
  offer.category = cleanCategory;
  offer.discountPercentage = discountPct;
  offer.referralRewardAmount = rewardAmt;
  offer.startDate = cleanStart;
  offer.expiryDate = cleanExpiry;
  offer.isListed = status === 'active';

  await offer.save();
  await syncAllProductOffers();
  return offer;
};

/**
 * Soft delete offer (isDeleted = true, isListed = false)
 */
export const softDeleteOffer = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const offer = await Offer.findByIdAndUpdate(
    id,
    { $set: { isDeleted: true, isListed: false } },
    { returnDocument: 'after' }
  );
  await syncAllProductOffers();
  return offer;
};

/**
 * Restore soft-deleted offer (isDeleted = false, isListed = true)
 */
export const restoreOffer = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const offer = await Offer.findByIdAndUpdate(
    id,
    { $set: { isDeleted: false, isListed: true } },
    { returnDocument: 'after' }
  );
  await syncAllProductOffers();
  return offer;
};

// Legacy fallback functions for direct product/category updates
export const updateProductOffer = async (productId, offerPercentage) => {
  const percent = parseFloat(offerPercentage);
  if (isNaN(percent) || percent < 0 || percent > 100) {
    throw new AppError('Offer percentage must be a number between 0 and 100.', 400);
  }

  const product = await Product.findById(productId).populate('category');
  if (!product || product.isDeleted) {
    throw new AppError('Product not found.', 404);
  }

  product.productOffer = percent;
  await product.save();
  await syncProductOfferPrice(product);
  return product;
};

export const updateCategoryOffer = async (categoryId, offerPercentage) => {
  const percent = parseFloat(offerPercentage);
  if (isNaN(percent) || percent < 0 || percent > 100) {
    throw new AppError('Offer percentage must be a number between 0 and 100.', 400);
  }

  const category = await Category.findById(categoryId);
  if (!category || category.isDeleted) {
    throw new AppError('Category not found.', 404);
  }

  category.categoryOffer = percent;
  await category.save();

  await syncAllProductOffers();
  return category;
};

export const removeProductOffer = async (productId) => {
  return updateProductOffer(productId, 0);
};

export const removeCategoryOffer = async (categoryId) => {
  return updateCategoryOffer(categoryId, 0);
};
