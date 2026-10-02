import Order from '../../models/Order.js';
import AppError from '../../utils/AppError.js';
import PDFDocument from 'pdfkit';

/**
 * Get Sales Report Data using MongoDB Aggregations / Queries with database pagination
 */
export const getSalesReportData = async ({
  filterType = 'daily',
  startDate = null,
  endDate = null,
  page = 1,
  limit = 5,
  isExport = false,
}) => {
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
    paymentStatus: { $ne: 'Failed' },
  };

  const returnedStatuses = ['Return Approved', 'Pickup Initiated', 'Picked Up', 'Refund Processed'];

  // Aggregated Summary Metrics across all matching orders
  const summaryAgg = await Order.aggregate([
    { $match: query },
    {
      $facet: {
        allOrders: [
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              totalAmount: { $sum: '$totalAmount' },
            },
          },
        ],
        completedOrders: [
          {
            $match: {
              orderStatus: { $nin: ['Cancelled', ...returnedStatuses] },
              paymentStatus: { $ne: 'Refunded' },
            },
          },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              orderAmount: { $sum: '$subtotal' },
              productDiscount: { $sum: '$discount' },
              couponDiscount: { $sum: '$couponDiscount' },
              gstCollected: { $sum: '$tax' },
              shippingCollected: { $sum: '$shippingFee' },
              netSales: { $sum: '$totalAmount' },
            },
          },
        ],
        cancelledOrders: [
          {
            $match: {
              orderStatus: 'Cancelled',
            },
          },
          {
            $project: {
              totalAmount: 1,
              refundAmountSum: { $sum: '$items.refundAmount' },
            },
          },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              totalAmount: {
                $sum: {
                  $cond: [{ $gt: ['$refundAmountSum', 0] }, '$refundAmountSum', '$totalAmount'],
                },
              },
            },
          },
        ],
        returnedOrders: [
          {
            $match: {
              $or: [{ orderStatus: { $in: returnedStatuses } }, { paymentStatus: 'Refunded' }],
            },
          },
          {
            $project: {
              totalAmount: 1,
              refundAmountSum: { $sum: '$items.refundAmount' },
            },
          },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              totalAmount: {
                $sum: {
                  $cond: [{ $gt: ['$refundAmountSum', 0] }, '$refundAmountSum', '$totalAmount'],
                },
              },
            },
          },
        ],
      },
    },
  ]);

  const facetRes = summaryAgg[0] || {};
  const allRes = facetRes.allOrders?.[0] || { count: 0, totalAmount: 0 };
  const compRes = facetRes.completedOrders?.[0] || {
    count: 0,
    orderAmount: 0,
    productDiscount: 0,
    couponDiscount: 0,
    gstCollected: 0,
    shippingCollected: 0,
    netSales: 0,
  };
  const cancRes = facetRes.cancelledOrders?.[0] || { count: 0, totalAmount: 0 };
  const retRes = facetRes.returnedOrders?.[0] || { count: 0, totalAmount: 0 };

  const totalOrdersCount = allRes.count;
  const completedCount = compRes.count;
  const orderAmount = compRes.orderAmount || 0;
  const productDiscount = compRes.productDiscount || 0;
  const couponDiscount = compRes.couponDiscount || 0;
  const gstCollected = compRes.gstCollected || 0;
  const shippingCollected = compRes.shippingCollected || 0;
  const totalDiscount = productDiscount + couponDiscount;
  const netSales = compRes.netSales || 0;

  const cancelledCount = cancRes.count;
  const cancelledAmount = cancRes.totalAmount || 0;

  const returnedCount = retRes.count;
  const returnedAmount = retRes.totalAmount || 0;

  // Pagination parameters
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 10);
  const skip = (pageNum - 1) * limitNum;
  const totalPages = Math.ceil(totalOrdersCount / limitNum) || 1;

  let ordersQuery = Order.find(query).populate('user', 'name email').sort({ createdAt: -1 });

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
    totalOrdersCount,
    completedCount,
    salesCount: completedCount,
    orderAmount,
    productDiscount,
    couponDiscount,
    gstCollected,
    shippingCollected,
    totalDiscount,
    netSales,
    cancelledCount,
    cancelledAmount,
    returnedCount,
    returnedAmount,
    orders,
    currentPage: pageNum,
    totalPages,
    totalCount: totalOrdersCount,
    limit: limitNum,
  };
};

/**
 * Generate Sales Report PDF
 */
