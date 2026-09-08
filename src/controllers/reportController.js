const reportService = require('../services/reportService');
const catchAsync = require('../utils/catchAsync');

exports.getSalesReport = catchAsync(async (req, res) => {
  const filterType = req.query.filterType || 'daily';
  const startDate = req.query.startDate || null;
  const endDate = req.query.endDate || null;

  try {
    const reportData = await reportService.getSalesReportData({ filterType, startDate, endDate });

    const success_msg = req.session.success_msg || null;
    delete req.session.success_msg;
    const error_msg = req.session.error_msg || null;
    delete req.session.error_msg;

    res.render('admin/reports/sales', {
      title: 'Sales Report - Livora Admin',
      reportData,
      filterType,
      startDate: reportData.startDate,
      endDate: reportData.endDate,
      success_msg,
      error_msg,
      layout: 'layouts/admin-layout',
      path: '/admin/reports/sales'
    });
  } catch (err) {
    req.session.error_msg = err.message || 'Error generating sales report.';
    res.redirect('/admin/reports/sales');
  }
});

exports.downloadReportPdf = catchAsync(async (req, res) => {
  const filterType = req.query.filterType || 'daily';
  const startDate = req.query.startDate || null;
  const endDate = req.query.endDate || null;

  const reportData = await reportService.getSalesReportData({ filterType, startDate, endDate });
  return reportService.generateSalesReportPdf(reportData, res);
});

exports.downloadReportExcel = catchAsync(async (req, res) => {
  const filterType = req.query.filterType || 'daily';
  const startDate = req.query.startDate || null;
  const endDate = req.query.endDate || null;

  const reportData = await reportService.getSalesReportData({ filterType, startDate, endDate });
  return reportService.generateSalesReportExcel(reportData, res);
});
