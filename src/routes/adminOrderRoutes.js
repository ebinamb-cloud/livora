const express = require('express');
const router = express.Router();
const adminOrderController = require('../controllers/adminOrderController');
const { updateStatusValidation, requestDecisionValidation } = require('../validations/adminOrderValidation');
const validateRequest = require('../middleware/validation/validateRequest');

router.get('/', adminOrderController.getOrders);

router.get('/cancellation-requests', adminOrderController.getCancellationRequests);
router.get('/return-requests', adminOrderController.getReturnRequests);

router.get('/:id', adminOrderController.getOrderDetails);
router.post('/:id/status', updateStatusValidation, validateRequest(), adminOrderController.updateOrderStatus);

router.post('/:id/items/:itemId/status', adminOrderController.updateItemStatus);
router.post('/:id/items/:itemId/return-status', adminOrderController.updateReturnStatus);

router.post(
  '/cancellation/:id/items/:itemId/:action',
  requestDecisionValidation,
  validateRequest(),
  adminOrderController.handleCancellationRequest
);

router.post(
  '/return/:id/items/:itemId/:action',
  requestDecisionValidation,
  validateRequest(),
  adminOrderController.handleReturnRequest
);

module.exports = router;
