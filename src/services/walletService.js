const User = require('../models/User');
const AppError = require('../utils/AppError');

/**
 * Get wallet data for user
 */
exports.getWalletData = async (userId, page = 1, limit = 5) => {
  const user = await User.findById(userId).select('walletBalance walletTransactions');
  if (!user) throw new AppError('User not found', 404);

  const allTransactions = (user.walletTransactions || []).sort(
    (a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt)
  );

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 5);
  const totalCount = allTransactions.length;
  const totalPages = Math.ceil(totalCount / limitNum) || 1;
  const skip = (pageNum - 1) * limitNum;

  const transactions = allTransactions.slice(skip, skip + limitNum);

  return {
    walletBalance: user.walletBalance || 0,
    transactions,
    currentPage: pageNum,
    totalPages,
    totalCount,
    limit: limitNum
  };
};

/**
 * Credit funds to user wallet
 */
exports.creditWallet = async (userId, amount, description, reason = '', orderId = null, session = null) => {
  const numericAmount = Number(amount);
  if (isNaN(numericAmount) || numericAmount <= 0) {
    throw new AppError('Invalid credit amount.', 400);
  }

  const roundedAmount = Math.round(numericAmount * 100) / 100;
  const updateData = {
    $inc: { walletBalance: roundedAmount },
    $push: {
      walletTransactions: {
        $each: [
          {
            amount: roundedAmount,
            type: 'credit',
            description,
            reason: reason || description,
            orderId: orderId ? String(orderId) : null,
            date: new Date()
          }
        ],
        $position: 0
      }
    }
  };

  const options = { returnDocument: 'after', runValidators: true };
  if (session) options.session = session;

  const user = await User.findByIdAndUpdate(userId, updateData, options);
  if (!user) throw new AppError('User not found for wallet credit.', 404);

  return user;
};

/**
 * Debit funds from user wallet
 */
exports.debitWallet = async (userId, amount, description, reason = '', orderId = null, session = null) => {
  const numericAmount = Number(amount);
  if (isNaN(numericAmount) || numericAmount <= 0) {
    throw new AppError('Invalid debit amount.', 400);
  }

  const roundedAmount = Math.round(numericAmount * 100) / 100;

  // Check current balance
  const currentUser = await User.findById(userId).session(session || null);
  if (!currentUser) throw new AppError('User not found.', 404);
  if ((currentUser.walletBalance || 0) < roundedAmount) {
    throw new AppError(`Insufficient wallet balance. Available balance: ₹${(currentUser.walletBalance || 0).toFixed(2)}`, 400);
  }

  const updateData = {
    $inc: { walletBalance: -roundedAmount },
    $push: {
      walletTransactions: {
        $each: [
          {
            amount: roundedAmount,
            type: 'debit',
            description,
            reason: reason || description,
            orderId: orderId ? String(orderId) : null,
            date: new Date()
          }
        ],
        $position: 0
      }
    }
  };

  const options = { returnDocument: 'after', runValidators: true };
  if (session) options.session = session;

  const updatedUser = await User.findByIdAndUpdate(userId, updateData, options);
  return updatedUser;
};

/**
 * Request Bank Withdrawal from Wallet
 */
exports.requestBankWithdrawal = async (userId, { accountNumber, holderName, bankName, ifsc, amount }) => {
  if (!accountNumber || !holderName || !bankName || !ifsc) {
    throw new AppError('Please provide complete bank account details.', 400);
  }

  const numericAmount = Number(amount);
  if (isNaN(numericAmount) || numericAmount <= 0) {
    throw new AppError('Withdrawal amount must be greater than 0.', 400);
  }

  const cleanAcc = String(accountNumber).trim();
  const maskedAcc = cleanAcc.length > 4 ? `****${cleanAcc.slice(-4)}` : cleanAcc;

  const description = `Bank Transfer Withdrawal to ${bankName.trim()} (A/C: ${maskedAcc})`;
  const reason = 'Transfer Wallet Balance to Bank Account';

  const updatedUser = await exports.debitWallet(userId, numericAmount, description, reason);

  return {
    success: true,
    remainingBalance: updatedUser.walletBalance,
    message: `Successfully transferred ₹${numericAmount.toFixed(2)} to your bank account (${maskedAcc}).`
  };
};
