import * as walletService from '../../services/user/walletService.js';
import * as referralService from '../../services/user/referralService.js';
import catchAsync from '../../utils/catchAsync.js';

/**
 * Get User Wallet Dashboard & Referral Information
 */
export const getWalletPage = catchAsync(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const { walletBalance, transactions, currentPage, totalPages, totalCount } =
    await walletService.getWalletData(req.user._id, page, 5);
  const referralData = await referralService.getUserReferralData(req.user, req);

  const oldInput = req.session.oldInput || {};
  delete req.session.oldInput;

  const errors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  const activeModal = req.session.activeModal || null;
  delete req.session.activeModal;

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
    activeModal,
    success_msg,
    error_msg,
  });
});

/**
 * Handle Bank Account Withdrawal Request
 */
export const postBankWithdrawal = catchAsync(async (req, res) => {
  const {
    accountNumber,
    confirmAccountNumber,
    holderName,
    bankName,
    ifsc,
    amount,
    idempotencyKey,
  } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  try {
    if (accountNumber !== confirmAccountNumber) {
      throw new Error('Account number and confirm account number do not match.');
    }

    // Idempotency check
    const txnKey = idempotencyKey ? `withdraw_${idempotencyKey}` : null;
    if (txnKey && req.session.processedTxns && req.session.processedTxns.includes(txnKey)) {
      if (isAjax)
        return res.json({ success: true, message: 'Withdrawal request already processed.' });
      req.session.success_msg = 'Withdrawal request already processed.';
      return res.redirect('/wallet');
    }

    const result = await walletService.requestBankWithdrawal(req.user._id, {
      accountNumber,
      holderName,
      bankName,
      ifsc,
      amount,
    });

    if (txnKey) {
      req.session.processedTxns = req.session.processedTxns || [];
      req.session.processedTxns.push(txnKey);
    }

    if (isAjax) {
      return res.json({
        success: true,
        message: result.message,
        remainingBalance: result.remainingBalance,
      });
    }

    req.session.success_msg = result.message;
    res.redirect('/wallet');
  } catch (err) {
    const errorMsg = err.message || 'Failed to process bank withdrawal request.';

    if (isAjax) {
      return res.status(400).json({
        success: false,
        message: errorMsg,
      });
    }

    req.session.error_msg = errorMsg;
    res.redirect('/wallet');
  }
});

/**
 * Handle Add Money to Wallet
 */
export const postAddMoney = catchAsync(async (req, res) => {
  const { amount, idempotencyKey } = req.body;
  const isAjax =
    req.xhr ||
    req.headers['x-requested-with'] === 'XMLHttpRequest' ||
    (req.headers.accept && req.headers.accept.includes('application/json'));

  const numericAmount = parseFloat(amount);
  if (isNaN(numericAmount) || numericAmount <= 0) {
    if (isAjax) return res.status(400).json({ success: false, message: 'Invalid deposit amount.' });
    req.session.error_msg = 'Invalid deposit amount.';
    return res.redirect('/wallet');
  }

  // Idempotency check
  const txnKey = idempotencyKey ? `add_${idempotencyKey}` : null;
  if (txnKey && req.session.processedTxns && req.session.processedTxns.includes(txnKey)) {
    if (isAjax)
      return res.json({ success: true, message: 'Amount already credited to your wallet.' });
    req.session.success_msg = `Amount ₹${numericAmount.toFixed(2)} already credited to your wallet.`;
    return res.redirect('/wallet');
  }

  const result = await walletService.creditWallet(
    req.user._id,
    numericAmount,
    'Added funds to wallet',
    'Deposit via Add Money'
  );

  if (txnKey) {
    req.session.processedTxns = req.session.processedTxns || [];
    req.session.processedTxns.push(txnKey);
  }

  const successMessage = `Successfully added ₹${numericAmount.toFixed(2)} to your wallet!`;

  if (isAjax) {
    return res.json({
      success: true,
      message: successMessage,
      walletBalance: result.walletBalance,
    });
  }

  req.session.success_msg = successMessage;
  res.redirect('/wallet');
});
