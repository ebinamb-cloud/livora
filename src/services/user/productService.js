/**
 * Product Service — Encapsulates database operations for Products.
 */

import Product from '../../models/Product.js';
import Category from '../../models/Category.js';
import mongoose from 'mongoose';
import * as offerService from './offerService.js';

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

const SORT_MAP = {
  oldest:    { createdAt: 1 },
  name_asc:  { name: 1 },
  name_desc: { name: -1 },
  listed:    { isListed: -1, createdAt: -1 },
  unlisted:  { isListed: 1, createdAt: -1 },
  newest:    { createdAt: -1 }
};

function getSortObject(sortKey) {
  return SORT_MAP[sortKey] || SORT_MAP.newest;
}

/**
 * Fetch paginated & filtered products.
 */
export const getProducts = async ({ search = '', sort = 'newest', showDeleted = false, page = 1, limit = 5 }) => {
  const skip = (page - 1) * limit;
  const query = {};

  if (search) {
    const searchRegex = new RegExp(escapeRegex(search), 'i');
    const matchingCategories = await Category.find({
      name: searchRegex,
      isDeleted: false
    }).select('_id');

    const categoryIds = matchingCategories.map(c => c._id);
    query.$or = [
      { name: searchRegex },
      { brand: searchRegex },
      { category: { $in: categoryIds } }
    ];
  }

  const totalProducts = await Product.countDocuments(query);
  const totalPages    = Math.ceil(totalProducts / limit) || 1;

  const products = await Product.find(query)
    .populate('category', 'name')
    .sort(getSortObject(sort))
    .skip(skip)
    .limit(limit);

  return {
    products,
    totalProducts,
    totalPages,
    currentPage: page,
    limit,
    skip
  };
};

/**
 * Fetch a single product by ID.
 */
export const getProductById = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  return await Product.findOne({ _id: id }).populate('category');
};

/**
 * Create a new product.
 */
export const createProduct = async (productData) => {
  const newProduct = new Product(productData);
  await newProduct.save();
  await offerService.syncProductOfferPrice(newProduct);
  return newProduct;
};

/**
 * Update an existing product by ID.
 */
export const updateProduct = async (id, updateFields) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const product = await Product.findOne({ _id: id, isDeleted: false });
  if (!product) return null;

  Object.keys(updateFields).forEach(key => {
    product[key] = updateFields[key];
  });

  await product.save();
  await offerService.syncProductOfferPrice(product);
  return product;
};

/**
 * Check for duplicate variant combinations in an array of variant rows.
 * Returns true if any duplicate exists.
 * @param {Array} variantRows - Array of objects with color, fabric, size.
 */
export const hasDuplicateVariantRows = (variantRows) => {
  const seen = new Set();
  for (const row of variantRows) {
    const key = `${row.color?.trim().toLowerCase() || ''}|${row.fabric?.trim().toLowerCase() || ''}|${row.size?.trim().toLowerCase() || ''}`;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
};

/**
 * Soft delete a product.
 */
export const softDeleteProduct = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  return await Product.findByIdAndUpdate(
    id,
    { $set: { isDeleted: true, isListed: false } },
    // { new: true }
    { returnDocument: 'after' }
  );
};

/**
 * Restore a soft-deleted product.
 */
export const restoreProduct = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  return await Product.findByIdAndUpdate(
    id,
    { $set: { isDeleted: false, isListed: true } },
    // { new: true }
    { returnDocument: 'after' }
  );
};



