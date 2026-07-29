const { validationResult } = require('express-validator');
const profileService = require('../services/profileService');
const emailService = require('../services/emailService');
const otpService = require('../services/otpService');
const userService = require('../services/userService');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/AppError');
const { sendJsonSuccess, sendJsonError } = require('../utils/httpHelpers');

// exports.getProfile = catchAsync(async (req, res, next) => {
//   const user = await userService.findById(req.session.userId);
//   if (!user) {
//     return res.redirect('/login');
//   }
//   res.render('user/profile/index', {
//     title: 'My Profile - Livora',
//     user
//   });
// });


exports.getProfile = catchAsync(async (req, res, next) => {
  const user = await userService.findById(req.session.userId);

  if (!user) {
    return res.redirect('/login');
  }

  const success_msg = req.session.success_msg || res.locals.success_msg || null;
  const error_msg = req.session.error_msg || res.locals.error_msg || null;

  delete req.session.success_msg;
  delete req.session.error_msg;

  res.render('user/profile/index', {
    title: 'My Profile - Livora',
    user,
    success_msg,
    error_msg
  });
});


// exports.getEditProfile = catchAsync(async (req, res, next) => {
//   const user = await userService.findById(req.session.userId);
//   if (!user) {
//     return res.redirect('/login');
//   }
//   const oldInput = req.session.oldInput;
//   delete req.session.oldInput;

//   const verifiedEmail = req.session.verifiedEmail || null;

//   res.render('user/profile/edit', {
//     title: 'Edit Profile - Livora',
//     user,
//     oldInput,
//     verifiedEmail
//   });
// });


// exports.getEditProfile = catchAsync(async (req, res, next) => {
//   const user = await userService.findById(req.session.userId);

//   if (!user) {
//     return res.redirect('/login');
//   }

//   // const oldInput = req.session.oldInput || null;

//   const oldInput = req.session.oldInput || {};
//   delete req.session.oldInput;

//   const verifiedEmail = req.session.verifiedEmail || null;

//   const success_msg = req.session.success_msg || null;
//   const error_msg = req.session.error_msg || null;

//   delete req.session.success_msg;
//   delete req.session.error_msg;

//   res.render('user/profile/edit', {
//     title: 'Edit Profile - Livora',
//     user,
//     oldInput,
//     verifiedEmail,
//     success_msg,
//     error_msg
//   });
// });


exports.getEditProfile = catchAsync(async (req, res) => {
  const user = await userService.findById(req.session.userId);

  if (!user) {
    return res.redirect('/login');
  }

  const oldInput = req.session.oldInput || {};
  delete req.session.oldInput;

  const errors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  const success_msg = req.session.success_msg || res.locals.success_msg || null;
  delete req.session.success_msg;

  const error_msg = req.session.error_msg || res.locals.error_msg || null;
  delete req.session.error_msg;

  const verifiedEmail = req.session.verifiedEmail || null;

  res.render('user/profile/edit', {
    title: 'Edit Profile - Livora',
    user,
    oldInput,
    errors,
    success_msg,
    error_msg,
    verifiedEmail
  });
});


