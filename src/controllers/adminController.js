const mongoose = require('mongoose');
const crypto = require('crypto');
const { validationResult } = require('express-validator');
const User = require('../models/User');
const otpService = require('../services/otpService');
const emailService = require('../services/emailService');

/**
 * Helper — returns true when the request expects a JSON / AJAX response.
 * Covers: fetch() with X-Requested-With, jQuery $.ajax (req.xhr), and
 * requests with Accept: application/json.
 * Used consistently in blockUser and unblockUser to avoid false 401s.
 */
const isAjaxRequest = (req) =>
  req.xhr ||
  req.headers['x-requested-with'] === 'XMLHttpRequest' ||
  (req.headers.accept && req.headers.accept.includes('application/json'));

// GET /admin/login
exports.getLogin = (req, res) => {
  res.render('admin/login', {
    title: 'Admin Login - Livora',
    errors: [],
    oldInput: {},
    success_msg: req.session.success_msg || null,
    error_msg: req.session.error_msg || null,
    layout: false
  });
  req.session.success_msg = null;
  req.session.error_msg = null;
};

// POST /admin/login
exports.postLogin = async (req, res, next) => {
  const { email, password } = req.body;
  const errors = validationResult(req);

  const renderWithError = (errMsg) => {
    return res.render('admin/login', {
      title: 'Admin Login - Livora',
      errors: errors.array(),
      oldInput: { email },
      error_msg: errMsg,
      success_msg: null,
      layout: false
    });
  };

  if (!errors.isEmpty()) {
    return renderWithError(null);
  }

  try {
    const user = await User.findOne({ email, role: 'admin' });
    if (!user) {
      // Prompt explicitly asks to use "Invalid email or password."
      return renderWithError('Invalid email or password.');
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return renderWithError('Invalid email or password.');
    }

    if (user.isBlocked) {
      return renderWithError('Your account has been blocked. Please contact support.');
    }

    // Establish session with regeneration
    req.session.regenerate((err) => {
      if (err) return next(err);

      req.session.adminId = user._id;
      req.session.adminEmail = user.email;
      req.session.adminLoggedIn = true;
      req.session.success_msg = 'Logged in successfully.';
      
      return req.session.save((err) => {
        if (err) return next(err);
        res.redirect('/admin/dashboard');
      });
    });
  } catch (error) {
    console.error('Admin Login Error:', error);
    next(error);
  }
};

// GET /admin/logout
exports.logout = (req, res, next) => {
  delete req.session.adminId;
  delete req.session.adminEmail;
  delete req.session.adminLoggedIn;

  if (!req.session.isLoggedIn) {
    req.session.destroy((err) => {
      if (err) {
        console.error('Session destroy error on admin logout:', err);
      }
      res.clearCookie('connect.sid');
      res.redirect('/admin/login');
    });
  } else {
    req.session.save((err) => {
      if (err) console.error('Session save error on admin logout:', err);
      res.redirect('/admin/login');
    });
  }
};

// GET /admin/forgot-password
exports.getForgotPassword = (req, res) => {
  res.render('admin/forgot-password', {
    title: 'Admin Forgot Password - Livora',
    errors: [],
    oldInput: {},
    success_msg: req.session.success_msg || null,
    error_msg: req.session.error_msg || null,
    layout: false
  });
  req.session.success_msg = null;
  req.session.error_msg = null;
};

// POST /admin/forgot-password
exports.postForgotPassword = async (req, res, next) => {
  const { email } = req.body;
  const errors = validationResult(req);

  const renderWithError = (errMsg) => {
    return res.render('admin/forgot-password', {
      title: 'Admin Forgot Password - Livora',
      errors: errors.array(),
      oldInput: { email },
      error_msg: errMsg,
      success_msg: null,
      layout: false
    });
  };

  if (!errors.isEmpty()) {
    return renderWithError(null);
  }

  try {
    const user = await User.findOne({ email, role: 'admin' });
    if (!user) {
      return renderWithError('Invalid email address.');
    }

    // Generate OTP
    const otp = otpService.generateOtp();
    
    // Store in session as requested
    req.session.adminResetOtp = otp;
    req.session.adminResetOtpExpiry = new Date(Date.now() + 2 * 60 * 1000); // 2 mins
    req.session.adminOtpEmail = email;

    try {
      await emailService.sendResetPasswordOtpEmail(email, otp);
    } catch (mailError) {
      console.error('[Admin Auth] ForgotPassword OTP Email Send Error:', mailError);
      return renderWithError('Unable to send OTP email. Please try again.');
    }

    req.session.success_msg = 'OTP sent successfully.';
    return res.redirect('/admin/verify-otp');
  } catch (error) {
    console.error('Admin Forgot Password Error:', error);
    next(error);
  }
};

