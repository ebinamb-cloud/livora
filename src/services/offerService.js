const Product = require('../models/Product');
const Category = require('../models/Category');
const AppError = require('../utils/AppError');

/**
 * Calculates the best offer percentage and effective offer price.
 * Highest applicable offer between product offer and category offer is applied.
 */
function calculateBestOffer(price, productOffer = 0, categoryOffer = 0) {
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
    offerPrice
  };
}

/**
 * Recalculates offer prices for products based on product & category offers.
 */
async function syncProductOfferPrice(product, categoryOfferPercent = null) {
  if (!product) return;

  let cOffer = categoryOfferPercent;
  if (cOffer === null && product.category) {
    if (typeof product.category === 'object' && product.category.categoryOffer !== undefined) {
      cOffer = product.category.categoryOffer || 0;
    } else {
      const cat = await Category.findById(product.category);
      cOffer = cat ? (cat.categoryOffer || 0) : 0;
    }
  }

  const { offerPrice } = calculateBestOffer(product.price, product.productOffer || 0, cOffer || 0);
  product.offerPrice = offerPrice;
  await product.save();
  return product;
}

/**
 * Admin: Update Offer for a specific product
 */
exports.updateProductOffer = async (productId, offerPercentage) => {
  const percent = parseFloat(offerPercentage);
  if (isNaN(percent) || percent < 0 || percent > 100) {
    throw new AppError('Offer percentage must be a number between 0 and 100.', 400);
  }

  const product = await Product.findById(productId).populate('category');
  if (!product || product.isDeleted) {
    throw new AppError('Product not found.', 404);
  }

  product.productOffer = percent;
  await syncProductOfferPrice(product);
  return product;
};

/**
 * Admin: Update Offer for a specific category
 */
exports.updateCategoryOffer = async (categoryId, offerPercentage) => {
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

  // Update offerPrice for all products in this category
  const products = await Product.find({ category: categoryId, isDeleted: false });
  for (const product of products) {
    const { offerPrice } = calculateBestOffer(product.price, product.productOffer || 0, percent);
    product.offerPrice = offerPrice;
    await product.save();
  }

  return category;
};

/**
 * Admin: Remove Product Offer
 */
exports.removeProductOffer = async (productId) => {
  return exports.updateProductOffer(productId, 0);
};

/**
 * Admin: Remove Category Offer
 */
exports.removeCategoryOffer = async (categoryId) => {
  return exports.updateCategoryOffer(categoryId, 0);
};

exports.calculateBestOffer = calculateBestOffer;
exports.syncProductOfferPrice = syncProductOfferPrice;
