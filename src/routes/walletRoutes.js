const express = require('express');
const router = express.Router();
const walletController = require('../controllers/walletController');
const { isAuthenticated } = require('../middleware/auth/authMiddleware');
const nocache = require('../middleware/security/nocache');

const { bankWithdrawalValidation, addMoneyValidation } = require('../validations/walletValidation');
const validateRequest = require('../middleware/validation/validateRequest');

router.use(isAuthenticated, nocache);

router.get('/', walletController.getWalletPage);
router.post('/withdraw', bankWithdrawalValidation, validateRequest('/wallet'), walletController.postBankWithdrawal);
router.post('/add-money', addMoneyValidation, validateRequest('/wallet'), walletController.postAddMoney);

module.exports = router;
