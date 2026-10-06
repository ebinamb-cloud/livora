import express from 'express';
import * as adminCouponController from '../../controllers/admin/adminCouponController.js';

import {
  addCouponValidation,
  editCouponValidation,
} from '../../validations/admin/couponValidation.js';

const router = express.Router();

// ─── Coupon Routes (Admin) ──────────────────────────────────────────────────

router.get('/', adminCouponController.getCoupons);

router.get('/add', adminCouponController.getAddCoupon);
router.post('/add', addCouponValidation, adminCouponController.postAddCoupon);

router.get('/edit/:id', adminCouponController.getEditCoupon);
router.put('/edit/:id', editCouponValidation, adminCouponController.postEditCoupon);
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

export default router;
