const walletService = require('../services/walletService');
const referralService = require('../services/referralService');
const catchAsync = require('../utils/catchAsync');

/**
 * Get User Wallet Dashboard & Referral Information
 */
exports.getWalletPage = catchAsync(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const { walletBalance, transactions, currentPage, totalPages, totalCount } = await walletService.getWalletData(req.user._id, page, 5);
  const referralData = await referralService.getUserReferralData(req.user, req);

  const oldInput = req.session.oldInput || {};
  delete req.session.oldInput;

  const errors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  const success_msg = req.session.success_msg || null;
  delete req.session.success_msg;
  const error_msg = req.session.error_msg || null;
  delete req.session.error_msg;

  res.render('user/wallet', {
    title: 'My Wallet - Livora',
    walletBalance,
    transactions,
    currentPage,
    totalPages,
    totalCount,
    referralData,
    user: req.user,
    path: '/wallet',
    oldInput,
    errors,
    success_msg,
    error_msg
  });
});

/**
 * Handle Bank Account Withdrawal Request
 */
exports.postBankWithdrawal = catchAsync(async (req, res) => {
  const { accountNumber, confirmAccountNumber, holderName, bankName, ifsc, amount } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  try {
    if (accountNumber !== confirmAccountNumber) {
      throw new Error('Account number and confirm account number do not match.');
    }

    const result = await walletService.requestBankWithdrawal(req.user._id, {
      accountNumber,
      holderName,
      bankName,
      ifsc,
      amount
    });

    if (isAjax) {
      return res.json({
        success: true,
        message: result.message,
        remainingBalance: result.remainingBalance
      });
    }

    req.session.success_msg = result.message;
    res.redirect('/wallet');
  } catch (err) {
    const errorMsg = err.message || 'Failed to process bank withdrawal request.';

    if (isAjax) {
      return res.status(400).json({
        success: false,
        message: errorMsg
      });
    }

    req.session.error_msg = errorMsg;
    res.redirect('/wallet');
  }
});
