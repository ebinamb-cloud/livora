import express from 'express';
import * as orderController from '../../controllers/user/orderController.js';
import { isAuthenticated } from '../../middleware/auth/authMiddleware.js';
import nocache from '../../middleware/security/nocache.js';
import {
  cancelOrderValidation,
  returnOrderValidation,
} from '../../validations/user/orderValidation.js';

const router = express.Router();

router.use(isAuthenticated, nocache);

router.get('/', orderController.getOrders);
router.get('/:id', orderController.getOrderDetails);

router.post('/:id/cancel', cancelOrderValidation, orderController.postCancelOrder);
router.post('/:id/cancel-item/:itemId', cancelOrderValidation, orderController.postCancelItem);

router.post('/:id/return', returnOrderValidation, orderController.postReturnOrder);
router.post('/:id/return-item/:itemId', returnOrderValidation, orderController.postReturnItem);

router.get('/:id/invoice', orderController.downloadInvoice);

export default router;
