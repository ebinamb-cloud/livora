const Order = require('../models/Order');
const Product = require('../models/Product');
const Category = require('../models/Category');

/**
 * Aggregates sales chart data for Admin Dashboard.
 * Filter Types: 'daily', 'weekly', 'monthly', 'yearly'
 */
exports.getSalesChartData = async (filterType = 'monthly') => {
  let groupBy = {};
  let startDate = new Date();

  if (filterType === 'daily') {
    startDate.setDate(startDate.getDate() - 7);
    groupBy = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } };
  } else if (filterType === 'weekly') {
    startDate.setDate(startDate.getDate() - 30);
    groupBy = { $dateToString: { format: '%Y-W%U', date: '$createdAt' } };
  } else if (filterType === 'yearly') {
    startDate.setFullYear(startDate.getFullYear() - 5);
    groupBy = { $dateToString: { format: '%Y', date: '$createdAt' } };
  } else {
    // monthly default
    startDate.setMonth(startDate.getMonth() - 12);
    groupBy = { $dateToString: { format: '%Y-%m', date: '$createdAt' } };
  }

  const salesData = await Order.aggregate([
    {
      $match: {
        createdAt: { $gte: startDate },
        orderStatus: { $ne: 'Cancelled' }
      }
    },
    {
      $group: {
        _id: groupBy,
        totalSales: { $sum: '$totalAmount' },
        totalOrders: { $sum: 1 }
      }
    },
    { $sort: { _id: 1 } }
  ]);

  const labels = salesData.map((item) => item._id);
  const sales = salesData.map((item) => item.totalSales);
  const orders = salesData.map((item) => item.totalOrders);

  return { labels, sales, orders };
};

/**
 * Top 10 Best Selling Products based on completed/non-cancelled order quantities
 */
exports.getTopBestSellingProducts = async (limit = 10) => {
  const topProducts = await Order.aggregate([
    { $match: { orderStatus: { $ne: 'Cancelled' } } },
    { $unwind: '$items' },
    { $match: { 'items.status': { $ne: 'Cancelled' } } },
    {
      $group: {
        _id: '$items.product',
        productName: { $first: '$items.productName' },
        productImage: { $first: '$items.productImage' },
        totalSold: { $sum: '$items.quantity' },
        totalRevenue: { $sum: '$items.itemTotal' }
      }
    },
    { $sort: { totalSold: -1 } },
    { $limit: limit },
    {
      $lookup: {
        from: 'products',
        localField: '_id',
        foreignField: '_id',
        as: 'productDetails'
      }
    },
    {
      $unwind: { path: '$productDetails', preserveNullAndEmptyArrays: true }
    }
  ]);

  return topProducts.map((p) => ({
    productId: p._id,
    name: p.productName || (p.productDetails ? p.productDetails.name : 'Unknown Product'),
    image: p.productImage || (p.productDetails?.images?.[0]?.url || ''),
    price: p.productDetails?.price || 0,
    totalSold: p.totalSold,
    totalRevenue: p.totalRevenue
  }));
};

/**
 * Top 10 Best Selling Categories based on completed/non-cancelled order product quantities
 */
exports.getTopBestSellingCategories = async (limit = 10) => {
  const topCategories = await Order.aggregate([
    { $match: { orderStatus: { $ne: 'Cancelled' } } },
    { $unwind: '$items' },
    { $match: { 'items.status': { $ne: 'Cancelled' } } },
    {
      $lookup: {
        from: 'products',
        localField: 'items.product',
        foreignField: '_id',
        as: 'productInfo'
      }
    },
    { $unwind: '$productInfo' },
    {
      $lookup: {
        from: 'categories',
        localField: 'productInfo.category',
        foreignField: '_id',
        as: 'categoryInfo'
      }
    },
    { $unwind: '$categoryInfo' },
    {
      $group: {
        _id: '$categoryInfo._id',
        categoryName: { $first: '$categoryInfo.name' },
        categoryImage: { $first: '$categoryInfo.image' },
        totalSold: { $sum: '$items.quantity' },
        totalRevenue: { $sum: '$items.itemTotal' }
      }
    },
    { $sort: { totalSold: -1 } },
    { $limit: limit }
  ]);

  return topCategories.map((c) => ({
    categoryId: c._id,
    name: c.categoryName,
    image: c.categoryImage,
    totalSold: c.totalSold,
    totalRevenue: c.totalRevenue
  }));
};
