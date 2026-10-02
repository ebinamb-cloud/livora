import Order from '../../models/Order.js';
import Product from '../../models/Product.js';
import Category from '../../models/Category.js';

/**
 * Aggregates sales chart data for Admin Dashboard.
 * Filter Types: 'daily', 'weekly', 'monthly', 'yearly'
 */
export const getSalesChartData = async (
  filterType = 'daily',
  customStartDate = null,
  customEndDate = null
) => {
  let start = null;
  let end = null;

  if (customStartDate && customEndDate) {
    const sDate = new Date(customStartDate);
    const eDate = new Date(customEndDate);
    if (!isNaN(sDate.getTime()) && !isNaN(eDate.getTime())) {
      start = sDate;
      end = eDate;
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
    }
  }

  const now = new Date();

  if (filterType === 'yearly') {
    if (!start || !end) {
      const earliestOrder = await Order.findOne({ orderStatus: { $ne: 'Cancelled' } })
        .sort({ createdAt: 1 })
        .select('createdAt');
      const minYear = earliestOrder ? earliestOrder.createdAt.getFullYear() : now.getFullYear() - 3;
      const currentYear = now.getFullYear();
      const startYear = Math.min(minYear, currentYear - 3);

      start = new Date(startYear, 0, 1, 0, 0, 0, 0);
      end = new Date(currentYear, 11, 31, 23, 59, 59, 999);
    }

    const salesData = await Order.aggregate([
      {
        $match: {
          createdAt: { $gte: start, $lte: end },
          orderStatus: { $ne: 'Cancelled' },
          paymentStatus: { $ne: 'Failed' },
        },
      },
      {
        $group: {
          _id: { $year: '$createdAt' },
          totalSales: { $sum: '$totalAmount' },
          totalOrders: { $sum: 1 },
        },
      },
    ]);

    const salesMap = {};
    const ordersMap = {};
    salesData.forEach((item) => {
      salesMap[item._id] = item.totalSales || 0;
      ordersMap[item._id] = item.totalOrders || 0;
    });

    const labels = [];
    const sales = [];
    const orders = [];

    const startYr = start.getFullYear();
    const endYr = end.getFullYear();

    for (let y = startYr; y <= endYr; y++) {
      labels.push(String(y));
      sales.push(salesMap[y] || 0);
      orders.push(ordersMap[y] || 0);
    }

    return { labels, sales, orders };
  }

  if (filterType === 'daily') {
    if (!start || !end) {
      end = new Date(now);
      end.setHours(23, 59, 59, 999);
      start = new Date(now);
      start.setDate(start.getDate() - 6);
      start.setHours(0, 0, 0, 0);
    }

    const salesData = await Order.aggregate([
      {
        $match: {
          createdAt: { $gte: start, $lte: end },
          orderStatus: { $ne: 'Cancelled' },
          paymentStatus: { $ne: 'Failed' },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          totalSales: { $sum: '$totalAmount' },
          totalOrders: { $sum: 1 },
        },
      },
    ]);

    const salesMap = {};
    const ordersMap = {};
    salesData.forEach((item) => {
      salesMap[item._id] = item.totalSales || 0;
      ordersMap[item._id] = item.totalOrders || 0;
    });

    const labels = [];
    const sales = [];
    const orders = [];

    const curr = new Date(start);
    while (curr <= end) {
      const year = curr.getFullYear();
      const month = String(curr.getMonth() + 1).padStart(2, '0');
      const day = String(curr.getDate()).padStart(2, '0');
      const dateStr = `${year}-${month}-${day}`;

      labels.push(dateStr);
      sales.push(salesMap[dateStr] || 0);
      orders.push(ordersMap[dateStr] || 0);

      curr.setDate(curr.getDate() + 1);
    }

    return { labels, sales, orders };
  }

  if (filterType === 'weekly') {
    if (!start || !end) {
      end = new Date(now);
      end.setHours(23, 59, 59, 999);
      start = new Date(now);
      start.setDate(start.getDate() - 28);
      start.setHours(0, 0, 0, 0);
    }

    const salesData = await Order.aggregate([
      {
        $match: {
          createdAt: { $gte: start, $lte: end },
          orderStatus: { $ne: 'Cancelled' },
          paymentStatus: { $ne: 'Failed' },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-W%V', date: '$createdAt' } },
          totalSales: { $sum: '$totalAmount' },
          totalOrders: { $sum: 1 },
        },
      },
    ]);

    const salesMap = {};
    const ordersMap = {};
    salesData.forEach((item) => {
      salesMap[item._id] = item.totalSales || 0;
      ordersMap[item._id] = item.totalOrders || 0;
    });

    const labels =
      salesData.length > 0 ? salesData.map((s) => s._id) : ['Week 1', 'Week 2', 'Week 3', 'Week 4'];
    const sales = salesData.length > 0 ? salesData.map((s) => s.totalSales) : [0, 0, 0, 0];
    const orders = salesData.length > 0 ? salesData.map((s) => s.totalOrders) : [0, 0, 0, 0];

    return { labels, sales, orders };
  }

  // DEFAULT: 'monthly'
  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  if (!start || !end) {
    const targetYear = now.getFullYear();
    start = new Date(targetYear, 0, 1, 0, 0, 0, 0);
    end = new Date(targetYear, 11, 31, 23, 59, 59, 999);
  }

  const salesData = await Order.aggregate([
    {
      $match: {
        createdAt: { $gte: start, $lte: end },
        orderStatus: { $ne: 'Cancelled' },
        paymentStatus: { $ne: 'Failed' },
      },
    },
    {
      $group: {
        _id: { $month: '$createdAt' },
        totalSales: { $sum: '$totalAmount' },
        totalOrders: { $sum: 1 },
      },
    },
  ]);

  const salesMap = {};
  const ordersMap = {};
  salesData.forEach((item) => {
    salesMap[item._id] = item.totalSales || 0;
    ordersMap[item._id] = item.totalOrders || 0;
  });

  const labels = [];
  const sales = [];
  const orders = [];

  for (let m = 1; m <= 12; m++) {
    labels.push(monthNames[m - 1]);
    sales.push(salesMap[m] || 0);
    orders.push(ordersMap[m] || 0);
  }

  return { labels, sales, orders };
};

