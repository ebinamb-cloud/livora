import mongoose from 'mongoose';
import Referral from '../../models/Referral.js';
import User from '../../models/User.js';
import * as walletService from './walletService.js';
import AppError from '../../utils/AppError.js';

/**
 * Validate referral code on server
 */
export const validateReferralCode = async (code) => {
  if (!code) return false;
  const referrer = await User.findOne({ referralCode: String(code).trim().toUpperCase() });
  return !!referrer;
};

/**
 * Automatically create a PENDING Referral record when User B signs up & completes OTP.
 * - DOES NOT credit wallet balance.
 * - Wallet balance is credited ONLY after Admin Approval.
 * - Idempotent & Atomic (prevents duplicate referral records for the same referred user).
 * - Prevents self-referral.
 */
export const processReferral = async (referralCode, newUserId) => {
  if (!referralCode || !newUserId) return null;

  const code = String(referralCode).trim().toUpperCase();

  // 1. Find Referrer by code
  const referrer = await User.findOne({ referralCode: code });
  if (!referrer) return null;

  // 2. Prevent self referral
  if (referrer._id.toString() === newUserId.toString()) return null;

  // 3. Prevent duplicate referral record for the same referred user
  const existingReferral = await Referral.findOne({ referredUser: newUserId });
  if (existingReferral) return null;

  // 4. Atomic update to mark user as referral-processed
  const newUser = await User.findOneAndUpdate(
    { _id: newUserId, isReferralProcessed: { $ne: true } },
    { $set: { referredBy: code, isReferralProcessed: true } },
    { returnDocument: 'after' }
  );

  if (!newUser) return null;

  const rewardAmount = 100;

  // 5. Automatically create Referral document record with status Pending and rewardCredited FALSE
  const referral = new Referral({
    referrer: referrer._id,
    referredUser: newUserId,
    referralCode: code,
    rewardAmount,
    status: 'Pending',
    rewardCredited: false,
    rewardedAt: null,
  });
  await referral.save();

  return { referral, referrer, rewardAmount };
};

/**
 * Check if the current MongoDB connection supports multi-document transactions
 */
const deploymentSupportsTransactions = () => {
  const conn = mongoose.connection;
  if (!conn || conn.readyState !== 1) return false;
  const topoType = conn.client?.topology?.description?.type;
  // 'Single' indicates standalone MongoDB, which does not support transactions
  if (topoType === 'Single') return false;
  return true;
};

/**
 * Admin Approval Handler
 * - Validates referral ID
 * - Atomically ensures referral is currently PENDING (status in ['Pending', 'pending'])
 * - Changes referral status from 'Pending' to 'Approved'
 * - Credits ₹100 to Referrer's wallet (Type: credit, Description: Referral reward - Friend registered with your referral code, Reason: Referral Reward)
 * - Credits ₹50 to Referred User's wallet (Type: credit, Description: Referral signup bonus - Joined using referral code, Reason: Referral Bonus)
 * - Updates rewardCredited to TRUE, rewardedAt to Date.now
 * - Uses MongoDB transactions where supported to maintain data consistency
 * - Idempotent: Prevents duplicate approval / double crediting
 */
