import express from 'express';
import * as cartController from '../../controllers/user/cartController.js';
import { isAuthenticated } from '../../middleware/auth/authMiddleware.js';
import {
  addToCartValidation,
  updateCartValidation,
  removeFromCartValidation,
} from '../../validations/user/shopValidation.js';

const router = express.Router();

router.use(isAuthenticated);

router.get('/', cartController.getCart);
router.post('/add', addToCartValidation, cartController.addToCart);
router.post('/buy-now', addToCartValidation, cartController.postBuyNow);
router.patch('/update', updateCartValidation, cartController.updateQuantity);
router.post('/remove', removeFromCartValidation, cartController.removeFromCart);
router.post('/select-items', cartController.updateItemSelection);

export default router;
