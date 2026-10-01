import express from 'express';
import * as checkoutController from '../../controllers/user/checkoutController.js';
import { isAuthenticated } from '../../middleware/auth/authMiddleware.js';
import nocache from '../../middleware/security/nocache.js';
import { placeOrderValidation } from '../../validations/user/orderValidation.js';
import { applyCouponValidation } from '../../validations/admin/couponValidation.js';

const router = express.Router();

router.use(isAuthenticated, nocache);

router.get('/', checkoutController.getCheckoutPage);
router.post('/place-order', placeOrderValidation, checkoutController.postPlaceOrder);
router.post('/apply-coupon', applyCouponValidation, checkoutController.postApplyCoupon);
router.post('/remove-coupon', checkoutController.postRemoveCoupon);
router.post('/verify-payment', checkoutController.postVerifyPayment);
router.post('/retry-payment/:orderId', checkoutController.postRetryPayment);

router.get('/payment-success/:orderId', checkoutController.getPaymentSuccessPage);
router.get('/payment-failure/:orderId', checkoutController.getPaymentFailurePage);
router.get('/success/:orderId', checkoutController.getOrderSuccess);

export default router;
