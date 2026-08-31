const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { isAuthenticated } = require('../middleware/auth/authMiddleware');
const nocache = require('../middleware/security/nocache');
const { cancelOrderValidation, returnOrderValidation } = require('../validations/orderValidation');
const validateRequest = require('../middleware/validation/validateRequest');

router.use(isAuthenticated, nocache);

router.get('/', orderController.getOrders);
router.get('/:id', orderController.getOrderDetails);

router.post('/:id/cancel', cancelOrderValidation, validateRequest(), orderController.postCancelOrder);
router.post('/:id/cancel-item/:itemId', cancelOrderValidation, validateRequest(), orderController.postCancelItem);

router.post('/:id/return', returnOrderValidation, validateRequest(), orderController.postReturnOrder);
router.post('/:id/return-item/:itemId', returnOrderValidation, validateRequest(), orderController.postReturnItem);

router.get('/:id/invoice', orderController.downloadInvoice);

module.exports = router;