// GET /admin/verify-otp
exports.getVerifyOtp = (req, res) => {
  if (!req.session.adminOtpEmail) {
    req.session.error_msg = 'Session expired. Please try again.';
    return res.redirect('/admin/forgot-password');
  }

  res.render('admin/verify-otp', {
    title: 'Admin Verify OTP - Livora',
    email: req.session.adminOtpEmail,
    success_msg: req.session.success_msg || null,
    error_msg: req.session.error_msg || null,
    layout: false
  });
  req.session.success_msg = null;
  req.session.error_msg = null;
};

// POST /admin/verify-otp
exports.verifyOtp = async (req, res, next) => {
  const { otp } = req.body;

  try {
    const email = req.session.adminOtpEmail;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Session expired. Please try again.' });
    }

    const sessionOtp = req.session.adminResetOtp;
    const sessionOtpExpiry = req.session.adminResetOtpExpiry;

    if (!sessionOtp || sessionOtp !== otp) {
      return res.status(400).json({ success: false, message: 'Invalid OTP.' });
    }

    if (new Date() > new Date(sessionOtpExpiry)) {
      return res.status(400).json({ success: false, message: 'OTP expired.' });
    }

    // OTP Verified, create reset token for reset-password page
    const resetToken = crypto.randomBytes(32).toString('hex');
    req.session.adminResetToken = resetToken;
    req.session.adminResetTokenExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 mins

    return res.json({ success: true, redirectUrl: '/admin/reset-password' });
  } catch (error) {
    console.error('Admin Verify OTP Error:', error);
    next(error);
  }
};

// POST /admin/resend-otp
exports.resendOtp = async (req, res) => {
  try {
    const email = req.session.adminOtpEmail;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Session expired. Please start over.' });
    }

    const user = await User.findOne({ email, role: 'admin' });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const otp = otpService.generateOtp();
    req.session.adminResetOtp = otp;
    req.session.adminResetOtpExpiry = new Date(Date.now() + 2 * 60 * 1000); // 2 minutes

    await emailService.sendResetPasswordOtpEmail(email, otp);

    return res.json({ success: true, message: 'OTP sent successfully.' });
  } catch (error) {
    console.error('Admin Resend OTP Error:', error);
    return res.status(500).json({ success: false, message: 'Error resending OTP.' });
  }
};

// GET /admin/reset-password
exports.getResetPassword = (req, res) => {
  if (!req.session.adminResetToken || new Date() > new Date(req.session.adminResetTokenExpiry)) {
    req.session.error_msg = 'Reset session is invalid or has expired.';
    return res.redirect('/admin/forgot-password');
  }

  res.render('admin/reset-password', {
    title: 'Admin Reset Password - Livora',
    errors: [],
    success_msg: null,
    error_msg: null,
    layout: false
  });
};

// POST /admin/reset-password
exports.postResetPassword = async (req, res, next) => {
  const { password, confirmPassword } = req.body;
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    return res.render('admin/reset-password', {
      title: 'Admin Reset Password - Livora',
      errors: errors.array(),
      error_msg: null,
      success_msg: null,
      layout: false
    });
  }

  try {
    if (!req.session.adminResetToken || new Date() > new Date(req.session.adminResetTokenExpiry)) {
      return res.render('admin/reset-password', {
        title: 'Admin Reset Password - Livora',
        errors: [],
        error_msg: 'Reset session is invalid or has expired.',
        success_msg: null,
        layout: false
      });
    }

    const email = req.session.adminOtpEmail;
    const user = await User.findOne({ email, role: 'admin' });

    if (!user) {
      return res.render('admin/reset-password', {
        title: 'Admin Reset Password - Livora',
        errors: [],
        error_msg: 'User not found.',
        success_msg: null,
        layout: false
      });
    }

    user.password = password; // Will be hashed automatically by pre-save middleware
    await user.save();

    // Clear session values
    delete req.session.adminResetOtp;
    delete req.session.adminResetOtpExpiry;
    delete req.session.adminOtpEmail;
    delete req.session.adminResetToken;
    delete req.session.adminResetTokenExpiry;

    req.session.success_msg = 'Password reset successfully.';
    return res.redirect('/admin/login');
  } catch (error) {
    next(error);
  }
};

// GET /admin/dashboard
exports.getDashboard = (req, res) => {
  res.render('admin/dashboard', {
    title: 'Admin Dashboard - Livora',
    layout: 'layouts/admin-layout'
  });
};

