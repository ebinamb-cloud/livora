import mongoose from 'mongoose';
import { validationResult } from 'express-validator';
import * as referralService from '../../services/user/referralService.js';
import User from '../../models/User.js';
import catchAsync from '../../utils/catchAsync.js';
import AppError from '../../utils/AppError.js';

const isAjaxRequest = (req) =>
  Boolean(
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'))
  );

/**
 * User Referral Page Controller
 */
export const getReferralPage = catchAsync(async (req, res, next) => {
  const userId = req.user ? req.user._id : req.session ? req.session.userId : null;

  if (!userId) {
    req.session.returnTo = '/referral';
    return res.redirect('/login');
  }

  let user = req.user;
  if (!user) {
    user = await User.findById(userId);
  }

  if (!user) {
    return res.redirect('/login');
  }

  const page = parseInt(req.query.page, 10) || 1;
  const referralData = await referralService.getUserReferralData(user, req, page, 5);

  res.render('user/referral', {
    title: 'Refer & Earn - Livora',
    user,
    path: '/referral',
    ...referralData,
  });
});

/**
 * Admin Referral Management Page
 */
export const getAdminReferralsPage = catchAsync(async (req, res, next) => {
  const { page, limit, search, sort } = req.query;

  const result = await referralService.getAdminReferrals({
    page,
    limit,
    search,
    sort,
  });

  const successMsg = req.session.success_msg || res.locals?.success_msg || null;
  const errorMsg = req.session.error_msg || res.locals?.error_msg || null;
  delete req.session.success_msg;
  delete req.session.error_msg;

  res.render('admin/referrals/index', {
    title: 'Referral Management - Livora',
    layout: 'layouts/admin-layout',
    path: '/admin/referrals',
    referrals: result.referrals,
    totalCount: result.totalCount,
    totalPages: result.totalPages,
    currentPage: result.currentPage,
    startIndex: result.startIndex,
    limit: result.limit,
    search: result.search || '',
    sort: result.sort || 'newest',
    success_msg: successMsg,
    error_msg: errorMsg,
  });
});

/**
 * Admin Add Referral Page
 */
export const getAddReferralPage = catchAsync(async (req, res, next) => {
  const oldInput = req.session.oldInput || { rewardAmount: 100, status: 'active' };
  const validationErrors = req.session.validationErrors || [];
  const errorMsg = req.session.error_msg || null;

  delete req.session.oldInput;
  delete req.session.validationErrors;
  delete req.session.error_msg;

  res.render('admin/referrals/add', {
    title: 'Add Referral Configuration - Livora',
    layout: 'layouts/admin-layout',
    path: '/admin/referrals',
    oldInput,
    validationErrors,
    error_msg: errorMsg,
  });
});

/**
 * Admin Post Add Referral
 */
export const postAddReferral = catchAsync(async (req, res, next) => {
  const { rewardAmount, startDate, expiryDate, status } = req.body;

  try {
    await referralService.createReferralConfig({ rewardAmount, startDate, expiryDate, status });
    req.session.success_msg = 'Referral configuration created successfully.';
    return res.redirect('/admin/referrals');
  } catch (error) {
    if (error.isOperational) {
      req.session.error_msg = error.message;
      req.session.oldInput = { rewardAmount, startDate, expiryDate, status };
      return res.redirect('/admin/referrals/add');
    }
    next(error);
  }
});

/**
 * Admin Edit Referral Page
 */
export const getEditReferralPage = catchAsync(async (req, res, next) => {
  const { id } = req.params;
  const referral = await referralService.getReferralById(id);

  const oldInput = req.session.oldInput || {
    rewardAmount: referral.rewardAmount,
    status: referral.status,
  };
  const validationErrors = req.session.validationErrors || [];
  const errorMsg = req.session.error_msg || null;

  delete req.session.oldInput;
  delete req.session.validationErrors;
  delete req.session.error_msg;

  res.render('admin/referrals/edit', {
    title: 'Edit Referral - Livora',
    layout: 'layouts/admin-layout',
    path: '/admin/referrals',
    referral,
    oldInput,
    validationErrors,
    error_msg: errorMsg,
  });
});

/**
 * Admin Post Edit Referral
 */
