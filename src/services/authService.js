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
  const referralService = require('./referralService');
  return await referralService.processReferral(referralCode, newUserId);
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
  const expiry = otpService.generateOtpExpiry(2);

  return { user, otp, expiry };
};

exports.resetPassword = async (email, newPassword) => {
  const user = await User.findOne({ email });
  if (!user) {
    throw new AppError('User not found', 404);
  }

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
