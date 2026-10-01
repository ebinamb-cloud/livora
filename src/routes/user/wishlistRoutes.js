import express from 'express';
import * as wishlistController from '../../controllers/user/wishlistController.js';
import { isAuthenticated } from '../../middleware/auth/authMiddleware.js';

const router = express.Router();

router.use(isAuthenticated);

router.get('/', wishlistController.getWishlist);
router.post('/toggle', wishlistController.toggleWishlist);
router.post('/remove', wishlistController.removeFromWishlist);

export default router;
