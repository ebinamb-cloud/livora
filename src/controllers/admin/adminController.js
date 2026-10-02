import crypto from 'crypto';
import mongoose from 'mongoose';
import * as adminService from '../../services/admin/adminService.js';
import * as otpService from '../../services/user/otpService.js';
import * as emailService from '../../services/user/emailService.js';
import * as dashboardService from '../../services/admin/dashboardService.js';
import * as reportService from '../../services/admin/reportService.js';
import catchAsync from '../../utils/catchAsync.js';
import AppError from '../../utils/AppError.js';
const isAjaxRequest = (req) =>
  Boolean(
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'))
  );
const sendJsonSuccess = (res, message, data = {}, statusCode = 200) =>
  res.status(statusCode).json({ success: true, message, ...data });

export const getLogin = (req, res) => {
  const successMsg = req.session?.success_msg || res.locals.success_msg || null;
  let errorMsg = req.session?.error_msg || res.locals.error_msg || null;
  let validationErrors = req.session?.validationErrors || res.locals.validationErrors || [];
  const oldInput = req.session?.oldInput || res.locals.oldInput || {};

  if (req.session) {
    delete req.session.success_msg;
    delete req.session.error_msg;
    delete req.session.validationErrors;
    delete req.session.oldInput;
  }

  if (successMsg) {
    errorMsg = null;
    validationErrors = [];
  }

  res.render('admin/login', {
    title: 'Admin Login - Livora',
    errors: validationErrors,
    oldInput,
    success_msg: successMsg,
    error_msg: errorMsg,
    layout: false,
  });
};

export const postLogin = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;

  try {
    const admin = await adminService.loginAdmin(email, password);

    req.session.regenerate((err) => {
      if (err) return next(err);

      req.session.adminId = admin._id;
      req.session.adminEmail = admin.email;
      req.session.adminLoggedIn = true;
      req.session.success_msg = 'Logged in successfully.';

      return req.session.save((err) => {
        if (err) return next(err);
        res.redirect('/admin/dashboard');
      });
    });
  } catch (error) {
    if (error.isOperational) {
      req.session.error_msg = error.message;
      req.session.oldInput = { email };
      return res.redirect('/admin/login');
    }
    next(error);
  }
});

export const logout = (req, res) => {
  delete req.session.adminId;
  delete req.session.adminEmail;
  delete req.session.adminLoggedIn;

  req.session.destroy((err) => {
    if (err) {
      console.error('Session destroy error on admin logout:', err);
    }
    res.clearCookie('livora.admin.sid');
    res.redirect('/admin/login');
  });
};

export const getForgotPassword = (req, res) => {
  res.render('admin/forgot-password', {
    title: 'Admin Forgot Password - Livora',
    errors: [],
    oldInput: {},
    success_msg: req.session?.success_msg || null,
    error_msg: req.session?.error_msg || null,
    layout: false,
  });
};

export const postForgotPassword = catchAsync(async (req, res) => {
  const { email } = req.body;

  const user = await adminService.findAdminByEmail(email);
  if (!user) {
    req.session.error_msg = 'Invalid email address.';
    req.session.oldInput = { email };
    return res.redirect('/admin/forgot-password');
  }

  const otp = otpService.generateOtp();

  req.session.adminResetOtp = otp;
  req.session.adminResetOtpExpiry = otpService.generateOtpExpiry(2);
  req.session.adminOtpEmail = email;

  try {
    await emailService.sendResetPasswordOtpEmail(email, otp);
  } catch (mailError) {
    console.error('[Admin Auth] ForgotPassword OTP Email Send Error:', mailError);
    req.session.error_msg = 'Unable to send OTP email. Please try again.';
    req.session.oldInput = { email };
    return res.redirect('/admin/forgot-password');
  }

  req.session.success_msg = 'OTP sent successfully.';
  return res.redirect('/admin/verify-otp');
});

export const getVerifyOtp = (req, res) => {
  if (!req.session?.adminOtpEmail) {
    req.session.error_msg = 'Session expired. Please try again.';
    return res.redirect('/admin/forgot-password');
  }

  const success_msg = req.session.success_msg || null;
  const error_msg = req.session.error_msg || null;
  delete req.session.success_msg;
  delete req.session.error_msg;

  res.render('admin/verify-otp', {
    title: 'Admin Verify OTP - Livora',
    email: req.session.adminOtpEmail,
    success_msg,
    error_msg,
    layout: false,
    otpExpiry: req.session.adminResetOtpExpiry || 0,
  });
};

export const verifyOtp = catchAsync(async (req, res) => {
  const { otp } = req.body;
  const email = req.session?.adminOtpEmail;
  if (!email) {
    throw new AppError('Session expired. Please try again.', 400);
  }

  const { isValid, message } = otpService.validateOtp(
    req.session.adminResetOtp,
    otp,
    req.session.adminResetOtpExpiry
  );

  if (!isValid) {
    throw new AppError(message, 400);
  }

  const resetToken = crypto.randomBytes(32).toString('hex');
  req.session.adminResetToken = resetToken;
  req.session.adminResetTokenExpiry = new Date(Date.now() + 10 * 60 * 1000);

  return sendJsonSuccess(res, 'OTP verified', { redirectUrl: '/admin/reset-password' });
});

