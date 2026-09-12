const User = require('../models/User');
const bcrypt = require('bcrypt');
const AppError = require('../utils/AppError');

exports.updateProfile = async (userId, data, file) => {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }

  // If phone is provided, ensure uniqueness across other users
  if (data.phone && data.phone !== user.phone) {
    const existingPhone = await User.findOne({ phone: data.phone, _id: { $ne: userId } });
    if (existingPhone) {
      throw new AppError('Phone number is already in use by another account.', 400);
    }
  }

  user.name = data.name;
  if (data.phone) user.phone = data.phone;
  if (data.gender) user.gender = data.gender;
  if (data.dob) user.dob = new Date(data.dob);

  // Update email if provided (after OTP verification, the controller sets this for non-Google users)
  if (data.email && !user.googleId) {
    user.email = data.email.toLowerCase();
    user.emailVerified = true;
  }

  // Remove existing profile image
  if (data.removeImage === 'true') {
    user.profileImage = '';
  }

  // Upload new profile image to Cloudinary
  if (file) {
    const cloudinaryService = require('../services/cloudinaryService');
    const result = await cloudinaryService.uploadFromBuffer(file.buffer, 'livora/users');
    user.profileImage = result.secure_url;
  }

  await user.save();
  return user;
};

exports.changePassword = async (userId, currentPassword, newPassword) => {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }

  // If the user already has a password, verify current password
  if (user.password) {
    if (!currentPassword) {
      throw new AppError('Current password is required', 400);
    }
    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      throw new AppError('Incorrect current password', 400);
    }
    
    const isSame = await bcrypt.compare(newPassword, user.password);
    if (isSame) {
      throw new AppError('New password cannot be the same as the current password', 400);
    }
  }

  user.password = newPassword;
  await user.save();
  return user;
};
