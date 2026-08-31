const express = require('express');
const router = express.Router();
const checkoutController = require('../controllers/checkoutController');
const { isAuthenticated } = require('../middleware/auth/authMiddleware');
const nocache = require('../middleware/security/nocache');
const { placeOrderValidation } = require('../validations/orderValidation');
const validateRequest = require('../middleware/validation/validateRequest');

router.use(isAuthenticated, nocache);

router.get('/', checkoutController.getCheckoutPage);
router.post('/place-order', placeOrderValidation, validateRequest('/checkout'), checkoutController.postPlaceOrder);
router.get('/success/:orderId', checkoutController.getOrderSuccess);

module.exports = router;