export const resendOtp = catchAsync(async (req, res) => {
  const email = req.session?.adminOtpEmail;
  if (!email) {
    throw new AppError('Session expired. Please start over.', 400);
  }

  const user = await adminService.findAdminByEmail(email);
  if (!user) {
    throw new AppError('User not found.', 404);
  }

  const otp = otpService.generateOtp();
  req.session.adminResetOtp = otp;
  req.session.adminResetOtpExpiry = otpService.generateOtpExpiry(2);

  await emailService.sendResetPasswordOtpEmail(email, otp);

  return sendJsonSuccess(res, 'OTP sent successfully.', {
    otpExpiry: req.session.adminResetOtpExpiry,
  });
});

export const getResetPassword = (req, res) => {
  if (!req.session?.adminResetToken || new Date() > new Date(req.session.adminResetTokenExpiry)) {
    req.session.error_msg = 'Reset session is invalid or has expired.';
    return res.redirect('/admin/forgot-password');
  }

  res.render('admin/reset-password', {
    title: 'Admin Reset Password - Livora',
    errors: [],
    success_msg: null,
    error_msg: null,
    layout: false,
  });
};

export const postResetPassword = catchAsync(async (req, res, next) => {
  const { password } = req.body;

  if (!req.session?.adminResetToken || new Date() > new Date(req.session.adminResetTokenExpiry)) {
    req.session.error_msg = 'Reset session is invalid or has expired.';
    return res.redirect('/admin/forgot-password');
  }

  const email = req.session.adminOtpEmail;

  await adminService.resetAdminPassword(email, password);

  delete req.session.adminResetOtp;
  delete req.session.adminResetOtpExpiry;
  delete req.session.adminOtpEmail;
  delete req.session.adminResetToken;
  delete req.session.adminResetTokenExpiry;
  delete req.session.error_msg;
  delete req.session.validationErrors;

  req.session.success_msg = 'Password changed successfully. Please login to continue.';

  req.session.save((err) => {
    if (err) return next(err);
    res.redirect('/admin/login');
  });
});

export const getDashboard = catchAsync(async (req, res) => {
  const chartFilter =
    req.query.chartFilter &&
    ['daily', 'weekly', 'monthly', 'yearly'].includes(req.query.chartFilter)
      ? req.query.chartFilter
      : 'daily';
  const startDate = req.query.startDate || null;
  const endDate = req.query.endDate || null;

  const chartData = await dashboardService.getSalesChartData(chartFilter, startDate, endDate);
  const reportData = await reportService.getSalesReportData({
    filterType: req.query.filterType || chartFilter,
    startDate,
    endDate,
    isExport: true,
  });
  const topProducts = await dashboardService.getTopBestSellingProducts(10);
  const topCategories = await dashboardService.getTopBestSellingCategories(10);

  res.render('admin/dashboard', {
    title: 'Admin Dashboard - Livora',
    chartFilter,
    chartData,
    reportData,
    startDate: reportData.startDate,
    endDate: reportData.endDate,
    topProducts,
    topCategories,
    layout: 'layouts/admin-layout',
    path: '/admin/dashboard',
  });
});

export const getUsers = catchAsync(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = 5;
  const search = req.query.search || '';
  const sort = req.query.sort || 'newest';

  const { users, totalPages } = await adminService.getUsers(search, sort, page, limit);
  const stats = await adminService.getUserStats();

  const safeCurrentPage = Math.min(page, Math.max(1, totalPages));
  const hasNext = safeCurrentPage < totalPages;
  const hasPrevious = safeCurrentPage > 1;

  res.render('admin/users', {
    title: 'Manage Users - Livora Admin',
    users,
    currentPage: safeCurrentPage,
    totalPages: Math.max(1, totalPages),
    hasNext,
    hasPrevious,
    search,
    sort,
    stats,
    layout: 'layouts/admin-layout',
  });
});

export const blockUser = catchAsync(async (req, res) => {
  const userId = req.params.id;

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new AppError('Invalid User ID.', 400);
  }

  await adminService.blockUser(userId, mongoose.connection.db);

  if (isAjaxRequest(req)) {
    return sendJsonSuccess(res, 'User blocked successfully.');
  }

  req.session.success_msg = 'User blocked successfully.';
  res.redirect('/admin/users');
});

export const unblockUser = catchAsync(async (req, res) => {
  const userId = req.params.id;

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new AppError('Invalid User ID.', 400);
  }

  await adminService.unblockUser(userId);

  if (isAjaxRequest(req)) {
    return sendJsonSuccess(res, 'User unblocked successfully.');
  }

  req.session.success_msg = 'User unblocked successfully.';
  res.redirect('/admin/users');
});
