import User from '../../models/User.js';
import AppError from '../../utils/AppError.js';

/**
 * Get wallet data for user
 */
export const getWalletData = async (userId, page = 1, limit = 5) => {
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
    limit: limitNum,
  };
};

/**
 * Calculate user's total Add Money wallet credits for the current calendar day.
 */
export const getTodayAddMoneyTotal = async (userId) => {
  const user = await User.findById(userId).select('walletTransactions');
  if (!user || !user.walletTransactions) return 0;

  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  let todayTotal = 0;
  for (const tx of user.walletTransactions) {
    if (tx.type !== 'credit') continue;

    const txDate = new Date(tx.date || tx.createdAt);
    if (txDate < startOfDay || txDate > endOfDay) continue;

    const desc = (tx.description || '').toLowerCase();
    const reasonStr = (tx.reason || '').toLowerCase();

    const isAddMoney =
      (desc.includes('added funds') ||
        desc.includes('add money') ||
        reasonStr.includes('deposit via add money') ||
        reasonStr.includes('add money')) &&
      !reasonStr.includes('refund') &&
      !reasonStr.includes('referral') &&
      !reasonStr.includes('cancellation') &&
      !reasonStr.includes('return') &&
      !desc.includes('refund') &&
      !desc.includes('referral');

    if (isAddMoney) {
      todayTotal += Number(tx.amount || 0);
    }
  }

  return todayTotal;
};

/**
 * Credit funds to user wallet
 */
export const creditWallet = async (
  userId,
  amount,
  description,
  reason = '',
  orderId = null,
  session = null
) => {
  const numericAmount = Number(amount);
  if (isNaN(numericAmount) || numericAmount <= 0) {
    throw new AppError('Invalid credit amount.', 400);
  }

  const roundedAmount = Math.round(numericAmount * 100) / 100;

  const descLower = (description || '').toLowerCase();
  const reasonLower = (reason || '').toLowerCase();
  const isAddMoney =
    (descLower.includes('added funds') ||
      descLower.includes('add money') ||
      reasonLower.includes('deposit via add money') ||
      reasonLower.includes('add money')) &&
    !reasonLower.includes('refund') &&
    !reasonLower.includes('referral') &&
    !reasonLower.includes('cancellation') &&
    !reasonLower.includes('return');

  if (isAddMoney) {
    const todayTotal = await getTodayAddMoneyTotal(userId);
    if (todayTotal + roundedAmount > 50000) {
      throw new AppError('You can add a maximum of ₹50,000 to your wallet per day.', 400);
    }
  }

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
            date: new Date(),
          },
        ],
        $position: 0,
      },
    },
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
export const debitWallet = async (
  userId,
  amount,
  description,
  reason = '',
  orderId = null,
  session = null
) => {
  const numericAmount = Number(amount);
  if (isNaN(numericAmount) || numericAmount <= 0) {
    throw new AppError('Invalid debit amount.', 400);
  }

  const roundedAmount = Math.round(numericAmount * 100) / 100;

  // Check current balance
  const currentUser = await User.findById(userId).session(session || null);
  if (!currentUser) throw new AppError('User not found.', 404);
  if ((currentUser.walletBalance || 0) < roundedAmount) {
    throw new AppError(
      `Insufficient wallet balance. Available balance: ₹${(currentUser.walletBalance || 0).toFixed(2)}`,
      400
    );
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
            date: new Date(),
          },
        ],
        $position: 0,
      },
    },
  };

  const options = { returnDocument: 'after', runValidators: true };
  if (session) options.session = session;

  const updatedUser = await User.findByIdAndUpdate(userId, updateData, options);
  return updatedUser;
};

/**
 * Request Bank Withdrawal from Wallet
 */
export const requestBankWithdrawal = async (
  userId,
  { accountNumber, holderName, bankName, ifsc, amount }
) => {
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

  const updatedUser = await debitWallet(userId, numericAmount, description, reason);

  return {
    success: true,
    remainingBalance: updatedUser.walletBalance,
    message: `Successfully transferred ₹${numericAmount.toFixed(2)} to your bank account (${maskedAcc}).`,
  };
};