// GET /admin/users
exports.getUsers = async (req, res, next) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 5;
    const skip = (page - 1) * limit;
    const search = req.query.search || '';
    const sort = req.query.sort || 'newest';

    let query = { role: 'user' };

    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } }
      ];
    }

    let sortQuery = { createdAt: -1 };
    if (sort === 'oldest') {
      sortQuery = { createdAt: 1 };
    } else if (sort === 'name_asc') {
      sortQuery = { name: 1 };
    } else if (sort === 'name_desc') {
      sortQuery = { name: -1 };
    } else if (sort === 'active_first') {
      sortQuery = { isBlocked: 1, createdAt: -1 };
    } else if (sort === 'blocked_first') {
      sortQuery = { isBlocked: -1, createdAt: -1 };
    }

    const totalUsersPagination = await User.countDocuments(query);
    const totalPages = Math.max(1, Math.ceil(totalUsersPagination / limit));
    const safeCurrentPage = Math.min(page, totalPages);
    const safeSkip = (safeCurrentPage - 1) * limit;
    const hasNext = safeCurrentPage < totalPages;
    const hasPrevious = safeCurrentPage > 1;

    const users = await User.find(query)
      .sort(sortQuery)
      .skip(safeSkip)
      .limit(limit);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [totalUsers, activeUsers, blockedUsers, newUsersToday] = await Promise.all([
      User.countDocuments({ role: 'user' }),
      User.countDocuments({ role: 'user', isBlocked: false }),
      User.countDocuments({ role: 'user', isBlocked: true }),
      User.countDocuments({ role: 'user', createdAt: { $gte: today } })
    ]);

    res.render('admin/users', {
      title: 'Manage Users - Livora Admin',
      users,
      currentPage: safeCurrentPage,
      totalPages,
      hasNext,
      hasPrevious,
      search,
      sort,
      stats: {
        totalUsers,
        activeUsers,
        blockedUsers,
        newUsersToday
      },
      layout: 'layouts/admin-layout'
    });
  } catch (error) {
    console.error('Admin Get Users Error:', error);
    next(error);
  }
};

// PATCH /admin/users/:id/block
exports.blockUser = async (req, res, next) => {
  try {
    const userId = req.params.id;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      if (isAjaxRequest(req)) return res.status(400).json({ success: false, message: 'Invalid User ID.' });
      req.session.error_msg = 'Invalid User ID.';
      return res.redirect('/admin/users');
    }

    const user = await User.findOne({ _id: userId, role: 'user' });

    if (!user) {
      if (isAjaxRequest(req)) return res.status(404).json({ success: false, message: 'User not found.' });
      req.session.error_msg = 'User not found.';
      return res.redirect('/admin/users');
    }

    if (user.isBlocked) {
      if (isAjaxRequest(req)) return res.status(400).json({ success: false, message: 'User already blocked.' });
      req.session.error_msg = 'User already blocked.';
      return res.redirect('/admin/users');
    }

    try {
      user.isBlocked = true;
      await user.save();
    } catch (saveError) {
      console.error('Error saving blocked user:', saveError);
      if (isAjaxRequest(req)) return res.status(500).json({ success: false, message: 'Something went wrong while saving.' });
      req.session.error_msg = 'Something went wrong.';
      return res.redirect('/admin/users');
    }

    if (isAjaxRequest(req)) return res.json({ success: true, message: 'User blocked successfully.' });
    req.session.success_msg = 'User blocked successfully.';
    res.redirect('/admin/users');
  } catch (error) {
    console.error('Admin Block User Error:', error);
    if (isAjaxRequest(req)) {
      return res.status(500).json({ success: false, message: 'Server error occurred.' });
    }
    next(error);
  }
};

// PATCH /admin/users/:id/unblock
exports.unblockUser = async (req, res, next) => {
  try {
    const userId = req.params.id;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      if (isAjaxRequest(req)) return res.status(400).json({ success: false, message: 'Invalid User ID.' });
      req.session.error_msg = 'Invalid User ID.';
      return res.redirect('/admin/users');
    }

    const user = await User.findOne({ _id: userId, role: 'user' });

    if (!user) {
      if (isAjaxRequest(req)) return res.status(404).json({ success: false, message: 'User not found.' });
      req.session.error_msg = 'User not found.';
      return res.redirect('/admin/users');
    }

    if (!user.isBlocked) {
      if (isAjaxRequest(req)) return res.status(400).json({ success: false, message: 'User already unblocked.' });
      req.session.error_msg = 'User already unblocked.';
      return res.redirect('/admin/users');
    }

    try {
      user.isBlocked = false;
      await user.save();
    } catch (saveError) {
      console.error('Error saving unblocked user:', saveError);
      if (isAjaxRequest(req)) return res.status(500).json({ success: false, message: 'Something went wrong while saving.' });
      req.session.error_msg = 'Something went wrong.';
      return res.redirect('/admin/users');
    }

    if (isAjaxRequest(req)) return res.json({ success: true, message: 'User unblocked successfully.' });
    req.session.success_msg = 'User unblocked successfully.';
    res.redirect('/admin/users');
  } catch (error) {
    console.error('Admin Unblock User Error:', error);
    if (isAjaxRequest(req)) {
      return res.status(500).json({ success: false, message: 'Server error occurred.' });
    }
    next(error);
  }
};
