const User = require('../models/User');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const otpService = require('./otpService');
const AppError = require('../utils/AppError');
const userService = require('./userService');

exports.loginUser = async (email, password) => {
  const user = await User.findOne({ email });
  if (!user) {
    throw new AppError('Invalid email or password', 401);
  }

  if (user.isBlocked) {
    throw new AppError('Your account has been blocked. Please contact support.', 403);
  }

  if (!user.isVerified) {
    throw new AppError('Please verify your email before logging in.', 401);
  }

  // Handle users created via Google OAuth who haven't set a password yet
  if (!user.password && user.googleId) {
    throw new AppError('Please login with Google, or reset your password to set one.', 400);
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    throw new AppError('Invalid email or password', 401);
  }

  return user;
};

exports.processReferral = async (referralCode, newUserId) => {
  if (!referralCode) return;

  const referrer = await User.findOne({ referralCode });
  if (referrer) {
    const newUser = await User.findById(newUserId);
    if (!newUser) return;

    // Prevent user from referring themselves
    if (referrer._id.toString() === newUser._id.toString()) return;

    // Prevent duplicate referral rewards for the same user
    if (newUser.referredBy) return;

    const signupBonus = 50; 
    const referrerBonus = 100;

    newUser.referredBy = referralCode;
    newUser.walletBalance = (newUser.walletBalance || 0) + signupBonus;
    
    newUser.walletTransactions.push({
      amount: signupBonus,
      type: 'credit',
      description: 'Signup bonus via referral',
      date: new Date()
    });

    referrer.walletBalance = (referrer.walletBalance || 0) + referrerBonus;
    referrer.walletTransactions.push({
      amount: referrerBonus,
      type: 'credit',
      description: `Referral bonus for inviting ${newUser.name}`,
      date: new Date()
    });

    await Promise.all([newUser.save(), referrer.save()]);
  }
};

exports.generateResetToken = async (email) => {
  const user = await User.findOne({ email, role: { $ne: 'admin' } });
  if (!user) {
    throw new AppError('User not found with this email.', 404);
  }

  if (user.isBlocked) {
    throw new AppError('Your account is blocked.', 403);
  }

  const otp = otpService.generateOtp();
  const expiry = otpService.generateOtpExpiry(2); // 2 mins

  return { user, otp, expiry };
};

exports.resetPassword = async (email, newPassword) => {
  const user = await User.findOne({ email });
  if (!user) {
    throw new AppError('User not found', 404);
  }

  // Same password check
  if (user.password) {
    const isSame = await bcrypt.compare(newPassword, user.password);
    if (isSame) {
      throw new AppError('New password cannot be the same as the old password.', 400);
    }
  }

  user.password = newPassword;
  await user.save();
  return user;
};
