import * as referralService from '../../services/user/referralService.js';
import User from '../../models/User.js';
import catchAsync from '../../utils/catchAsync.js';
import AppError from '../../utils/AppError.js';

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

  const successMsg = req.session.success_msg || null;
  const errorMsg = req.session.error_msg || null;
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
 * Admin Approve Referral (Credits ₹100 to Referrer's wallet & marks referral completed)
 */
export const approveReferral = catchAsync(async (req, res, next) => {
  const { id } = req.params;
  try {
    const referral = await referralService.approveReferral(id);
    const referrerName = referral.referrer ? referral.referrer.name : 'Referrer';
    req.session.success_msg = `Referral approved successfully! ₹${referral.rewardAmount || 100} has been credited to ${referrerName}'s wallet.`;
  } catch (error) {
    req.session.error_msg = error.message || 'Unable to approve referral.';
  }
  res.redirect('/admin/referrals');
});

/**
 * Admin Reject / Cancel Referral (Marks referral cancelled, no reward credited)
 */
export const rejectReferral = catchAsync(async (req, res, next) => {
  const { id } = req.params;
  try {
    await referralService.rejectReferral(id);
    req.session.success_msg = 'Referral has been rejected/cancelled.';
  } catch (error) {
    req.session.error_msg = error.message || 'Unable to reject referral.';
  }
  res.redirect('/admin/referrals');
});

/**
 * Admin Soft Delete Referral
 */
export const softDeleteReferral = catchAsync(async (req, res, next) => {
  const { id } = req.params;
  await referralService.softDeleteReferral(id);
  req.session.success_msg = 'Referral record soft-deleted successfully.';
  res.redirect('/admin/referrals');
});

/**
 * Admin Restore Soft-Deleted Referral
 */
export const restoreReferral = catchAsync(async (req, res, next) => {
  const { id } = req.params;
  await referralService.restoreReferral(id);
  req.session.success_msg = 'Referral record restored successfully.';
  res.redirect('/admin/referrals');
});
