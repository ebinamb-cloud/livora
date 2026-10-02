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

  // 5. Automatically create Referral document record with status PENDING and rewardCredited FALSE
  const referral = new Referral({
    referrer: referrer._id,
    referredUser: newUserId,
    referralCode: code,
    rewardAmount,
    status: 'pending',
    rewardCredited: false,
    rewardedAt: null,
  });
  await referral.save();

  return { referral, referrer, rewardAmount };
};

/**
 * Admin Approval Handler
 * - Atomically ensures referral is currently PENDING and uncredited (status === 'pending' AND rewardCredited === false)
 * - Credits ₹100 to Referrer's wallet (Type: Referral Reward, Amount: ₹100, Description: Referral reward)
 * - Credits ₹50 to Referred User's wallet (Type: Referral Bonus, Amount: ₹50, Description: Referral signup bonus)
 * - Updates status to COMPLETED, rewardCredited to TRUE, rewardedAt to Date.now
 * - Idempotent: Prevents duplicate approval / double crediting
 */
export const approveReferral = async (referralId) => {
  if (!referralId) {
    throw new AppError('Referral ID is required.', 400);
  }

  // 1. Atomic status update (prevents concurrent double approval / double credit)
  const referral = await Referral.findOneAndUpdate(
    {
      _id: referralId,
      status: 'pending',
      rewardCredited: false,
      isDeleted: { $ne: true },
    },
    {
      $set: {
        status: 'completed',
        rewardCredited: true,
        rewardedAt: new Date(),
      },
    },
    { returnDocument: 'after' }
  )
    .populate('referrer', 'name email walletBalance')
    .populate('referredUser', 'name email');

  if (!referral) {
    throw new AppError('Referral is not pending or has already been approved/processed.', 400);
  }

  // 2. Credit Referrer wallet (₹100)
  const referrerRewardAmount = 100;
  await walletService.creditWallet(
    referral.referrer._id,
    referrerRewardAmount,
    'Referral reward',
    'Referral Reward'
  );

  // 3. Credit Referred User wallet (₹50)
  const referredUserRewardAmount = 50;
  if (referral.referredUser && referral.referredUser._id) {
    await walletService.creditWallet(
      referral.referredUser._id,
      referredUserRewardAmount,
      'Referral signup bonus',
      'Referral Bonus'
    );
  }

  return referral;
};

/**
 * Admin Rejection Handler
 * - Updates status to CANCELLED and rewardCredited to FALSE
 * - No wallet credit is given
 * - Cannot be approved later
 */
export const rejectReferral = async (referralId) => {
  if (!referralId) {
    throw new AppError('Referral ID is required.', 400);
  }

  const referral = await Referral.findOneAndUpdate(
    {
      _id: referralId,
      status: 'pending',
      rewardCredited: false,
      isDeleted: { $ne: true },
    },
    {
      $set: {
        status: 'cancelled',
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

  const successfulCount = allReferrals.filter((r) => r.status === 'completed').length;
  const pendingCount = allReferrals.filter((r) => r.status === 'pending').length;

  // Earnings ONLY include COMPLETED referrals!
  const totalEarnings = allReferrals
    .filter((r) => r.status === 'completed' && r.rewardCredited)
    .reduce((sum, r) => sum + (r.rewardAmount || 0), 0);

  const history = paginatedReferrals.map((r) => ({
    _id: r._id,
    referredUser: r.referredUser ? r.referredUser.name : 'Referred User',
    rewardAmount: r.rewardAmount || 100,
    status: r.status ? r.status.charAt(0).toUpperCase() + r.status.slice(1) : 'Pending',
    createdAt: r.createdAt,
  }));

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
                    { $eq: ['$status', 'completed'] },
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
  const referral = await Referral.findByIdAndUpdate(
    id,
    { isDeleted: false },
    { returnDocument: 'after' }
  );
  if (!referral) throw new AppError('Referral record not found', 404);
  return referral;
};
