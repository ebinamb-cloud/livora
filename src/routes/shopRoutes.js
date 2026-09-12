const express = require('express');
const router = express.Router();
const shopController = require('../controllers/shopController');

router.get('/shop', shopController.getShopPage);
router.get('/collections', shopController.getCollectionsPage);
router.get('/support', shopController.getSupportPage);
router.get('/shop/product/:id', shopController.getProductDetails);
router.get('/product/:id', shopController.getProductDetails);

module.exports = router;
