const express = require('express');
const router = express.Router();
const wishlistController = require('../controllers/wishlistController');
const { isAuthenticated } = require('../middleware/auth/authMiddleware');

router.use(isAuthenticated);

router.get('/', wishlistController.getWishlist);
router.post('/toggle', wishlistController.toggleWishlist);
router.post('/remove', wishlistController.removeFromWishlist);

module.exports = router;