exports.postEditProfile = catchAsync(async (req, res, next) => {
  const { name, phone, dob, gender, removeImage } = req.body;

  const updateData = {
    name,
    phone,
    dob,
    gender,
    removeImage
  };

  if (req.session.verifiedEmail) {
    updateData.email = req.session.verifiedEmail;
    updateData.emailVerified = true;
  }

  try {
    const user = await profileService.updateProfile(req.session.userId, updateData, req.file);
    
    if (updateData.email) {
      req.session.userEmail = updateData.email;
    }

    delete req.session.verifiedEmail;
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

// exports.getChangePassword = catchAsync(async (req, res, next) => {
//   const user = await userService.findById(req.session.userId);
//   if (!user) {
//     return res.redirect('/login');
//   }
  
//   const oldInput = req.session.oldInput;
//   delete req.session.oldInput;

//   res.render('user/profile/change-password', {
//     title: (user.googleId && !user.password) ? 'Create Password - Livora' : 'Change Password - Livora',
//     user,
//     path: '/profile/change-password',
//     oldInput
//   });
  
//   req.session.error_msg = null;
//   req.session.success_msg = null;
// });

// exports.getChangePassword = catchAsync(async (req, res) => {
//   const user = await userService.findById(req.session.userId);

//   if (!user) {
//     return res.redirect('/login');
//   }

//   const oldInput = req.session.oldInput;
//   delete req.session.oldInput;

//   const errors = req.session.validationErrors || [];
//   delete req.session.validationErrors;

//   res.render('user/profile/change-password', {
//     title: (user.googleId && !user.password)
//       ? 'Create Password - Livora'
//       : 'Change Password - Livora',
//     user,
//     path: '/profile/change-password',
//     oldInput,
//     errors
//   });
// });


exports.getChangePassword = catchAsync(async (req, res) => {
  const user = await userService.findById(req.session.userId);

  if (!user) {
    return res.redirect('/login');
  }

  const oldInput = req.session.oldInput || {};
  delete req.session.oldInput;

  const errors = req.session.validationErrors || [];
  delete req.session.validationErrors;

  const success_msg = req.session.success_msg || res.locals.success_msg || null;
  delete req.session.success_msg;

  const error_msg = req.session.error_msg || res.locals.error_msg || null;
  delete req.session.error_msg;

  res.render('user/profile/change-password', {
    title: (user.googleId && !user.password)
      ? 'Create Password - Livora'
      : 'Change Password - Livora',
    user,
    path: '/profile/change-password',
    oldInput,
    errors,
    success_msg,
    error_msg
  });
});



// exports.postChangePassword = catchAsync(async (req, res, next) => {
//   const { currentPassword, newPassword } = req.body;

//   try {
//     const user = await userService.findById(req.session.userId);
//     const isCreating = !user.password;
    
//     await profileService.changePassword(req.session.userId, currentPassword, newPassword);

//     req.session.success_msg = isCreating ? 'Password created successfully.' : 'Password updated successfully.';
//     res.redirect('/profile');
//   } catch (error) {
//     if (error.isOperational) {
//       req.session.error_msg = error.message;
//       req.session.oldInput = req.body;
//       return res.redirect('/profile/change-password');
//     }
//     throw error;
//   }
// });


// exports.postChangePassword = catchAsync(async (req, res, next) => {
//   const { currentPassword, newPassword } = req.body;

//   try {
//     const user = await userService.findById(req.session.userId);
//     const isCreating = !user.password;

//     await profileService.changePassword(
//       req.session.userId,
//       currentPassword,
//       newPassword
//     );

//     // Clear old validation data
//     delete req.session.oldInput;
//     delete req.session.validationErrors;
//     delete req.session.error_msg;

//     req.session.success_msg = isCreating
//       ? 'Password created successfully.'
//       : 'Password updated successfully.';

//     return res.redirect('/profile');

//   } catch (error) {
//     if (error.isOperational) {
//       req.session.error_msg = error.message;
//       req.session.oldInput = req.body;
//       return res.redirect('/profile/change-password');
//     }

//     throw error;
//   }
// });


exports.postChangePassword = catchAsync(async (req, res, next) => {
  const { currentPassword, newPassword } = req.body;

  try {
    const user = await userService.findById(req.session.userId);
    const isCreating = !user.password;

    await profileService.changePassword(
      req.session.userId,
      currentPassword,
      newPassword
    );

    // Clear old validation data
    delete req.session.oldInput;
    delete req.session.validationErrors;

    req.session.success_msg = isCreating
      ? 'Password created successfully.'
      : 'Password updated successfully.';

    return res.redirect('/profile');

  } catch (error) {
    if (error.isOperational) {
      req.session.error_msg = error.message;
      req.session.oldInput = req.body;
      req.session.validationErrors = []; // Prevent old validation errors from showing again

      return res.redirect('/profile/change-password');
    }

    return next(error);
  }
});

exports.getEditEmail = catchAsync(async (req, res, next) => {
  const user = await userService.findById(req.session.userId);
  if (!user) return res.redirect('/login');

  
  // delete req.session.editEmail;

  res.render('user/profile/edit-email', {
    title: 'Edit Email - Livora',
    user
  });
});

exports.sendCurrentEmailOtp = catchAsync(async (req, res, next) => {
  const user = await userService.findById(req.session.userId);
  if (!user) return sendJsonError(res, 'User not found.', 404);

  // Prevent simultaneous OTP requests
  if (req.session.editEmailOtpPending && Date.now() < req.session.editEmailOtpPending) {
    return sendJsonError(res, 'Please wait before requesting another code.', 429);
  }

  const otp = otpService.generateOtp();
  const otpExpiry = otpService.generateOtpExpiry(2);

  req.session.editEmail = {
    currentOtp: otp,
    currentOtpExpiry: otpExpiry,
    currentEmailVerified: false,
    resendCount: 0
  };
  req.session.editEmailOtpPending = Date.now() + 10000; // 10s cooldown

  await emailService.sendEmailChangeOtp(user.email, otp);

  req.session.save(err => {
    return sendJsonSuccess(res, 'Verification code sent to your current email.', { otpExpiry });
  });
});

exports.verifyCurrentEmailOtp = catchAsync(async (req, res, next) => {
  const { otp } = req.body;
  const flow = req.session.editEmail;

  if (!flow || !flow.currentOtp || !flow.currentOtpExpiry) {
    return sendJsonError(res, 'OTP expired or not requested. Please try again.', 400);
  }

  const { isValid, message } = otpService.validateOtp(
    flow.currentOtp,
    otp,
    flow.currentOtpExpiry
  );

  if (!isValid) return sendJsonError(res, message, 400);

  // Mark current email as verified
  req.session.editEmail.currentEmailVerified = true;
  delete req.session.editEmail.currentOtp;
  delete req.session.editEmail.currentOtpExpiry;
  req.session.editEmail.resendCount = 0;

  req.session.save(err => {
    if (err) return sendJsonError(res, 'Session error.', 500);
    // return sendJsonSuccess(res, 'Identity verified successfully.');

    return sendJsonSuccess(res, 'Identity verified successfully.', {
    redirectUrl: '/profile/edit-email'
});
  });
});

exports.checkEmailAvailability = catchAsync(async (req, res, next) => {
  const { email } = req.body;
  const flow = req.session.editEmail;

  if (!flow || !flow.currentEmailVerified) {
    return sendJsonError(res, 'Please verify your current email first.', 400);
  }

  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    return sendJsonError(res, 'Invalid email format.', 400);
  }

  const user = await userService.findById(req.session.userId);
  if (email.toLowerCase() === user.email.toLowerCase()) {
    return sendJsonError(res, 'New email cannot be the same as your current email.', 400);
  }

  const existingUser = await userService.findByEmail(email.toLowerCase());
  if (existingUser) {
    return sendJsonError(res, 'This email is already associated with another account.', 400);
  }

  return sendJsonSuccess(res, 'Email is available.');
});

exports.sendNewEmailOtp = catchAsync(async (req, res, next) => {
  const { newEmail } = req.body;
  const flow = req.session.editEmail;

  if (!flow || !flow.currentEmailVerified) {
    return sendJsonError(res, 'Please verify your current email first.', 400);
  }

  if (!newEmail || !/^\S+@\S+\.\S+$/.test(newEmail)) {
    return sendJsonError(res, 'Invalid email format.', 400);
  }

  // Prevent simultaneous OTP requests
  if (req.session.editEmailOtpPending && Date.now() < req.session.editEmailOtpPending) {
    return sendJsonError(res, 'Please wait before requesting another code.', 429);
  }

  const user = await userService.findById(req.session.userId);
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
  req.session.editEmailOtpPending = Date.now() + 10000; // 10s cooldown

  await emailService.sendEmailChangeOtp(newEmail, otp);

  req.session.save(err => {
    return sendJsonSuccess(res, 'Verification code sent to your new email.', { otpExpiry });
  });
});

exports.verifyNewEmailOtp = catchAsync(async (req, res, next) => {
  const { otp } = req.body;
  const flow = req.session.editEmail;

  if (!flow || !flow.currentEmailVerified || !flow.newEmailPending) {
    return sendJsonError(res, 'Invalid request. Please restart the email change process.', 400);
  }

  if (!flow.newOtp || !flow.newOtpExpiry) {
    return sendJsonError(res, 'OTP expired or not requested. Please try again.', 400);
  }

  const { isValid, message } = otpService.validateOtp(
    flow.newOtp,
    otp,
    flow.newOtpExpiry
  );

  if (!isValid) return sendJsonError(res, message, 400);

  // ── Store verified email in session, DO NOT update DB yet ──
  const newEmail = flow.newEmailPending;
  req.session.verifiedEmail = newEmail;

  // Clean up all edit-email session data
  delete req.session.editEmail;
  delete req.session.editEmailOtpPending;

  req.session.save(err => {
    if (err) return sendJsonError(res, 'Session error.', 500);
    return sendJsonSuccess(res, 'Email verified successfully.', { redirectUrl: '/profile/edit' });
  });
});

exports.resendEditEmailOtp = catchAsync(async (req, res, next) => {
  const { step } = req.body; // 'current' or 'new'
  const flow = req.session.editEmail;

  if (!flow) {
    return sendJsonError(res, 'No active email change session.', 400);
  }

  // Rate limiting
  flow.resendCount = (flow.resendCount || 0) + 1;
  if (flow.resendCount > 3) {
    return sendJsonError(res, 'Maximum resend limit reached. Please restart the process.', 429);
  }

  const otp = otpService.generateOtp();
  const otpExpiry = otpService.generateOtpExpiry(2);

  if (step === 'current') {
    const user = await userService.findById(req.session.userId);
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

  req.session.save(err => {
    return sendJsonSuccess(res, 'Verification code resent successfully.', { otpExpiry });
  });
});