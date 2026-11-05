import express from 'express';
import * as adminOrderController from '../../controllers/admin/adminOrderController.js';
import {
  updateStatusValidation,
  requestDecisionValidation,
} from '../../validations/admin/adminOrderValidation.js';

const router = express.Router();

router.get('/', adminOrderController.getOrders);

router.get('/cancellation-requests', adminOrderController.getCancellationRequests);
router.get('/return-requests', adminOrderController.getReturnRequests);

router.get('/:id', adminOrderController.getOrderDetails);

router.all('/:id/cancel', adminOrderController.blockAdminOrderCancellation);
router.all('/:id/items/:itemId/cancel', adminOrderController.blockAdminItemCancellation);
router.patch('/:id/status', updateStatusValidation, adminOrderController.updateOrderStatus);
router.post('/:id/status', updateStatusValidation, adminOrderController.updateOrderStatus);

router.patch('/:id/items/:itemId/status', updateStatusValidation, adminOrderController.updateItemStatus);
router.post('/:id/items/:itemId/status', updateStatusValidation, adminOrderController.updateItemStatus);

router.patch('/:id/items/:itemId/return-status', adminOrderController.updateReturnStatus);
router.post('/:id/items/:itemId/return-status', adminOrderController.updateReturnStatus);

router.post(
  '/cancellation/:id/items/:itemId/:action',
  requestDecisionValidation,
  adminOrderController.handleCancellationRequest
);

router.post(
  '/return/:id/items/:itemId/:action',
  requestDecisionValidation,
  adminOrderController.handleReturnRequest
);

export default router;
