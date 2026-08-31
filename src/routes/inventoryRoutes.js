const express = require('express');
const router = express.Router();
const inventoryController = require('../controllers/inventoryController');
const { updateStockValidation } = require('../validations/inventoryValidation');
const validateRequest = require('../middleware/validation/validateRequest');

router.get('/', inventoryController.getInventory);
router.post('/update', updateStockValidation, validateRequest(), inventoryController.updateStock);

module.exports = router;
