import Product from '../../models/Product.js';
import Category from '../../models/Category.js';
import AppError from '../../utils/AppError.js';
import { LOW_STOCK_LIMIT } from '../../constants/orderStatus.js';
import mongoose from 'mongoose';

const escapeRegex = (string) => string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

/**
 * Fetch paginated & filtered inventory items
 */
export const getInventory = async ({
  search = '',
  stockStatus = 'all',
  category = 'all',
  sort = 'newest',
  page = 1,
  limit = 10,
}) => {
  const ALLOWED_SORTS = ['newest', 'oldest', 'name_asc', 'name_desc', 'stock_asc', 'stock_desc'];
  const validSort = ALLOWED_SORTS.includes(sort) ? sort : 'newest';

  const query = { isDeleted: false };

  if (category && category !== 'all' && mongoose.Types.ObjectId.isValid(category)) {
    query.category = category;
  }

  if (search && search.trim().length > 0) {
    const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');

    // Find matching categories by name
    const matchingCategories = await Category.find({ name: searchRegex, isDeleted: false }).select(
      '_id'
    );
    const catIds = matchingCategories.map((c) => c._id);

    query.$or = [
      { name: searchRegex },
      { brand: searchRegex },
      { category: { $in: catIds } },
      { 'variantRows.color': searchRegex },
      { 'variantRows.size': searchRegex },
      { 'variantRows.fabric': searchRegex },
    ];
  }

  const products = await Product.find(query).populate('category', 'name').sort({ createdAt: -1 });

  // Flatten product variants / product-level stocks
  let inventoryRows = [];

  products.forEach((product) => {
    const catName = product.category ? product.category.name : 'Uncategorized';
    let imgUrl = '';
    if (product.images && product.images.length > 0 && product.images[0].url) {
      imgUrl = product.images[0].url;
    }

    const createdAt = product.createdAt || new Date(0);

    if (product.variantRows && product.variantRows.length > 0) {
      product.variantRows.forEach((row, idx) => {
        const stock = typeof row.stock === 'number' ? row.stock : 0;
        let badge = 'In Stock';
        if (stock === 0) badge = 'Out of Stock';
        else if (stock <= LOW_STOCK_LIMIT) badge = 'Low Stock';

        inventoryRows.push({
          productId: product._id,
          productName: product.name,
          productImage: imgUrl,
          categoryName: catName,
          color: row.color || '-',
          size: row.size || '-',
          fabric: row.fabric || '-',
          stock,
          status: row.status || (stock > 0 ? 'Active' : 'Out of Stock'),
          badge,
          isVariant: true,
          variantIndex: idx,
          createdAt,
        });
      });
    } else {
      const stock = typeof product.stock === 'number' ? product.stock : 0;
      let badge = 'In Stock';
      if (stock === 0) badge = 'Out of Stock';
      else if (stock <= LOW_STOCK_LIMIT) badge = 'Low Stock';

      inventoryRows.push({
        productId: product._id,
        productName: product.name,
        productImage: imgUrl,
        categoryName: catName,
        color: '-',
        size: '-',
        fabric: '-',
        stock,
        status: product.isListed && stock > 0 ? 'Active' : 'Out of Stock',
        badge,
        isVariant: false,
        variantIndex: -1,
        createdAt,
      });
    }
  });

  // Filter by stockStatus
  if (stockStatus && stockStatus !== 'all') {
    inventoryRows = inventoryRows.filter((item) => {
      if (stockStatus === 'in_stock') return item.stock > LOW_STOCK_LIMIT;
      if (stockStatus === 'low_stock') return item.stock > 0 && item.stock <= LOW_STOCK_LIMIT;
      if (stockStatus === 'out_of_stock') return item.stock === 0;
      return true;
    });
  }

  // Sorting
  inventoryRows.sort((a, b) => {
    if (validSort === 'name_asc') return a.productName.localeCompare(b.productName);
    if (validSort === 'name_desc') return b.productName.localeCompare(a.productName);
    if (validSort === 'stock_asc') return a.stock - b.stock;
    if (validSort === 'stock_desc') return b.stock - a.stock;
    if (validSort === 'oldest') return new Date(a.createdAt) - new Date(b.createdAt);
    // Default newest
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  const totalItems = inventoryRows.length;
  const totalPages = Math.ceil(totalItems / limit) || 1;
  const skip = (page - 1) * limit;
  const paginatedRows = inventoryRows.slice(skip, skip + limit);

  const categories = await Category.find({ isDeleted: false }).select('name').sort({ name: 1 });

  return {
    inventory: paginatedRows,
    totalItems,
    totalPages,
    currentPage: page,
    limit,
    categories,
    sort: validSort,
  };
};

/**
 * Update stock for a specific variant or product
 */
export const updateVariantStock = async ({ productId, color, size, fabric, newStock }) => {
  if (!mongoose.Types.ObjectId.isValid(productId)) {
    throw new AppError('Invalid Product ID.', 400);
  }

  const stockNum = parseInt(newStock, 10);
  if (isNaN(stockNum) || stockNum < 0) {
    throw new AppError('Stock quantity must be a valid non-negative integer.', 400);
  }

  const product = await Product.findOne({ _id: productId, isDeleted: false });
  if (!product) {
    throw new AppError('Product not found.', 404);
  }

  const targetColor = (color || '').trim();
  const targetSize = (size || '').trim();
  const targetFabric = (fabric || '').trim();

  let variantFound = false;

  if (
    product.variantRows &&
    product.variantRows.length > 0 &&
    targetColor &&
    targetSize &&
    targetFabric
  ) {
    const match = product.variantRows.find(
      (v) =>
        (v.color || '').trim() === targetColor &&
        (v.size || '').trim() === targetSize &&
        (v.fabric || '').trim() === targetFabric
    );

    if (match) {
      match.stock = stockNum;
      match.status = stockNum > 0 ? 'Active' : 'Out of Stock';
      variantFound = true;
    }
  }

  if (!variantFound && product.colorVariants && product.colorVariants.length > 0) {
    for (const group of product.colorVariants) {
      if (
        (group.color || '').trim() === targetColor &&
        (group.fabric || '').trim() === targetFabric
      ) {
        for (const sizeEntry of group.sizes) {
          if ((sizeEntry.size || '').trim() === targetSize) {
            sizeEntry.stock = stockNum;
            sizeEntry.status = stockNum > 0 ? 'Active' : 'Out of Stock';
            variantFound = true;
            break;
          }
        }
      }
      if (variantFound) break;
    }
  }

  if (!variantFound) {
    product.stock = stockNum;
  }

  await product.save();
  return product;
};
