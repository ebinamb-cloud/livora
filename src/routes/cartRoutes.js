const express = require('express');
const router = express.Router();
const cartController = require('../controllers/cartController');
const { isAuthenticated } = require('../middleware/auth/authMiddleware');
const { addToCartValidation, updateCartValidation, removeFromCartValidation } = require('../validations/shopValidation');
const validateRequest = require('../middleware/validation/validateRequest');

router.use(isAuthenticated);

router.get('/', cartController.getCart);
router.post('/add', addToCartValidation, validateRequest('/cart'), cartController.addToCart);
router.post('/update', updateCartValidation, validateRequest('/cart'), cartController.updateQuantity);
router.post('/remove', removeFromCartValidation, validateRequest('/cart'), cartController.removeFromCart);
router.post('/select-items', cartController.updateItemSelection);

module.exports = router;
