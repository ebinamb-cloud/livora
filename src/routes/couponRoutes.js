const express = require('express');
const router = express.Router();
const adminCouponController = require('../controllers/adminCouponController');

const {
  addCouponValidation,
  editCouponValidation
} = require('../validations/couponValidation');

const validateRequest = require('../middleware/validation/validateRequest');

// ─── Coupon Routes (Admin) ──────────────────────────────────────────────────

router.get('/', adminCouponController.getCoupons);

router.get('/add', adminCouponController.getAddCoupon);
router.post('/add', addCouponValidation, adminCouponController.postAddCoupon);

router.get('/edit/:id', adminCouponController.getEditCoupon);
router.post('/edit/:id', editCouponValidation, adminCouponController.postEditCoupon);

// Legacy create endpoint fallback
router.post('/create', addCouponValidation, adminCouponController.postAddCoupon);

// Delete route (POST & PATCH fallbacks)
router.patch('/:id/delete', adminCouponController.postDeleteCoupon);
router.post('/:id/delete', adminCouponController.postDeleteCoupon);
router.post('/delete/:id', adminCouponController.postDeleteCoupon);
router.patch('/delete/:id', adminCouponController.postDeleteCoupon);

// Restore route (POST & PATCH fallbacks)
router.patch('/:id/restore', adminCouponController.postRestoreCoupon);
router.post('/:id/restore', adminCouponController.postRestoreCoupon);
router.post('/restore/:id', adminCouponController.postRestoreCoupon);
router.patch('/restore/:id', adminCouponController.postRestoreCoupon);

module.exports = router;
