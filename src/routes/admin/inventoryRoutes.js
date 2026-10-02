import express from 'express';
import * as inventoryController from '../../controllers/admin/inventoryController.js';
import { updateStockValidation } from '../../validations/admin/inventoryValidation.js';

const router = express.Router();

router.get('/', inventoryController.getInventory);
router.patch('/update', updateStockValidation, inventoryController.updateStock);

export default router;
