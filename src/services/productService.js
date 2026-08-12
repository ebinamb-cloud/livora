/**
 * Product Service — Encapsulates database operations for Products.
 */

const Product  = require('../models/Product');
const Category = require('../models/Category');
const mongoose = require('mongoose');

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

function getSortObject(sortKey) {
  switch (sortKey) {
    case 'oldest':    return { createdAt: 1 };
    case 'name_asc':  return { name: 1 };
    case 'name_desc': return { name: -1 };
    case 'listed':    return { isListed: -1, createdAt: -1 };
    case 'unlisted':  return { isListed: 1, createdAt: -1 };
    case 'newest':
    default:          return { createdAt: -1 };
  }
}

/**
 * Fetch paginated & filtered products.
 */
exports.getProducts = async ({ search = '', sort = 'newest', showDeleted = false, page = 1, limit = 5 }) => {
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
exports.getProductById = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  return await Product.findOne({ _id: id }).populate('category');
};

/**
 * Create a new product.
 */
exports.createProduct = async (productData) => {
  const newProduct = new Product(productData);
  return await newProduct.save();
};

/**
 * Update an existing product by ID.
 */
exports.updateProduct = async (id, updateFields) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const product = await Product.findOne({ _id: id, isDeleted: false });
  if (!product) return null;

  Object.keys(updateFields).forEach(key => {
    product[key] = updateFields[key];
  });

  return await product.save();
};

/**
 * Check for duplicate variant combinations in an array of variant rows.
 * Returns true if any duplicate exists.
 * @param {Array} variantRows - Array of objects with color, fabric, size.
 */
exports.hasDuplicateVariantRows = (variantRows) => {
  const seen = new Set();
  for (const row of variantRows) {
    const key = `${row.color?.trim().toLowerCase() || ''}|${row.fabric?.trim().toLowerCase() || ''}|${row.size?.trim().toLowerCase() || ''}`;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
};
  /**
   * Check for duplicate variant combinations in an array of variant rows.
   * Returns true if any duplicate exists.
   * @param {Array} variantRows - Array of objects with color, fabric, size.
   */
  exports.hasDuplicateVariantRows = (variantRows) => {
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
exports.softDeleteProduct = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const product = await Product.findById(id);
  if (!product) return null;

  product.isDeleted = true;
  product.isListed  = false;
  return await product.save();
};

/**
 * Restore a soft-deleted product.
 */
exports.restoreProduct = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const product = await Product.findById(id);
  if (!product) return null;

  product.isDeleted = false;
  product.isListed  = true;
  return await product.save();
};
