const couponService = require('../services/couponService');
const catchAsync = require('../utils/catchAsync');
const { validationResult } = require('express-validator');
const { isAjaxRequest } = require('../utils/httpHelpers');

exports.getCoupons = catchAsync(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 5;
  const search = (req.query.search || '').trim();
  const sort = req.query.sort || 'newest';

  const data = await couponService.getAdminCoupons({ search, sort, page, limit });

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;
  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  res.render('admin/coupons/index', {
    title: 'Coupon Management - Livora Admin',
    coupons: data.coupons,
    currentPage: data.currentPage,
    totalPages: data.totalPages,
    totalCoupons: data.totalCoupons,
    search,
    sort,
    limit: data.limit,
    startIndex: data.skip,
    success_msg,
    error_msg,
    layout: 'layouts/admin-layout',
    path: '/admin/coupons'
  });
});

exports.getAddCoupon = (req, res) => {
  const oldInput = req.session.oldInput || {};
  delete req.session.oldInput;
  const errors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;
  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  res.render('admin/coupons/add', {
    title: 'Add New Coupon - Livora Admin',
    oldInput,
    errors,
    success_msg,
    error_msg,
    layout: 'layouts/admin-layout',
    path: '/admin/coupons'
  });
};

exports.postAddCoupon = catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).render('admin/coupons/add', {
      title: 'Add New Coupon - Livora Admin',
      oldInput: req.body,
      errors: errors.array(),
      error_msg: null,
      success_msg: null,
      layout: 'layouts/admin-layout',
      path: '/admin/coupons'
    });
  }

  try {
    const coupon = await couponService.createCoupon(req.body);
    req.session.success_msg = `Coupon "${coupon.code}" created successfully!`;
    return req.session.save(() => res.redirect('/admin/coupons'));
  } catch (err) {
    return res.status(400).render('admin/coupons/add', {
      title: 'Add New Coupon - Livora Admin',
      oldInput: req.body,
      errors: [{ path: 'code', msg: err.message }],
      error_msg: null,
      success_msg: null,
      layout: 'layouts/admin-layout',
      path: '/admin/coupons'
    });
  }
});

exports.getEditCoupon = catchAsync(async (req, res) => {
  const coupon = await couponService.getCouponById(req.params.id);
  if (!coupon) {
    req.session.error_msg = 'Coupon not found.';
    return res.redirect('/admin/coupons');
  }

  const oldInput = req.session.oldInput || {};
  delete req.session.oldInput;
  const errors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;
  const error_msg = errors.length > 0 ? null : (req.session.error_msg || null);
  delete req.session.error_msg;

  res.render('admin/coupons/edit', {
    title: `Edit Coupon #${coupon.code} - Livora Admin`,
    coupon,
    oldInput,
    errors,
    success_msg,
    error_msg,
    layout: 'layouts/admin-layout',
    path: '/admin/coupons'
  });
});

exports.postEditCoupon = catchAsync(async (req, res) => {
  const couponId = req.params.id;
  const coupon = await couponService.getCouponById(couponId);
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    return res.status(400).render('admin/coupons/edit', {
      title: `Edit Coupon #${coupon ? coupon.code : ''} - Livora Admin`,
      coupon: coupon || { _id: couponId },
      oldInput: req.body,
      errors: errors.array(),
      error_msg: null,
      success_msg: null,
      layout: 'layouts/admin-layout',
      path: '/admin/coupons'
    });
  }

  try {
    const updatedCoupon = await couponService.updateCoupon(couponId, req.body);
    req.session.success_msg = `Coupon "${updatedCoupon.code}" updated successfully!`;
    return req.session.save(() => res.redirect('/admin/coupons'));
  } catch (err) {
    return res.status(400).render('admin/coupons/edit', {
      title: `Edit Coupon #${coupon ? coupon.code : ''} - Livora Admin`,
      coupon: coupon || { _id: couponId },
      oldInput: req.body,
      errors: [{ path: 'code', msg: err.message }],
      error_msg: null,
      success_msg: null,
      layout: 'layouts/admin-layout',
      path: '/admin/coupons'
    });
  }
});

exports.softDeleteCoupon = async (req, res) => {
  try {
    const coupon = await couponService.softDeleteCoupon(req.params.id);
    if (!coupon) {
      if (req.xhr) {
        return res.status(404).json({ success: false, message: 'Invalid coupon ID or coupon not found.' });
      }
      req.session.error_msg = 'Invalid coupon ID or coupon not found.';
      return res.redirect(req.get('Referrer') || '/admin/coupons');
    }

    if (req.xhr) {
      return res.json({ success: true, message: `Coupon "${coupon.code}" deleted successfully.` });
    }

    req.session.success_msg = `Coupon "${coupon.code}" deleted successfully.`;
    res.redirect(req.get('Referrer') || '/admin/coupons');
  } catch (err) {
    console.error('Error soft deleting coupon:', err);
    if (req.xhr) {
      return res.status(500).json({ success: false, message: 'Unable to delete coupon. Please try again.' });
    }
    req.session.error_msg = 'Unable to delete coupon. Please try again.';
    res.redirect(req.get('Referrer') || '/admin/coupons');
  }
};

exports.restoreCoupon = async (req, res) => {
  try {
    const coupon = await couponService.restoreCoupon(req.params.id);
    if (!coupon) {
      if (req.xhr) {
        return res.status(404).json({ success: false, message: 'Invalid coupon ID or coupon not found.' });
      }
      req.session.error_msg = 'Invalid coupon ID or coupon not found.';
      return res.redirect(req.get('Referrer') || '/admin/coupons');
    }

    if (req.xhr) {
      return res.json({ success: true, message: `Coupon "${coupon.code}" restored successfully.` });
    }

    req.session.success_msg = `Coupon "${coupon.code}" restored successfully.`;
    res.redirect(req.get('Referrer') || '/admin/coupons');
  } catch (err) {
    console.error('Error restoring coupon:', err);
    if (req.xhr) {
      return res.status(500).json({ success: false, message: 'Unable to restore coupon. Please try again.' });
    }
    req.session.error_msg = 'Unable to restore coupon. Please try again.';
    res.redirect(req.get('Referrer') || '/admin/coupons');
  }
};

exports.postDeleteCoupon = exports.softDeleteCoupon;
exports.postRestoreCoupon = exports.restoreCoupon;

// Legacy handler support
exports.getCouponsPage = exports.getCoupons;
exports.postCreateCoupon = exports.postAddCoupon;
