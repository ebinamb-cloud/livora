const Order = require('../models/Order');
const AppError = require('../utils/AppError');
const PDFDocument = require('pdfkit');

/**
 * Get Sales Report Data using MongoDB Aggregations / Queries with database pagination
 */
exports.getSalesReportData = async ({ filterType = 'daily', startDate = null, endDate = null, page = 1, limit = 10, isExport = false }) => {
  let start = new Date();
  let end = new Date();

  if (startDate && endDate) {
    const sDate = new Date(startDate);
    const eDate = new Date(endDate);
    if (!isNaN(sDate.getTime()) && !isNaN(eDate.getTime())) {
      start = sDate;
      end = eDate;
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
      if (filterType !== 'custom' && !filterType) {
        filterType = 'custom';
      }
    }
  } else if (filterType === 'daily') {
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
  } else if (filterType === 'weekly') {
    start = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
  } else if (filterType === 'yearly') {
    start = new Date(new Date().getFullYear(), 0, 1, 0, 0, 0, 0);
    end = new Date(new Date().getFullYear(), 11, 31, 23, 59, 59, 999);
  } else if (filterType === 'custom') {
    if (!startDate || !endDate) {
      throw new AppError('Both start date and end date are required for custom report.', 400);
    }
    start = new Date(startDate);
    end = new Date(endDate);
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new AppError('Invalid start date or end date format.', 400);
    }
    if (start > end) {
      throw new AppError('Start date cannot be after end date.', 400);
    }
  }

  const query = {
    createdAt: { $gte: start, $lte: end },
    orderStatus: { $ne: 'Cancelled' }
  };

  // Aggregated Summary Metrics across all matching orders
  const summaryAgg = await Order.aggregate([
    { $match: query },
    {
      $group: {
        _id: null,
        salesCount: { $sum: 1 },
        orderAmount: { $sum: '$subtotal' },
        productDiscount: { $sum: '$discount' },
        couponDiscount: { $sum: '$couponDiscount' },
        netSales: { $sum: '$totalAmount' }
      }
    }
  ]);

  const summary = summaryAgg[0] || {
    salesCount: 0,
    orderAmount: 0,
    productDiscount: 0,
    couponDiscount: 0,
    netSales: 0
  };

  const salesCount = summary.salesCount;
  const orderAmount = summary.orderAmount;
  const productDiscount = summary.productDiscount;
  const couponDiscount = summary.couponDiscount;
  const totalDiscount = productDiscount + couponDiscount;
  const netSales = summary.netSales;

  // Pagination parameters
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 10);
  const skip = (pageNum - 1) * limitNum;
  const totalPages = Math.ceil(salesCount / limitNum) || 1;

  let ordersQuery = Order.find(query)
    .populate('user', 'name email')
    .sort({ createdAt: -1 });

  if (!isExport) {
    ordersQuery = ordersQuery.skip(skip).limit(limitNum);
  }

  const orders = await ordersQuery;

  const formatDateStr = (d) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  return {
    filterType,
    startDate: formatDateStr(start),
    endDate: formatDateStr(end),
    salesCount,
    orderAmount,
    productDiscount,
    couponDiscount,
    totalDiscount,
    netSales,
    orders,
    currentPage: pageNum,
    totalPages,
    totalCount: salesCount,
    limit: limitNum
  };
};

/**
 * Generate Sales Report PDF
 */
