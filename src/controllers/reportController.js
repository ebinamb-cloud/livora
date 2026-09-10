const reportService = require('../services/reportService');
const catchAsync = require('../utils/catchAsync');

exports.getSalesReport = catchAsync(async (req, res) => {
  const filterType = req.query.filterType || 'daily';
  const startDate = req.query.startDate || null;
  const endDate = req.query.endDate || null;
  const page = parseInt(req.query.page, 10) || 1;

  try {
    const reportData = await reportService.getSalesReportData({ filterType, startDate, endDate, page, limit: 10 });

    const success_msg = req.session.success_msg || null;
    delete req.session.success_msg;
    const error_msg = req.session.error_msg || null;
    delete req.session.error_msg;

    res.render('admin/reports/sales', {
      title: 'Sales Report - Livora Admin',
      reportData,
      filterType: reportData.filterType,
      startDate: reportData.startDate,
      endDate: reportData.endDate,
      currentPage: reportData.currentPage,
      totalPages: reportData.totalPages,
      totalCount: reportData.totalCount,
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

  const reportData = await reportService.getSalesReportData({ filterType, startDate, endDate, isExport: true });
  return reportService.generateSalesReportPdf(reportData, res);
});

exports.downloadReportExcel = catchAsync(async (req, res) => {
  const filterType = req.query.filterType || 'daily';
  const startDate = req.query.startDate || null;
  const endDate = req.query.endDate || null;

  const reportData = await reportService.getSalesReportData({ filterType, startDate, endDate, isExport: true });
  return reportService.generateSalesReportExcel(reportData, res);
});