export const postEditReferral = catchAsync(async (req, res, next) => {
  const { id } = req.params;
  const { rewardAmount, status } = req.body;

  try {
    await referralService.updateReferral(id, {
      rewardAmount: Number(rewardAmount),
      status,
    });
    req.session.success_msg = 'Referral updated successfully.';
    return res.redirect('/admin/referrals');
  } catch (error) {
    if (error.isOperational) {
      req.session.error_msg = error.message;
      req.session.oldInput = { rewardAmount, status };
      return res.redirect(`/admin/referrals/edit/${id}`);
    }
    next(error);
  }
});

/**
 * Admin Approve Referral
 * - Validates referral ID
 * - Credits ₹100 to Referrer's wallet & ₹50 to Referred User's wallet
 * - Marks referral Approved
 */
export const approveReferral = catchAsync(async (req, res, next) => {
  const { id } = req.params;

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorMsg = errors.array()[0].msg;
    if (isAjaxRequest(req)) {
      return res.status(400).json({ success: false, message: errorMsg });
    }
    req.session.error_msg = errorMsg;
    return req.session.save(() => res.redirect('/admin/referrals'));
  }

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    if (isAjaxRequest(req)) {
      return res.status(400).json({ success: false, message: 'Invalid referral ID.' });
    }
    req.session.error_msg = 'Invalid referral ID.';
    return req.session.save(() => res.redirect('/admin/referrals'));
  }

  try {
    const referral = await referralService.approveReferral(id);
    const referrerName = referral.referrer ? referral.referrer.name : 'Referrer';
    const referredUserName = referral.referredUser ? referral.referredUser.name : 'Referred User';
    const msg = `Referral approved successfully! ₹100 credited to ${referrerName}'s wallet and ₹50 credited to ${referredUserName}'s wallet.`;

    if (isAjaxRequest(req)) {
      return res.status(200).json({
        success: true,
        message: msg,
        referral,
      });
    }

    req.session.success_msg = msg;
    return req.session.save(() => res.redirect('/admin/referrals'));
  } catch (error) {
    if (isAjaxRequest(req)) {
      return res.status(error.statusCode || 400).json({
        success: false,
        message: error.message || 'Unable to approve referral.',
      });
    }
    req.session.error_msg = error.message || 'Unable to approve referral.';
    return req.session.save(() => res.redirect('/admin/referrals'));
  }
});

/**
 * Admin Reject Referral
 * - Validates referral ID
 * - Marks referral Rejected, no reward credited
 */
export const rejectReferral = catchAsync(async (req, res, next) => {
  const { id } = req.params;

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorMsg = errors.array()[0].msg;
    if (isAjaxRequest(req)) {
      return res.status(400).json({ success: false, message: errorMsg });
    }
    req.session.error_msg = errorMsg;
    return req.session.save(() => res.redirect('/admin/referrals'));
  }

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    if (isAjaxRequest(req)) {
      return res.status(400).json({ success: false, message: 'Invalid referral ID.' });
    }
    req.session.error_msg = 'Invalid referral ID.';
    return req.session.save(() => res.redirect('/admin/referrals'));
  }

  try {
    await referralService.rejectReferral(id);
    const msg = 'Referral has been rejected.';

    if (isAjaxRequest(req)) {
      return res.status(200).json({
        success: true,
        message: msg,
      });
    }

    req.session.success_msg = msg;
    return req.session.save(() => res.redirect('/admin/referrals'));
  } catch (error) {
    if (isAjaxRequest(req)) {
      return res.status(error.statusCode || 400).json({
        success: false,
        message: error.message || 'Unable to reject referral.',
      });
    }
    req.session.error_msg = error.message || 'Unable to reject referral.';
    return req.session.save(() => res.redirect('/admin/referrals'));
  }
});

/**
 * Admin Soft Delete Referral
 */
export const softDeleteReferral = catchAsync(async (req, res, next) => {
  const { id } = req.params;
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    req.session.error_msg = 'Invalid referral ID.';
    return res.redirect('/admin/referrals');
  }
  await referralService.softDeleteReferral(id);
  req.session.success_msg = 'Referral record soft-deleted successfully.';
  res.redirect('/admin/referrals');
});

/**
 * Admin Restore Soft-Deleted Referral
 */
export const restoreReferral = catchAsync(async (req, res, next) => {
  const { id } = req.params;
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    req.session.error_msg = 'Invalid referral ID.';
    return res.redirect('/admin/referrals');
  }
  await referralService.restoreReferral(id);
  req.session.success_msg = 'Referral record restored successfully.';
  res.redirect('/admin/referrals');
});
