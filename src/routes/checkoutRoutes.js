const express = require('express');
const router = express.Router();
const checkoutController = require('../controllers/checkoutController');
const { isAuthenticated } = require('../middleware/auth/authMiddleware');
const nocache = require('../middleware/security/nocache');
const { placeOrderValidation } = require('../validations/orderValidation');
const { applyCouponValidation } = require('../validations/couponValidation');
const validateRequest = require('../middleware/validation/validateRequest');

router.use(isAuthenticated, nocache);

router.get('/', checkoutController.getCheckoutPage);
router.post('/place-order', placeOrderValidation, validateRequest('/checkout'), checkoutController.postPlaceOrder);
router.post('/apply-coupon', applyCouponValidation, validateRequest('/checkout'), checkoutController.postApplyCoupon);
router.post('/remove-coupon', checkoutController.postRemoveCoupon);
router.post('/verify-payment', checkoutController.postVerifyPayment);
router.post('/retry-payment/:orderId', checkoutController.postRetryPayment);

router.get('/payment-success/:orderId', checkoutController.getPaymentSuccessPage);
router.get('/payment-failure/:orderId', checkoutController.getPaymentFailurePage);
router.get('/success/:orderId', checkoutController.getOrderSuccess);

module.exports = router;