exports.generateSalesReportPdf = (reportData, res) => {
  const doc = new PDFDocument({ margin: 40 });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename=sales_report_${reportData.startDate}_to_${reportData.endDate}.pdf`);

  doc.pipe(res);

  // Header
  doc.fontSize(22).fillColor('#4F46E5').text('LIVORA SALES REPORT', { align: 'center' });
  doc.fontSize(10).fillColor('#6B7280').text(`Period: ${reportData.startDate} to ${reportData.endDate} (${reportData.filterType.toUpperCase()})`, { align: 'center' });
  doc.moveDown(1.5);

  // Key Metrics Box
  doc.fontSize(12).fillColor('#111827').text('Summary Metrics', { underline: true });
  doc.moveDown(0.5);

  doc.fontSize(10).fillColor('#374151')
     .text(`Total Completed Orders: ${reportData.salesCount}`)
     .text(`Gross Order Amount: INR ${reportData.orderAmount.toLocaleString('en-IN')}`)
     .text(`Product Discounts: INR ${reportData.productDiscount.toLocaleString('en-IN')}`)
     .text(`Coupon Deductions: INR ${reportData.couponDiscount.toLocaleString('en-IN')}`)
     .text(`Total Discounts Given: INR ${reportData.totalDiscount.toLocaleString('en-IN')}`)
     .fontSize(11).fillColor('#4F46E5')
     .text(`Net Sales Revenue: INR ${reportData.netSales.toLocaleString('en-IN')}`);

  doc.moveDown(1.5);
  doc.fontSize(12).fillColor('#111827').text('Order Details', { underline: true });
  doc.moveDown(0.5);

  // Table Header
  let y = doc.y;
  doc.fontSize(9).fillColor('#111827')
     .text('Order ID', 40, y)
     .text('Date', 140, y)
     .text('Customer', 210, y)
     .text('Payment', 320, y)
     .text('Status', 400, y)
     .text('Amount', 480, y, { align: 'right', width: 70 });

  doc.moveTo(40, y + 15).lineTo(550, y + 15).strokeColor('#D1D5DB').stroke();
  y += 22;

  reportData.orders.forEach((ord) => {
    if (y > 720) {
      doc.addPage();
      y = 40;
    }
    const custName = ord.user ? ord.user.name : (ord.shippingAddress?.fullName || 'Guest');
    doc.fontSize(8).fillColor('#374151')
       .text(ord.orderId, 40, y)
       .text(new Date(ord.createdAt).toLocaleDateString('en-IN'), 140, y)
       .text(custName, 210, y, { width: 100 })
       .text(ord.paymentMethod, 320, y)
       .text(ord.orderStatus, 400, y)
       .text(`INR ${ord.totalAmount.toLocaleString('en-IN')}`, 480, y, { align: 'right', width: 70 });
    y += 18;
  });

  doc.end();
};

/**
 * Generate Sales Report Excel/CSV
 */
exports.generateSalesReportExcel = (reportData, res) => {
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=sales_report_${reportData.startDate}_to_${reportData.endDate}.csv`);

  let csvContent = 'LIVORA SALES REPORT\n';
  csvContent += `Period,${reportData.startDate} to ${reportData.endDate}\n`;
  csvContent += `Filter Type,${reportData.filterType}\n\n`;

  csvContent += 'SUMMARY METRICS\n';
  csvContent += `Completed Sales Count,${reportData.salesCount}\n`;
  csvContent += `Order Amount,${reportData.orderAmount}\n`;
  csvContent += `Product Discount,${reportData.productDiscount}\n`;
  csvContent += `Coupon Discount,${reportData.couponDiscount}\n`;
  csvContent += `Total Discount,${reportData.totalDiscount}\n`;
  csvContent += `Net Sales,${reportData.netSales}\n\n`;

  csvContent += 'ORDER DETAILS\n';
  csvContent += 'Order ID,Date,Customer Name,Customer Email,Payment Method,Payment Status,Order Status,Subtotal,Product Discount,Coupon Discount,Tax,Shipping,Net Amount\n';

  reportData.orders.forEach((ord) => {
    const custName = `"${(ord.user?.name || ord.shippingAddress?.fullName || '').replace(/"/g, '""')}"`;
    const custEmail = `"${(ord.user?.email || '').replace(/"/g, '""')}"`;
    const dateStr = new Date(ord.createdAt).toLocaleDateString('en-IN');

    csvContent += `${ord.orderId},${dateStr},${custName},${custEmail},"${ord.paymentMethod}","${ord.paymentStatus}","${ord.orderStatus}",${ord.subtotal},${ord.discount},${ord.couponDiscount},${ord.tax || 0},${ord.shippingFee || 0},${ord.totalAmount}\n`;
  });

  res.send(csvContent);
};
