import { validationResult } from 'express-validator';
import * as profileService from '../../services/user/profileService.js';
import * as emailService from '../../services/user/emailService.js';
import * as otpService from '../../services/user/otpService.js';
import * as userService from '../../services/user/userService.js';
import catchAsync from '../../utils/catchAsync.js';
const sendJsonSuccess = (res, message, data = {}, statusCode = 200) =>
  res.status(statusCode).json({ success: true, message, ...data });
const sendJsonError = (res, message, statusCode = 400, errors = []) =>
  res.status(statusCode).json({ success: false, message, errors });

// Helper to pop flash variables from session
function consumeFlash(req, res) {
  const oldInput = req.session.oldInput || {};
  const errors = req.session.validationErrors || [];
  const success_msg = req.session.success_msg || res.locals.success_msg || null;
  const error_msg = req.session.error_msg || res.locals.error_msg || null;

  delete req.session.oldInput;
  delete req.session.validationErrors;
  delete req.session.success_msg;
  delete req.session.error_msg;

  return { oldInput, errors, success_msg, error_msg };
}

export const getProfile = catchAsync(async (req, res) => {
  const user = await userService.findById(req.user._id);
  if (!user) return res.redirect('/login');

  delete req.session.editProfileDraft;
  const { success_msg, error_msg } = consumeFlash(req, res);

  res.render('user/profile/index', {
    title: 'My Profile - Livora',
    user,
    success_msg,
    error_msg,
  });
});

export const preserveDraft = catchAsync(async (req, res) => {
  const { name, phone, dob, gender, tempProfileImage, removeImage } = req.body;
  req.session.editProfileDraft = { name, phone, dob, gender, tempProfileImage, removeImage };
  req.session.save((err) => {
    if (err) return sendJsonError(res, 'Session error.', 500);
    return sendJsonSuccess(res, 'Draft preserved successfully.');
  });
});

export const getEditProfile = catchAsync(async (req, res) => {
  const user = await userService.findById(req.user._id);
  if (!user) return res.redirect('/login');

  const { oldInput, errors, success_msg, error_msg } = consumeFlash(req, res);
  const verifiedEmail = req.session.verifiedEmail || null;
  const draftInput = req.session.editProfileDraft || null;

  const effectiveOldInput =
    oldInput && Object.keys(oldInput).length > 0 ? oldInput : draftInput || {};

  // Suppress top error flash banner when field-level validation errors exist,
  // so errors appear exclusively below their respective input fields.
  const topErrorMsg = errors && errors.length > 0 ? null : error_msg;

  res.render('user/profile/edit', {
    title: 'Edit Profile - Livora',
    user,
    oldInput: effectiveOldInput,
    errors,
    success_msg,
    error_msg: topErrorMsg,
    verifiedEmail,
  });
});

export const postEditProfile = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    req.session.validationErrors = errors.array();
    req.session.oldInput = req.body;
    return req.session.save((err) => {
      if (err) return next(err);
      res.redirect('/profile/edit');
    });
  }

  const { name, phone, dob, gender, removeImage, tempProfileImage } = req.body;
  const updateData = { name, phone, dob, gender, removeImage, tempProfileImage };

  if (req.session.verifiedEmail) {
    const user = await userService.findById(req.user._id);
    if (user && !user.googleId) {
      updateData.email = req.session.verifiedEmail;
      updateData.emailVerified = true;
    }
    delete req.session.verifiedEmail;
  }

  try {
    await profileService.updateProfile(req.user._id, updateData, req.file);

    delete req.session.editProfileDraft;
    req.session.success_msg = 'Profile updated successfully.';
    res.redirect('/profile');
  } catch (error) {
    if (error.isOperational) {
      req.session.error_msg = error.message;
      req.session.oldInput = req.body;
      return res.redirect('/profile/edit');
    }
    throw error;
  }
});

export const getChangePassword = catchAsync(async (req, res) => {
  const user = await userService.findById(req.user._id);
  if (!user) return res.redirect('/login');

  const { oldInput, errors, success_msg, error_msg } = consumeFlash(req, res);

  // Suppress top error flash banner when field-level validation errors exist,
  // ensuring error messages appear exclusively directly below their input fields.
  const topErrorMsg = errors && errors.length > 0 ? null : error_msg;

  res.render('user/profile/change-password', {
    title:
      user.googleId && !user.password ? 'Create Password - Livora' : 'Change Password - Livora',
    user,
    path: '/profile/change-password',
    oldInput,
    errors,
    success_msg,
    error_msg: topErrorMsg,
  });
});

