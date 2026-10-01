import express from 'express';
import * as shopController from '../../controllers/user/shopController.js';

const router = express.Router();

router.get('/shop', shopController.getShopPage);
router.get('/collections', shopController.getCollectionsPage);
router.get('/support', shopController.getSupportPage);
router.get('/shop/product/:id', shopController.getProductDetails);
router.get('/product/:id', shopController.getProductDetails);

export default router;