export const generateSalesReportPdf = (reportData, res) => {
  const doc = new PDFDocument({ margin: 30, size: 'A4', layout: 'landscape', bufferPages: true });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename=sales_report_${reportData.startDate}_to_${reportData.endDate}.pdf`
  );

  doc.pipe(res);

  // Header
  doc
    .fontSize(18)
    .fillColor('#7C6AD8')
    .font('Helvetica-Bold')
    .text('LIVORA SALES REPORT', { align: 'center' });
  doc
    .fontSize(9)
    .fillColor('#64748B')
    .font('Helvetica')
    .text(
      `Period: ${reportData.startDate} to ${reportData.endDate} (${(reportData.filterType || 'custom').toUpperCase()})`,
      { align: 'center' }
    );
  doc.moveDown(0.4);

  // Divider line
  let y = doc.y;
  doc.moveTo(30, y).lineTo(811.89, y).strokeColor('#E2E8F0').lineWidth(1).stroke();
  y += 10;

  // Summary Metrics Header
  doc.fontSize(11).fillColor('#0F172A').font('Helvetica-Bold').text('SUMMARY METRICS', 30, y);
  y += 16;

  // Helper for drawing Summary Cards
  const drawCard = (x, cardY, width, height, title, valStr, isHighlight = false) => {
    doc
      .rect(x, cardY, width, height)
      .fillAndStroke(isHighlight ? '#EEF2FF' : '#F8FAFC', isHighlight ? '#C7D2FE' : '#E2E8F0');
    doc
      .fontSize(7)
      .fillColor(isHighlight ? '#4338CA' : '#64748B')
      .font('Helvetica-Bold')
      .text(title, x + 6, cardY + 5, { width: width - 12 });
    doc
      .fontSize(9)
      .fillColor(isHighlight ? '#4F46E5' : '#0F172A')
      .font('Helvetica-Bold')
      .text(valStr, x + 6, cardY + 18, { width: width - 12 });
  };

  const cardWidth = 185;
  const cardHeight = 34;
  const gap = 14;

  const fmtCurrency = (num) => Math.round(num || 0).toLocaleString('en-IN');

  // Row 1 Cards
  drawCard(
    30,
    y,
    cardWidth,
    cardHeight,
    'TOTAL FILTERED ORDERS',
    String(reportData.totalOrdersCount || reportData.salesCount || 0)
  );
  drawCard(
    30 + cardWidth + gap,
    y,
    cardWidth,
    cardHeight,
    'COMPLETED ORDERS',
    String(reportData.completedCount || 0)
  );
  drawCard(
    30 + (cardWidth + gap) * 2,
    y,
    cardWidth,
    cardHeight,
    'CANCELLED ORDERS',
    `${reportData.cancelledCount || 0} (Refund: INR ${fmtCurrency(reportData.cancelledAmount)})`
  );
  drawCard(
    30 + (cardWidth + gap) * 3,
    y,
    cardWidth,
    cardHeight,
    'RETURNED ORDERS',
    `${reportData.returnedCount || 0} (Refund: INR ${fmtCurrency(reportData.returnedAmount)})`
  );

  y += cardHeight + 8;

  // Row 2 Cards
  drawCard(
    30,
    y,
    cardWidth,
    cardHeight,
    'GROSS ORDER SUBTOTAL',
    `INR ${fmtCurrency(reportData.orderAmount)}`
  );
  drawCard(
    30 + cardWidth + gap,
    y,
    cardWidth,
    cardHeight,
    'OFFER DISCOUNTS',
    `INR ${fmtCurrency(reportData.productDiscount)}`
  );
  drawCard(
    30 + (cardWidth + gap) * 2,
    y,
    cardWidth,
    cardHeight,
    'COUPON DEDUCTIONS',
    `INR ${fmtCurrency(reportData.couponDiscount)}`
  );
  drawCard(
    30 + (cardWidth + gap) * 3,
    y,
    cardWidth,
    cardHeight,
    'NET COMPLETED SALES',
    `INR ${fmtCurrency(reportData.netSales)}`,
    true
  );

  y += cardHeight + 14;

  // Section Title: Order Breakdown
  doc
    .fontSize(11)
    .fillColor('#0F172A')
    .font('Helvetica-Bold')
    .text('ORDER & ITEM BREAKDOWN DETAILS', 30, y);
  y += 16;

  const returnedStatuses = ['Return Approved', 'Pickup Initiated', 'Picked Up', 'Refund Processed'];

  (reportData.orders || []).forEach((ord) => {
    if (y + 130 > 520) {
      doc.addPage();
      y = 35;
    }

    let statusDisplay = ord.orderStatus || 'Pending';
    let statusBg = '#DBEAFE';
    let statusText = '#1E40AF';
    const stLower = statusDisplay.toLowerCase();
    const isCancelledOrReturned =
      stLower === 'cancelled' ||
      returnedStatuses.some((s) => s.toLowerCase() === stLower) ||
      ord.paymentStatus === 'Refunded';

    if (stLower === 'cancelled') {
      statusDisplay = 'CANCELLED';
      statusBg = '#FFE4E6';
      statusText = '#9F1239';
    } else if (
      returnedStatuses.some((s) => s.toLowerCase() === stLower) ||
      ord.paymentStatus === 'Refunded'
    ) {
      statusDisplay = `RETURNED (${statusDisplay})`;
      statusBg = '#FEF3C7';
      statusText = '#92400E';
    } else if (stLower === 'delivered' || stLower === 'completed') {
      statusDisplay = statusDisplay.toUpperCase();
      statusBg = '#D1FAE5';
      statusText = '#065F46';
    } else {
      statusDisplay = statusDisplay.toUpperCase();
    }

    // Determine actual historical refund amount if cancelled/returned
    let refundAmount = 0;
    if (isCancelledOrReturned) {
      const itemRefundSum = (ord.items || []).reduce(
        (sum, item) => sum + (item.refundAmount || 0),
        0
      );
      refundAmount = itemRefundSum > 0 ? itemRefundSum : ord.totalAmount || 0;
    }

    const custName = ord.user ? ord.user.name : ord.shippingAddress?.fullName || 'Guest';
    const dateStr = new Date(ord.createdAt).toLocaleDateString('en-IN');

    // Order Header Box
    doc.rect(30, y, 781.89, 22).fillAndStroke('#F1F5F9', '#CBD5E1');
    doc
      .fontSize(9)
      .fillColor('#7C6AD8')
      .font('Helvetica-Bold')
      .text(`Order #${ord.orderId}`, 36, y + 6);

    // Status Badge
    const badgeWidth =
      doc.widthOfString(statusDisplay, { font: 'Helvetica-Bold', fontSize: 7 }) + 10;
    doc.rect(175, y + 4, badgeWidth, 14).fillAndStroke(statusBg, statusBg);
    doc
      .fontSize(7)
      .fillColor(statusText)
      .font('Helvetica-Bold')
      .text(statusDisplay, 180, y + 7);

    // Date / Customer / Payment
    doc
      .fontSize(8)
      .fillColor('#475569')
      .font('Helvetica')
      .text(
        `Date: ${dateStr}   |   Customer: ${custName}   |   Payment Method: ${ord.paymentMethod}`,
        180 + badgeWidth + 15,
        y + 6,
        { width: 600 - badgeWidth, align: 'right' }
      );

    y += 26;

    // Items Table Header
    doc.rect(30, y, 781.89, 16).fillAndStroke('#F8FAFC', '#E2E8F0');
    doc
      .fontSize(7.5)
      .fillColor('#475569')
      .font('Helvetica-Bold')
      .text('Product / Variant', 36, y + 4, { width: 230, align: 'left' })
      .text('Qty', 270, y + 4, { width: 30, align: 'center' })
      .text('Original Price', 305, y + 4, { width: 75, align: 'right' })
      .text('Variant Price', 385, y + 4, { width: 75, align: 'right' })
      .text('Offer Disc', 465, y + 4, { width: 75, align: 'right' })
      .text('Coupon Disc', 545, y + 4, { width: 75, align: 'right' })
      .text('Tax / GST', 625, y + 4, { width: 65, align: 'right' })
      .text('Final Item Amount', 695, y + 4, { width: 110, align: 'right' });

    y += 18;

    (ord.items || []).forEach((item) => {
      const vStr = [item.color, item.size, item.fabric].filter(Boolean).join(' / ');
      const pName = `${item.productName}${vStr ? ' (' + vStr + ')' : ''}`;

      doc.font('Helvetica').fontSize(8);
      const textHeight = doc.heightOfString(pName, { width: 230 });
      const rowHeight = Math.max(16, textHeight + 4);

      if (y + rowHeight > 520) {
        doc.addPage();
        y = 35;
      }

      const origP = item.originalPrice || item.price || 0;
      const varP = item.variantPrice || item.price || 0;
      const offerD = item.appliedOfferDiscount || varP - (item.offerPrice || varP) || 0;
      const itemCoupon = ord.couponDiscount
        ? Math.round(ord.couponDiscount * ((item.itemTotal || 0) / (ord.subtotal || 1)))
        : 0;
      const itemTax =
        item.tax ||
        (ord.tax ? Math.round(ord.tax * ((item.itemTotal || 0) / (ord.subtotal || 1))) : 0);
      const finalAmt = item.itemTotal || 0;

      doc
        .fillColor('#1E293B')
        .font('Helvetica')
        .text(pName, 36, y + 3, { width: 230, align: 'left' });
      doc.text(String(item.quantity), 270, y + 3, { width: 30, align: 'center' });
      doc.text(`INR ${fmtCurrency(origP)}`, 305, y + 3, { width: 75, align: 'right' });
      doc.text(`INR ${fmtCurrency(varP)}`, 385, y + 3, { width: 75, align: 'right' });
      doc.text(offerD > 0 ? `-INR ${fmtCurrency(offerD)}` : 'INR 0', 465, y + 3, {
        width: 75,
        align: 'right',
      });
      doc.text(itemCoupon > 0 ? `-INR ${fmtCurrency(itemCoupon)}` : 'INR 0', 545, y + 3, {
        width: 75,
        align: 'right',
      });
      doc.text(`INR ${fmtCurrency(itemTax)}`, 625, y + 3, { width: 65, align: 'right' });
      doc
        .font('Helvetica-Bold')
        .text(`INR ${fmtCurrency(finalAmt)}`, 695, y + 3, { width: 110, align: 'right' });

      y += rowHeight;
      doc.moveTo(30, y).lineTo(811.89, y).strokeColor('#F1F5F9').stroke();
      y += 2;
    });

    // Order Summary Sub-Block (Right-Aligned Box)
    if (y + 98 > 520) {
      doc.addPage();
      y = 35;
    }

    const sumBoxX = 525;
    const sumBoxW = 286.89;
    const sumBoxH = 76;

    doc.rect(sumBoxX, y + 4, sumBoxW, sumBoxH).fillAndStroke('#F8FAFC', '#E2E8F0');
    doc
      .fontSize(8)
      .fillColor('#475569')
      .font('Helvetica-Bold')
      .text('ORDER SUMMARY', sumBoxX + 10, y + 9);

    const drawSummaryLine = (lineY, label, valStr, isBold = false, isPurple = false) => {
      doc
        .fontSize(7.5)
        .fillColor(isPurple ? '#7C6AD8' : '#334155')
        .font(isBold ? 'Helvetica-Bold' : 'Helvetica')
        .text(label, sumBoxX + 10, lineY, { width: 130, align: 'left' });
      doc.text(valStr, sumBoxX + 140, lineY, { width: sumBoxW - 150, align: 'right' });
    };

    drawSummaryLine(y + 22, 'Product Subtotal:', `INR ${fmtCurrency(ord.subtotal)}`);
    drawSummaryLine(
      y + 32,
      'Offer Discount:',
      (ord.discount || 0) > 0 ? `-INR ${fmtCurrency(ord.discount)}` : 'INR 0'
    );
    drawSummaryLine(
      y + 42,
      'Coupon Discount:',
      (ord.couponDiscount || 0) > 0 ? `-INR ${fmtCurrency(ord.couponDiscount)}` : 'INR 0'
    );
    drawSummaryLine(y + 52, 'GST (18%):', `INR ${fmtCurrency(ord.tax)}`);
    drawSummaryLine(y + 62, 'Shipping Fee:', `INR ${fmtCurrency(ord.shippingFee)}`);

    // Divider inside summary box before Final Amount / Amount Refunded
    doc
      .moveTo(sumBoxX + 10, y + 73)
      .lineTo(sumBoxX + sumBoxW - 10, y + 73)
      .strokeColor('#CBD5E1')
      .stroke();

    doc.rect(sumBoxX, y + 74, sumBoxW, 16).fill(isCancelledOrReturned ? '#FFE4E6' : '#EEF2FF');

    const finalLabel = isCancelledOrReturned ? 'Amount Refunded:' : 'Final Amount Paid:';
    const finalValStr = isCancelledOrReturned
      ? `INR ${fmtCurrency(refundAmount)}`
      : `INR ${fmtCurrency(ord.totalAmount)}`;

    drawSummaryLine(y + 78, finalLabel, finalValStr, true, true);

    y += 98;
  });

  // Footer Page Numbers
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc
      .fontSize(8)
      .fillColor('#94A3B8')
      .font('Helvetica')
      .text(
        `LIVORA Sales Report   |   Period: ${reportData.startDate} to ${reportData.endDate}   |   Page ${i + 1} of ${range.count}`,
        30,
        565,
        {
          align: 'center',
          width: 781.89,
        }
      );
  }

  doc.end();
};