export const postChangePassword = catchAsync(async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    req.session.validationErrors = errors.array();
    req.session.oldInput = req.body;
    return req.session.save((err) => {
      if (err) return next(err);
      res.redirect('/profile/change-password');
    });
  }

  const { currentPassword, newPassword } = req.body;

  try {
    const user = await userService.findById(req.user._id);
    const isCreating = !user.password;

    await profileService.changePassword(req.user._id, currentPassword, newPassword);

    delete req.session.oldInput;
    delete req.session.validationErrors;

    req.session.success_msg = isCreating
      ? 'Password created successfully.'
      : 'Password updated successfully.';

    return req.session.save((err) => {
      if (err) return next(err);
      res.redirect('/profile');
    });
  } catch (error) {
    if (error.isOperational) {
      delete req.session.error_msg;
      req.session.oldInput = req.body;

      const msg = error.message || 'Password update failed.';
      let targetPath = 'currentPassword';
      if (msg.toLowerCase().includes('new password')) {
        targetPath = 'newPassword';
      }

      req.session.validationErrors = [{ path: targetPath, msg }];
      return res.redirect('/profile/change-password');
    }
    return next(error);
  }
});

export const getEditEmail = catchAsync(async (req, res) => {
  const user = await userService.findById(req.user._id);
  if (!user) return res.redirect('/login');

  if (user.googleId) {
    req.session.error_msg = 'Email address cannot be changed for Google accounts.';
    return res.redirect('/profile/edit');
  }

  res.render('user/profile/edit-email', {
    title: 'Edit Email - Livora',
    user,
  });
});

export const sendCurrentEmailOtp = catchAsync(async (req, res) => {
  const user = await userService.findById(req.user._id);
  if (!user) return sendJsonError(res, 'User not found.', 404);

  if (user.googleId) {
    return sendJsonError(res, 'Email address cannot be changed for Google accounts.', 400);
  }

  if (req.session.editEmailOtpPending && Date.now() < req.session.editEmailOtpPending) {
    return sendJsonError(res, 'Please wait before requesting another code.', 429);
  }

  const otp = otpService.generateOtp();
  const otpExpiry = otpService.generateOtpExpiry(2);

  req.session.editEmail = {
    currentOtp: otp,
    currentOtpExpiry: otpExpiry,
    currentEmailVerified: false,
    resendCount: 0,
  };
  req.session.editEmailOtpPending = Date.now() + 10000;

  await emailService.sendEmailChangeOtp(user.email, otp);

  req.session.save(() => {
    return sendJsonSuccess(res, 'Verification code sent to your current email.', { otpExpiry });
  });
});

export const verifyCurrentEmailOtp = catchAsync(async (req, res) => {
  const { otp } = req.body;
  const flow = req.session.editEmail;

  if (!flow || !flow.currentOtp || !flow.currentOtpExpiry) {
    return sendJsonError(res, 'OTP expired or not requested. Please try again.', 400);
  }

  const { isValid, message } = otpService.validateOtp(flow.currentOtp, otp, flow.currentOtpExpiry);

  if (!isValid) return sendJsonError(res, message, 400);

  req.session.editEmail.currentEmailVerified = true;
  delete req.session.editEmail.currentOtp;
  delete req.session.editEmail.currentOtpExpiry;
  req.session.editEmail.resendCount = 0;

  req.session.save((err) => {
    if (err) return sendJsonError(res, 'Session error.', 500);
    return sendJsonSuccess(res, 'Identity verified successfully.', {
      redirectUrl: '/profile/edit-email',
    });
  });
});

export const checkEmailAvailability = catchAsync(async (req, res) => {
  const { email } = req.body;
  const flow = req.session.editEmail;

  if (!flow || !flow.currentEmailVerified) {
    return sendJsonError(res, 'Please verify your current email first.', 400);
  }

  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    return sendJsonError(res, 'Invalid email format.', 400);
  }

  const user = await userService.findById(req.user._id);
  if (email.toLowerCase() === user.email.toLowerCase()) {
    return sendJsonError(res, 'New email cannot be the same as your current email.', 400);
  }

  const existingUser = await userService.findByEmail(email.toLowerCase());
  if (existingUser) {
    return sendJsonError(res, 'This email is already associated with another account.', 400);
  }

  return sendJsonSuccess(res, 'Email is available.');
});