export const approveReferral = async (referralId) => {
  if (!referralId || !mongoose.Types.ObjectId.isValid(referralId)) {
    throw new AppError('Invalid referral ID.', 400);
  }

  const executeApproval = async (session) => {
    const options = { returnDocument: 'after' };
    if (session) options.session = session;

    // 1. Atomic status update (prevents concurrent double approval / double credit)
    const referral = await Referral.findOneAndUpdate(
      {
        _id: referralId,
        status: { $in: ['Pending', 'pending'] },
        isDeleted: { $ne: true },
      },
      {
        $set: {
          status: 'Approved',
          rewardCredited: true,
          rewardedAt: new Date(),
        },
      },
      options
    );

    if (!referral) {
      throw new AppError('Referral is not pending or has already been approved/processed.', 400);
    }

    const referrerId = referral.referrer?._id || referral.referrer;
    const referredUserId = referral.referredUser?._id || referral.referredUser;

    const [referrerUser, referredUser] = await Promise.all([
      User.findById(referrerId).session(session || null),
      User.findById(referredUserId).session(session || null),
    ]);

    if (!referrerUser) {
      throw new AppError('Referrer user not found.', 404);
    }
    if (!referredUser) {
      throw new AppError('Referred user not found.', 404);
    }

    const referrerRewardAmount = 100;
    const referredUserRewardAmount = 50;

    try {
      // 2. Credit Referrer wallet (₹100)
      await walletService.creditWallet(
        referrerId,
        referrerRewardAmount,
        'Referral reward - Friend registered with your referral code',
        'Referral Reward',
        null,
        session
      );

      // 3. Credit Referred User wallet (₹50)
      await walletService.creditWallet(
        referredUserId,
        referredUserRewardAmount,
        'Referral signup bonus - Joined using referral code',
        'Referral Bonus',
        null,
        session
      );
    } catch (creditErr) {
      // If running without transaction session (standalone MongoDB), execute compensating rollback
      if (!session) {
        await Referral.findByIdAndUpdate(referral._id, {
          status: 'Pending',
          rewardCredited: false,
          rewardedAt: null,
        });
        try {
          await walletService.debitWallet(
            referrerId,
            referrerRewardAmount,
            'Rollback: Referral approval failed',
            'Referral Reversal'
          );
        } catch (_) {
          // Ignore rollback error
        }
      }
      throw creditErr;
    }

    referral.referrer = referrerUser;
    referral.referredUser = referredUser;

    return referral;
  };

  // If the deployment does not support transactions (e.g. standalone MongoDB), execute directly
  if (!deploymentSupportsTransactions()) {
    return await executeApproval(null);
  }

  // Use MongoDB transaction where supported
  let session = null;
  try {
    session = await mongoose.startSession();
    session.startTransaction();
    const result = await executeApproval(session);
    await session.commitTransaction();
    return result;
  } catch (error) {
    if (session) {
      try {
        await session.abortTransaction();
      } catch (_) {
        // Ignore abort error
      }
      try {
        await session.endSession();
      } catch (_) {
        // Ignore endSession error
      }
      session = null;
    }

    const msg = error && error.message ? error.message : '';
    if (
      msg.includes('Transaction numbers are only allowed on a replica set member or mongos') ||
      msg.includes('Transactions are not supported') ||
      msg.includes('replica set')
    ) {
      return await executeApproval(null);
    }
    throw error;
  } finally {
    if (session) {
      try {
        await session.endSession();
      } catch (_) {
        // Ignore endSession error
      }
    }
  }
};

/**
 * Admin Rejection Handler
 * - Validates referral ID
 * - Atomically ensures referral is currently PENDING (status in ['Pending', 'pending'])
 * - Changes referral status from 'Pending' to 'Rejected'
 * - Updates rewardCredited to false
 * - No wallet credit is given
 * - Cannot be approved later
 */
export const rejectReferral = async (referralId) => {
  if (!referralId || !mongoose.Types.ObjectId.isValid(referralId)) {
    throw new AppError('Invalid referral ID.', 400);
  }

  const referral = await Referral.findOneAndUpdate(
    {
      _id: referralId,
      status: { $in: ['Pending', 'pending'] },
      isDeleted: { $ne: true },
    },
    {
      $set: {
        status: 'Rejected',
        rewardCredited: false,
      },
    },
    { returnDocument: 'after' }
  );

  if (!referral) {
    throw new AppError('Referral is not pending or has already been processed.', 400);
  }

  return referral;
};

/**
 * Get referral stats, referral code, referral link, and history for user profile view
 */
export const getUserReferralData = async (user, req, page = 1, limit = 5) => {
  if (!user) {
    return {
      referralCode: '',
      referralLink: '',
      successfulCount: 0,
      pendingCount: 0,
      totalEarnings: 0,
      history: [],
      currentPage: 1,
      totalPages: 1,
      totalCount: 0,
    };
  }

  // Ensure user has a referral code
  if (!user.referralCode) {
    user.referralCode = 'LIV' + Math.random().toString(36).substring(2, 7).toUpperCase();
    await user.save();
  }

  const host = req ? req.get('host') : 'localhost:3000';
  const protocol = req && req.protocol ? req.protocol : 'http';
  const referralLink = `${protocol}://${host}/signup?ref=${user.referralCode}`;

  const query = { referrer: user._id, isDeleted: false };

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 5);
  const skip = (pageNum - 1) * limitNum;

  const [allReferrals, totalCount, paginatedReferrals] = await Promise.all([
    Referral.find(query).select('status rewardCredited rewardAmount'),
    Referral.countDocuments(query),
    Referral.find(query)
      .populate('referredUser', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum),
  ]);

  const successfulCount = allReferrals.filter(
    (r) => r.status === 'completed' || r.status === 'Approved' || r.status === 'approved'
  ).length;
  const pendingCount = allReferrals.filter(
    (r) => r.status === 'pending' || r.status === 'Pending'
  ).length;

  // Earnings ONLY include COMPLETED / APPROVED referrals!
  const totalEarnings = allReferrals
    .filter(
      (r) =>
        (r.status === 'completed' || r.status === 'Approved' || r.status === 'approved') &&
        r.rewardCredited
    )
    .reduce((sum, r) => sum + (r.rewardAmount || 0), 0);

  const history = paginatedReferrals.map((r) => {
    const rawStatus = (r.status || '').toLowerCase();
    let displayStatus = 'Pending';
    if (rawStatus === 'approved' || rawStatus === 'completed') {
      displayStatus = 'Approved';
    } else if (rawStatus === 'rejected' || rawStatus === 'cancelled') {
      displayStatus = 'Rejected';
    }
    return {
      _id: r._id,
      referredUser: r.referredUser ? r.referredUser.name : 'Referred User',
      rewardAmount: r.rewardAmount || 100,
      status: displayStatus,
      createdAt: r.createdAt,
    };
  });

  const totalPages = Math.ceil(totalCount / limitNum) || 1;

  return {
    referralCode: user.referralCode,
    referralLink,
    successfulCount,
    pendingCount,
    totalEarnings,
    history,
    currentPage: pageNum,
    totalPages,
    totalCount,
    limit: limitNum,
  };
};