/**
 * Top 10 Best Selling Products based on completed/non-cancelled order quantities
 */
export const getTopBestSellingProducts = async (limit = 10) => {
  const topProducts = await Order.aggregate([
    { $match: { orderStatus: { $ne: 'Cancelled' }, paymentStatus: { $ne: 'Failed' } } },
    { $unwind: '$items' },
    { $match: { 'items.status': { $ne: 'Cancelled' } } },
    {
      $group: {
        _id: '$items.product',
        productName: { $first: '$items.productName' },
        productImage: { $first: '$items.productImage' },
        totalSold: { $sum: '$items.quantity' },
        totalRevenue: { $sum: '$items.itemTotal' },
      },
    },
    { $sort: { totalSold: -1 } },
    { $limit: limit },
    {
      $lookup: {
        from: 'products',
        localField: '_id',
        foreignField: '_id',
        as: 'productDetails',
      },
    },
    {
      $unwind: { path: '$productDetails', preserveNullAndEmptyArrays: true },
    },
  ]);

  return topProducts.map((p) => ({
    productId: p._id,
    name: p.productName || (p.productDetails ? p.productDetails.name : 'Unknown Product'),
    image: p.productImage || p.productDetails?.images?.[0]?.url || '',
    price: p.productDetails?.price || 0,
    totalSold: p.totalSold,
    totalRevenue: p.totalRevenue,
  }));
};

/**
 * Top 10 Best Selling Categories based on completed/non-cancelled order product quantities
 */
export const getTopBestSellingCategories = async (limit = 10) => {
  const topCategories = await Order.aggregate([
    { $match: { orderStatus: { $ne: 'Cancelled' }, paymentStatus: { $ne: 'Failed' } } },
    { $unwind: '$items' },
    { $match: { 'items.status': { $ne: 'Cancelled' } } },
    {
      $lookup: {
        from: 'products',
        localField: 'items.product',
        foreignField: '_id',
        as: 'productInfo',
      },
    },
    { $unwind: '$productInfo' },
    {
      $lookup: {
        from: 'categories',
        localField: 'productInfo.category',
        foreignField: '_id',
        as: 'categoryInfo',
      },
    },
    { $unwind: '$categoryInfo' },
    {
      $group: {
        _id: '$categoryInfo._id',
        categoryName: { $first: '$categoryInfo.name' },
        categoryImage: { $first: '$categoryInfo.image' },
        totalSold: { $sum: '$items.quantity' },
        totalRevenue: { $sum: '$items.itemTotal' },
      },
    },
    { $sort: { totalSold: -1 } },
    { $limit: limit },
  ]);

  return topCategories.map((c) => ({
    categoryId: c._id,
    name: c.categoryName,
    image: c.categoryImage,
    totalSold: c.totalSold,
    totalRevenue: c.totalRevenue,
  }));
};