export const sendNewEmailOtp = catchAsync(async (req, res) => {
  const { newEmail } = req.body;
  const flow = req.session.editEmail;

  if (!flow || !flow.currentEmailVerified) {
    return sendJsonError(res, 'Please verify your current email first.', 400);
  }

  if (!newEmail || !/^\S+@\S+\.\S+$/.test(newEmail)) {
    return sendJsonError(res, 'Invalid email format.', 400);
  }

  if (req.session.editEmailOtpPending && Date.now() < req.session.editEmailOtpPending) {
    return sendJsonError(res, 'Please wait before requesting another code.', 429);
  }

  const user = await userService.findById(req.user._id);
  if (newEmail.toLowerCase() === user.email.toLowerCase()) {
    return sendJsonError(res, 'New email cannot be the same as your current email.', 400);
  }

  const existingUser = await userService.findByEmail(newEmail.toLowerCase());
  if (existingUser) {
    return sendJsonError(res, 'This email is already associated with another account.', 400);
  }

  const otp = otpService.generateOtp();
  const otpExpiry = otpService.generateOtpExpiry(2);

  req.session.editEmail.newEmailPending = newEmail.toLowerCase();
  req.session.editEmail.newOtp = otp;
  req.session.editEmail.newOtpExpiry = otpExpiry;
  req.session.editEmail.resendCount = 0;
  req.session.editEmailOtpPending = Date.now() + 10000;

  await emailService.sendEmailChangeOtp(newEmail, otp);

  req.session.save(() => {
    return sendJsonSuccess(res, 'Verification code sent to your new email.', { otpExpiry });
  });
});

export const verifyNewEmailOtp = catchAsync(async (req, res) => {
  const { otp } = req.body;
  const flow = req.session.editEmail;

  if (!flow || !flow.currentEmailVerified || !flow.newEmailPending) {
    return sendJsonError(res, 'Invalid request. Please restart the email change process.', 400);
  }

  if (!flow.newOtp || !flow.newOtpExpiry) {
    return sendJsonError(res, 'OTP expired or not requested. Please try again.', 400);
  }

  const { isValid, message } = otpService.validateOtp(flow.newOtp, otp, flow.newOtpExpiry);

  if (!isValid) return sendJsonError(res, message, 400);

  const user = await userService.findById(req.user._id);
  if (!user) return sendJsonError(res, 'User not found.', 404);

  if (user.googleId) {
    return sendJsonError(res, 'Email address cannot be changed for Google accounts.', 400);
  }

  await userService.updateById(req.user._id, {
    email: flow.newEmailPending.toLowerCase(),
    emailVerified: true,
  });

  req.session.verifiedEmail = flow.newEmailPending;
  delete req.session.editEmail;
  delete req.session.editEmailOtpPending;

  req.session.save((err) => {
    if (err) return sendJsonError(res, 'Session error.', 500);
    return sendJsonSuccess(res, 'Email verified successfully.', { redirectUrl: '/profile/edit' });
  });
});

export const resendEditEmailOtp = catchAsync(async (req, res) => {
  const { step } = req.body;
  const flow = req.session.editEmail;

  if (!flow) {
    return sendJsonError(res, 'No active email change session.', 400);
  }

  flow.resendCount = (flow.resendCount || 0) + 1;
  if (flow.resendCount > 3) {
    return sendJsonError(res, 'Maximum resend limit reached. Please restart the process.', 429);
  }

  const otp = otpService.generateOtp();
  const otpExpiry = otpService.generateOtpExpiry(2);

  if (step === 'current') {
    const user = await userService.findById(req.user._id);
    flow.currentOtp = otp;
    flow.currentOtpExpiry = otpExpiry;
    await emailService.sendEmailChangeOtp(user.email, otp);
  } else if (step === 'new') {
    if (!flow.newEmailPending) {
      return sendJsonError(res, 'No pending email change.', 400);
    }
    flow.newOtp = otp;
    flow.newOtpExpiry = otpExpiry;
    await emailService.sendEmailChangeOtp(flow.newEmailPending, otp);
  } else {
    return sendJsonError(res, 'Invalid step.', 400);
  }

  req.session.save(() => {
    return sendJsonSuccess(res, 'Verification code resent successfully.', { otpExpiry });
  });
});