export const getReferralData = getUserReferralData;

/**
 * Get Paginated, Filtered and Sorted Referrals list for Admin Panel
 * - Backend sorting: Newest, Oldest, Most Referred, Least Referred
 * - Server-side search on Referrer Name, Referrer Email, Referred User Name, Referred User Email, Referral Code
 */
export const getAdminReferrals = async ({
  page = 1,
  limit = 10,
  search = '',
  sort = 'newest',
} = {}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 10);
  const skip = (pageNum - 1) * limitNum;

  const matchQuery = {};

  if (search && search.trim() !== '') {
    const searchRegex = new RegExp(search.trim(), 'i');
    const matchingUsers = await User.find({
      $or: [{ name: searchRegex }, { email: searchRegex }],
    }).select('_id');

    const matchingUserIds = matchingUsers.map((u) => u._id);

    matchQuery.$or = [
      { referralCode: searchRegex },
      { referrer: { $in: matchingUserIds } },
      { referredUser: { $in: matchingUserIds } },
    ];
  }

  // Sorting logic using MongoDB aggregation for Most/Least Referred
  let pipeline = [{ $match: matchQuery }];

  if (sort === 'most_referred' || sort === 'least_referred') {
    const sortDir = sort === 'most_referred' ? -1 : 1;
    pipeline = [
      { $match: matchQuery },
      {
        $lookup: {
          from: 'referrals',
          let: { refId: '$referrer' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$referrer', '$$refId'] },
                    { $in: ['$status', ['completed', 'approved', 'Approved']] },
                    { $ne: ['$isDeleted', true] },
                  ],
                },
              },
            },
          ],
          as: 'referrerCompletedList',
        },
      },
      {
        $addFields: {
          referrerCompletedCount: { $size: '$referrerCompletedList' },
        },
      },
      {
        $sort: { referrerCompletedCount: sortDir, createdAt: -1 },
      },
    ];

    const countResult = await Referral.countDocuments(matchQuery);
    const totalCount = countResult || 0;

    pipeline.push({ $skip: skip }, { $limit: limitNum });

    const rawReferrals = await Referral.aggregate(pipeline);
    const referrals = await Referral.populate(rawReferrals, [
      { path: 'referrer', select: 'name email' },
      { path: 'referredUser', select: 'name email' },
    ]);

    const totalPages = Math.ceil(totalCount / limitNum) || 1;

    return {
      referrals,
      totalCount,
      totalPages,
      currentPage: pageNum,
      startIndex: skip,
      limit: limitNum,
      search,
      sort,
    };
  }

  // Normal sorting by Date
  let sortOption = { createdAt: -1 };
  if (sort === 'oldest') sortOption = { createdAt: 1 };

  const [referrals, totalCount] = await Promise.all([
    Referral.find(matchQuery)
      .populate('referrer', 'name email')
      .populate('referredUser', 'name email')
      .sort(sortOption)
      .skip(skip)
      .limit(limitNum),
    Referral.countDocuments(matchQuery),
  ]);

  const totalPages = Math.ceil(totalCount / limitNum) || 1;

  return {
    referrals,
    totalCount,
    totalPages,
    currentPage: pageNum,
    startIndex: skip,
    limit: limitNum,
    search,
    sort,
  };
};

/**
 * Get Referral by ID
 */
export const getReferralById = async (id) => {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid referral ID.', 400);
  }
  const referral = await Referral.findById(id)
    .populate('referrer', 'name email')
    .populate('referredUser', 'name email');
  if (!referral) throw new AppError('Referral record not found', 404);
  return referral;
};

/**
 * Soft Delete Referral
 */
export const softDeleteReferral = async (id) => {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid referral ID.', 400);
  }
  const referral = await Referral.findByIdAndUpdate(
    id,
    { isDeleted: true },
    { returnDocument: 'after' }
  );
  if (!referral) throw new AppError('Referral record not found', 404);
  return referral;
};

/**
 * Restore Soft-deleted Referral
 */
export const restoreReferral = async (id) => {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid referral ID.', 400);
  }
  const referral = await Referral.findByIdAndUpdate(
    id,
    { isDeleted: false },
    { returnDocument: 'after' }
  );
  if (!referral) throw new AppError('Referral record not found', 404);
  return referral;
};