/**
 * Generate Sales Report Excel/CSV
 */
export const generateSalesReportExcel = (reportData, res) => {
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename=sales_report_${reportData.startDate}_to_${reportData.endDate}.csv`
  );

  let csvContent = 'LIVORA SALES REPORT\n';
  csvContent += `Period,${reportData.startDate} to ${reportData.endDate}\n`;
  csvContent += `Filter Type,${reportData.filterType}\n\n`;

  csvContent += 'SUMMARY METRICS\n';
  csvContent += `Total Filtered Orders,${reportData.totalOrdersCount}\n`;
  csvContent += `Completed Orders Count,${reportData.completedCount}\n`;
  csvContent += `Cancelled Orders Count,${reportData.cancelledCount}\n`;
  csvContent += `Cancelled Refund Amount,${reportData.cancelledAmount}\n`;
  csvContent += `Returned Orders Count,${reportData.returnedCount}\n`;
  csvContent += `Returned Refund Amount,${reportData.returnedAmount}\n`;
  csvContent += `Completed Order Subtotal,${reportData.orderAmount}\n`;
  csvContent += `Product Offer Discount,${reportData.productDiscount}\n`;
  csvContent += `Coupon Discount,${reportData.couponDiscount}\n`;
  csvContent += `Total Discount,${reportData.totalDiscount}\n`;
  csvContent += `Net Completed Sales Revenue,${reportData.netSales}\n\n`;

  csvContent += 'DETAILED ORDER ITEM BREAKDOWN\n';
  csvContent +=
    'Order ID,Order Status,Date,Customer Name,Customer Email,Product Name,Variant,Quantity,Original Price,Variant Price,Product Offer Disc,Category Offer Disc,Applied Offer Disc,Coupon Code,Coupon Discount,Order Subtotal,Tax (18%),Shipping,Amount Type,Final / Refund Amount\n';

  const returnedStatuses = ['Return Approved', 'Pickup Initiated', 'Picked Up', 'Refund Processed'];

  reportData.orders.forEach((ord) => {
    let statusDisplay = ord.orderStatus || 'Pending';
    const stLower = statusDisplay.toLowerCase();
    const isCancelledOrReturned =
      stLower === 'cancelled' ||
      returnedStatuses.some((s) => s.toLowerCase() === stLower) ||
      ord.paymentStatus === 'Refunded';

    if (
      returnedStatuses.some((s) => s.toLowerCase() === stLower) ||
      ord.paymentStatus === 'Refunded'
    ) {
      statusDisplay = `Returned (${statusDisplay})`;
    }
    const escapedStatus = `"${statusDisplay.replace(/"/g, '""')}"`;
    const custName = `"${(ord.user?.name || ord.shippingAddress?.fullName || '').replace(/"/g, '""')}"`;
    const custEmail = `"${(ord.user?.email || '').replace(/"/g, '""')}"`;
    const dateStr = new Date(ord.createdAt).toLocaleDateString('en-IN');
    const cCode = `"${(ord.couponCode || '').replace(/"/g, '""')}"`;

    let refundAmount = 0;
    if (isCancelledOrReturned) {
      const itemRefundSum = (ord.items || []).reduce(
        (sum, item) => sum + (item.refundAmount || 0),
        0
      );
      refundAmount = itemRefundSum > 0 ? itemRefundSum : ord.totalAmount || 0;
    }

    const amountType = isCancelledOrReturned ? 'Amount Refunded' : 'Final Amount Paid';
    const finalVal = isCancelledOrReturned ? refundAmount : ord.totalAmount;

    (ord.items || []).forEach((item) => {
      const pName = `"${(item.productName || '').replace(/"/g, '""')}"`;
      const vStr = `"${[item.color, item.size, item.fabric].filter(Boolean).join(' / ')}"`;
      const origP = item.originalPrice || item.price || 0;
      const varP = item.variantPrice || item.price || 0;
      const prodOff = item.productOfferDiscount || 0;
      const catOff = item.categoryOfferDiscount || 0;
      const appOff = item.appliedOfferDiscount || varP - item.offerPrice || 0;

      csvContent += `${ord.orderId},${escapedStatus},${dateStr},${custName},${custEmail},${pName},${vStr},${item.quantity},${origP},${varP},${prodOff},${catOff},${appOff},${cCode},${ord.couponDiscount},${ord.subtotal},${ord.tax || 0},${ord.shippingFee || 0},${amountType},${finalVal}\n`;
    });
  });

  res.send(csvContent);
};
