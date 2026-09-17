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
        gstCollected: { $sum: '$tax' },
        shippingCollected: { $sum: '$shippingFee' },
        netSales: { $sum: '$totalAmount' }
      }
    }
  ]);

  const summary = summaryAgg[0] || {
    salesCount: 0,
    orderAmount: 0,
    productDiscount: 0,
    couponDiscount: 0,
    gstCollected: 0,
    shippingCollected: 0,
    netSales: 0
  };

  const salesCount = summary.salesCount;
  const orderAmount = summary.orderAmount;
  const productDiscount = summary.productDiscount;
  const couponDiscount = summary.couponDiscount;
  const gstCollected = summary.gstCollected || 0;
  const shippingCollected = summary.shippingCollected || 0;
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
    gstCollected,
    shippingCollected,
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
  const doc = new PDFDocument({ margin: 30, size: 'A4' });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename=sales_report_${reportData.startDate}_to_${reportData.endDate}.pdf`);

  doc.pipe(res);

  // Header
  doc.fontSize(20).fillColor('#4F46E5').text('LIVORA SALES REPORT', { align: 'center' });
  doc.fontSize(9).fillColor('#6B7280').text(`Period: ${reportData.startDate} to ${reportData.endDate} (${reportData.filterType.toUpperCase()})`, { align: 'center' });
  doc.moveDown(1);

  // Key Metrics Box
  doc.fontSize(11).fillColor('#111827').text('Summary Metrics', { underline: true });
  doc.moveDown(0.3);

  doc.fontSize(9).fillColor('#374151')
     .text(`Total Completed Orders: ${reportData.salesCount}`)
     .text(`Gross Order Subtotal: INR ${reportData.orderAmount.toLocaleString('en-IN')}`)
     .text(`Offer Discounts: INR ${reportData.productDiscount.toLocaleString('en-IN')}`)
     .text(`Coupon Deductions: INR ${reportData.couponDiscount.toLocaleString('en-IN')}`)
     .text(`Total Discounts Given: INR ${reportData.totalDiscount.toLocaleString('en-IN')}`)
     .fontSize(10).fillColor('#4F46E5')
     .text(`Net Sales Revenue: INR ${reportData.netSales.toLocaleString('en-IN')}`);

  doc.moveDown(1);
  doc.fontSize(11).fillColor('#111827').text('Order & Item Breakdown Details', { underline: true });
  doc.moveDown(0.5);

  let y = doc.y;

  reportData.orders.forEach((ord) => {
    if (y > 700) {
      doc.addPage();
      y = 40;
    }

    const custName = ord.user ? ord.user.name : (ord.shippingAddress?.fullName || 'Guest');
    doc.fontSize(9).fillColor('#4F46E5').text(`Order #${ord.orderId}`, 40, y);
    doc.fontSize(8).fillColor('#6B7280').text(`Date: ${new Date(ord.createdAt).toLocaleDateString('en-IN')} | Customer: ${custName} | Method: ${ord.paymentMethod} | Coupon: ${ord.couponCode || 'None'} (-INR ${ord.couponDiscount})`, 180, y);
    y += 14;

    // Header line for items
    doc.fontSize(7).fillColor('#374151')
       .text('Product / Variant', 50, y)
       .text('Qty', 220, y)
       .text('Orig Price', 250, y)
       .text('Var Price', 300, y)
       .text('Offer Disc', 350, y)
       .text('Coupon Disc', 410, y)
       .text('Tax (18%)', 470, y)
       .text('Final Total', 520, y, { align: 'right', width: 40 });
    y += 10;
    doc.moveTo(50, y).lineTo(560, y).strokeColor('#E5E7EB').stroke();
    y += 4;

    (ord.items || []).forEach(item => {
      if (y > 720) {
        doc.addPage();
        y = 40;
      }
      const vStr = [item.color, item.size, item.fabric].filter(Boolean).join('/');
      const pName = `${item.productName}${vStr ? ' (' + vStr + ')' : ''}`;
      const origP = item.originalPrice || item.price || 0;
      const varP = item.variantPrice || item.price || 0;
      const offerD = item.appliedOfferDiscount || (origP - item.offerPrice) || 0;

      doc.fontSize(7).fillColor('#4B5563')
         .text(pName, 50, y, { width: 165 })
         .text(String(item.quantity), 220, y)
         .text(`INR ${origP}`, 250, y)
         .text(`INR ${varP}`, 300, y)
         .text(`INR ${offerD}`, 350, y)
         .text(`INR ${ord.couponDiscount || 0}`, 410, y)
         .text(`INR ${ord.tax || 0}`, 470, y)
         .text(`INR ${item.itemTotal}`, 520, y, { align: 'right', width: 40 });
      y += 12;
    });

    doc.fontSize(8).fillColor('#111827')
       .text(`Subtotal: INR ${ord.subtotal} | Offer Disc: -INR ${ord.discount} | Coupon Disc: -INR ${ord.couponDiscount} | Tax: INR ${ord.tax || 0} | Shipping: INR ${ord.shippingFee || 0} | Final: INR ${ord.totalAmount}`, 50, y);
    y += 16;
    doc.moveTo(40, y).lineTo(560, y).strokeColor('#D1D5DB').stroke();
    y += 10;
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
  csvContent += `Order Subtotal,${reportData.orderAmount}\n`;
  csvContent += `Product Offer Discount,${reportData.productDiscount}\n`;
  csvContent += `Coupon Discount,${reportData.couponDiscount}\n`;
  csvContent += `Total Discount,${reportData.totalDiscount}\n`;
  csvContent += `Net Sales Revenue,${reportData.netSales}\n\n`;

  csvContent += 'DETAILED ORDER ITEM BREAKDOWN\n';
  csvContent += 'Order ID,Date,Customer Name,Customer Email,Product Name,Variant,Quantity,Original Price,Variant Price,Product Offer Disc,Category Offer Disc,Applied Offer Disc,Coupon Code,Coupon Discount,Order Subtotal,Tax (18%),Shipping,Final Order Amount\n';

  reportData.orders.forEach((ord) => {
    const custName = `"${(ord.user?.name || ord.shippingAddress?.fullName || '').replace(/"/g, '""')}"`;
    const custEmail = `"${(ord.user?.email || '').replace(/"/g, '""')}"`;
    const dateStr = new Date(ord.createdAt).toLocaleDateString('en-IN');
    const cCode = `"${(ord.couponCode || '').replace(/"/g, '""')}"`;

    (ord.items || []).forEach(item => {
      const pName = `"${(item.productName || '').replace(/"/g, '""')}"`;
      const vStr = `"${[item.color, item.size, item.fabric].filter(Boolean).join(' / ')}"`;
      const origP = item.originalPrice || item.price || 0;
      const varP = item.variantPrice || item.price || 0;
      const prodOff = item.productOfferDiscount || 0;
      const catOff = item.categoryOfferDiscount || 0;
      const appOff = item.appliedOfferDiscount || (varP - item.offerPrice) || 0;

      csvContent += `${ord.orderId},${dateStr},${custName},${custEmail},${pName},${vStr},${item.quantity},${origP},${varP},${prodOff},${catOff},${appOff},${cCode},${ord.couponDiscount},${ord.subtotal},${ord.tax || 0},${ord.shippingFee || 0},${ord.totalAmount}\n`;
    });
  });

  res.send(csvContent);
};
