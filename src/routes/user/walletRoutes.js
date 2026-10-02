import express from 'express';
import * as walletController from '../../controllers/user/walletController.js';
import { isAuthenticated } from '../../middleware/auth/authMiddleware.js';
import nocache from '../../middleware/security/nocache.js';

import {
  bankWithdrawalValidation,
  addMoneyValidation,
} from '../../validations/user/walletValidation.js';

const router = express.Router();

router.use(isAuthenticated, nocache);

router.get('/', walletController.getWalletPage);
router.post('/withdraw', bankWithdrawalValidation, walletController.postBankWithdrawal);
router.post('/add-money', addMoneyValidation, walletController.postAddMoney);

export default router;
