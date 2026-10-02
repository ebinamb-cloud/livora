import * as reportService from '../../services/admin/reportService.js';
import catchAsync from '../../utils/catchAsync.js';

export const getSalesReport = catchAsync(async (req, res) => {
  const filterType = req.query.filterType || 'daily';
  const startDate = req.query.startDate || req.query.fromDate || null;
  const endDate = req.query.endDate || req.query.toDate || null;
  const page = parseInt(req.query.page, 10) || 1;

  try {
    const limit = parseInt(req.query.limit, 10) || 5;
    const reportData = await reportService.getSalesReportData({
      filterType,
      startDate,
      endDate,
      page,
      limit,
    });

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
      fromDate: req.query.fromDate || '',
      toDate: req.query.toDate || '',
      currentPage: reportData.currentPage,
      totalPages: reportData.totalPages,
      totalCount: reportData.totalCount,
      success_msg,
      error_msg,
      layout: 'layouts/admin-layout',
      path: '/admin/reports/sales',
    });
  } catch (err) {
    req.session.error_msg = err.message || 'Error generating sales report.';
    res.redirect('/admin/reports/sales');
  }
});

export const downloadReportPdf = catchAsync(async (req, res) => {
  const filterType = req.query.filterType || 'daily';
  const startDate = req.query.startDate || null;
  const endDate = req.query.endDate || null;

  const reportData = await reportService.getSalesReportData({
    filterType,
    startDate,
    endDate,
    isExport: true,
  });
  return reportService.generateSalesReportPdf(reportData, res);
});

export const downloadReportExcel = catchAsync(async (req, res) => {
  const filterType = req.query.filterType || 'daily';
  const startDate = req.query.startDate || null;
  const endDate = req.query.endDate || null;

  const reportData = await reportService.getSalesReportData({
    filterType,
    startDate,
    endDate,
    isExport: true,
  });
  return reportService.generateSalesReportExcel(reportData, res);
});
