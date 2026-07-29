const authService = require('../services/authService');
const otpService = require('../services/otpService');
const emailService = require('../services/emailService');
const userService = require('../services/userService');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/AppError');

// exports.getSignup = (req, res) => {
//   const oldInput = req.session.oldInput || {};
//   delete req.session.oldInput;

//   res.render('user/signup', {
//     title: 'Sign Up - Livora',
//     errors: [],
//     oldInput,
//     success_msg: req.session.success_msg || null,
//     error_msg: req.session.error_msg || null,
//     hideHeaderFooter: true
//   });
// };

exports.getSignup = (req, res) => {
  const oldInput = req.session.oldInput || {};
  const errors = req.session.validationErrors || [];

  const successMsg = req.session.success_msg || null;
  const errorMsg = req.session.error_msg || null;

  delete req.session.oldInput;
  delete req.session.validationErrors;
  delete req.session.success_msg;
  delete req.session.error_msg;

  res.render('user/signup', {
    title: 'Sign Up - Livora',
    oldInput,
    errors,
    success_msg: successMsg,
    error_msg: errorMsg,
    hideHeaderFooter: true
  });
};


exports.postSignup = catchAsync(async (req, res, next) => {
  const { name, email, password, referralCode } = req.body;

  const existingUser = await userService.findByEmail(email);
  if (existingUser) {
    req.session.error_msg = 'Email already exists.';
    req.session.oldInput = { name, email, referralCode };
    return res.redirect('/signup');
  }

  const otp = otpService.generateOtp();
  const otpExpiry = otpService.generateOtpExpiry(2);

  try {
    await emailService.sendOtpEmail(email, otp);
  } catch (mailError) {
    console.error('[Signup Flow] Signup OTP Email Send Error:', mailError);
    req.session.error_msg = 'Unable to send OTP email. Please try again.';
    req.session.oldInput = { name, email, referralCode };
    return res.redirect('/signup');
  }

  const referredBy = referralCode && referralCode.trim() !== ''
    ? referralCode.trim().toUpperCase()
    : null;

  req.session.pendingUser = {
    name,
    email,
    password,
    referredBy,
    otp,
    otpExpiry
  };

  req.session.otpEmail = email;
  req.session.otpType = 'signup';
  req.session.otpExpiry = otpExpiry;
  req.session.success_msg = 'OTP sent successfully.';

  return res.redirect('/verify-otp');
});

exports.getVerifyOtp = (req, res) => {
  if (!req.session.otpEmail) {
    req.session.error_msg = 'Session expired. Please signup or login.';
    return res.redirect('/signup');
  }

  const success_msg = req.session.success_msg || null;
  const error_msg = req.session.error_msg || null;
  delete req.session.success_msg;
  delete req.session.error_msg;

  res.render('user/verify-otp', {
    title: 'Verify OTP - Livora',
    email: req.session.otpEmail,
    success_msg,
    error_msg,
    hideHeaderFooter: true,
    otpExpiry: req.session.otpExpiry || 0
  });
};

exports.postVerifyOtp = catchAsync(async (req, res, next) => {
  const { otp } = req.body;
  const otpType = req.session.otpType;

  if (otpType === 'signup') {
    const pendingUser = req.session.pendingUser;
    if (!pendingUser) {
      return res.status(400).json({ success: false, message: 'Session expired. Please try again.' });
    }

    const { isValid, message } = otpService.validateOtp(pendingUser.otp, otp, pendingUser.otpExpiry);
    if (!isValid) {
      return res.status(400).json({ success: false, message });
    }

    const newUser = await userService.createUser({
      name: pendingUser.name,
      email: pendingUser.email,
      password: pendingUser.password,
      isVerified: true
    });

    if (pendingUser.referredBy) {
      await authService.processReferral(pendingUser.referredBy, newUser._id);
    }

    return req.session.regenerate((err) => {
      if (err) return next(err);

      req.session.userId = newUser._id;
      req.session.userEmail = newUser.email;
      req.session.isLoggedIn = true;
      req.session.success_msg = 'Account created and verified successfully.';

      req.session.save((saveErr) => {
        if (saveErr) return next(saveErr);
        const redirectUrl = req.session.returnTo || '/home';
        delete req.session.returnTo;
        return res.json({ success: true, redirectUrl });
      });
    });

  } else if (otpType === 'forgot-password') {
    const email = req.session.otpEmail;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Session expired. Please try again.' });
    }

    const user = await userService.findByEmail(email);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const { isValid, message } = otpService.validateOtp(user.otp, otp, user.otpExpiry);
    if (!isValid) {
      return res.status(400).json({ success: false, message });
    }

    const crypto = require('crypto');
    const resetToken = crypto.randomBytes(32).toString('hex');
    user.otp = resetToken;
    user.otpExpiry = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    delete req.session.otpEmail;
    delete req.session.otpType;

    return res.json({ success: true, redirectUrl: `/reset-password/${resetToken}` });
  }

  return res.status(400).json({ success: false, message: 'Invalid operation.' });
});

exports.postResendOtp = catchAsync(async (req, res) => {
  const otpType = req.session.otpType;

  if (otpType === 'signup') {
    const pendingUser = req.session.pendingUser;
    if (!pendingUser) {
      return res.status(400).json({ success: false, message: 'Session expired. Please start over.' });
    }

    const otp = otpService.generateOtp();
    pendingUser.otp = otp;
    pendingUser.otpExpiry = otpService.generateOtpExpiry(2);

    await emailService.sendOtpEmail(pendingUser.email, otp);
    req.session.otpExpiry = pendingUser.otpExpiry;
    return res.json({ success: true, message: 'OTP sent successfully.', otpExpiry: req.session.otpExpiry });

  } else if (otpType === 'forgot-password') {
    const email = req.session.otpEmail;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Session expired. Please start over.' });
    }

    const user = await userService.findByEmail(email);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const otp = otpService.generateOtp();
    user.otp = otp;
    user.otpExpiry = otpService.generateOtpExpiry(2);

    await user.save();
    await emailService.sendOtpEmail(email, otp);

    req.session.otpExpiry = user.otpExpiry;
    return res.json({ success: true, message: 'OTP sent successfully.', otpExpiry: req.session.otpExpiry });
  }

  return res.status(400).json({ success: false, message: 'Invalid operation.' });
});

// exports.getLogin = (req, res) => {
//   let errorMsg = req.session.error_msg || null;
//   const oldInput = req.session.oldInput || {};
//   let validationErrors = req.session.validationErrors || [];

//   delete req.session.oldInput;
//   if (req.session.error_msg) delete req.session.error_msg;
//   if (req.session.validationErrors) delete req.session.validationErrors;

//   if (req.query.blocked === 'true') {
//     errorMsg = 'Your account has been blocked by the administrator.';
//   }

//   if (validationErrors.length === 0 && errorMsg) {
//     validationErrors = [{ msg: errorMsg }];
//   }

//   // res.render('user/login', {
//   //   title: 'Login - Livora',
//   //   errors: validationErrors,
//   //   oldInput,
//   //   success_msg: req.session.success_msg || null,
//   //   error_msg: null,
//   //   hideHeaderFooter: true
//   // });


// // const successMsg = req.session.success_msg || null;

// // if (req.session.success_msg) delete req.session.success_msg;
// // console.log(req.session.error_msg);
// // res.render('user/login', {
// //   title: 'Login - Livora',
// //   errors: validationErrors,
// //   oldInput,
// //   success_msg: successMsg,
// //   error_msg: errorMsg,
// //   hideHeaderFooter: true
// // });


// if (errorMsg && validationErrors.length === 0) {
//   validationErrors.push({ msg: errorMsg });
// }

// res.render('user/login', {
//   title: 'Login - Livora',
//   errors: validationErrors,
//   oldInput,
//   success_msg: successMsg,
//   hideHeaderFooter: true
// });



// };


exports.getLogin = (req, res) => {
  let errorMsg = req.session.error_msg || null;
  const oldInput = req.session.oldInput || {};
  let validationErrors = req.session.validationErrors || [];

  const successMsg = req.session.success_msg || null;

  delete req.session.oldInput;
  delete req.session.error_msg;
  delete req.session.validationErrors;
  delete req.session.success_msg;

  if (req.query.blocked === 'true') {
    errorMsg = 'Your account has been blocked by the administrator.';
  }

  if (errorMsg && validationErrors.length === 0) {
    validationErrors.push({ msg: errorMsg });
  }

  // console.log('Error:', errorMsg);

  res.render('user/login', {
    title: 'Login - Livora',
    errors: validationErrors,
    oldInput,
    success_msg: successMsg,
    hideHeaderFooter: true
  });
};


exports.postLogin = catchAsync(async (req, res, next) => {
  const { email, password, rememberMe } = req.body;

  try {
    const user = await authService.loginUser(email, password);

    req.session.regenerate((err) => {
      if (err) return next(err);

      req.session.userId = user._id;
      req.session.userEmail = user.email;
      req.session.isLoggedIn = true;

      if (rememberMe) {
        req.session.cookie.maxAge = 7 * 24 * 60 * 60 * 1000;
      } else {
        req.session.cookie.expires = false;
      }

      req.session.success_msg = 'Logged in successfully.';
      return req.session.save((err) => {
        if (err) return next(err);
        const redirectUrl = req.session.returnTo || '/home';
        delete req.session.returnTo;
        return res.redirect(redirectUrl);
      });
    });
  } catch (error) {
    if (error.isOperational) {
      req.session.error_msg = error.message;
      req.session.oldInput = { email };
      return res.redirect('/login');
    }
    next(error);
  }
});

// exports.getForgotPassword = (req, res) => {
//   const oldInput = req.session.oldInput || {};
//   delete req.session.oldInput;

//   res.render('user/forgot-password', {
//     title: 'Forgot Password - Livora',
//     errors: [],
//     oldInput,
//     success_msg: req.session.success_msg || null,
//     error_msg: req.session.error_msg || null,
//     hideHeaderFooter: true
//   });
// };


// exports.getForgotPassword = (req, res) => {
//   const oldInput = req.session.oldInput || {};
//   const successMsg = req.session.success_msg || null;
//   const errorMsg = req.session.error_msg || null;

//   delete req.session.oldInput;
//   delete req.session.success_msg;
//   delete req.session.error_msg;
// console.log('Session Error:', req.session.error_msg);
//   res.render('user/forgot-password', {
//     title: 'Forgot Password - Livora',
//     errors: [],
//     oldInput,
//     success_msg: successMsg,
//     error_msg: errorMsg,
//     hideHeaderFooter: true
//   });
// };

// exports.postForgotPassword = catchAsync(async (req, res, next) => {
//   const { email } = req.body;

//   try {
//     const { user, otp, expiry } = await authService.generateResetToken(email);

//     user.otp = otp;
//     user.otpExpiry = expiry;
//     await user.save();

//     await emailService.sendResetPasswordOtpEmail(email, otp);

//     req.session.otpEmail = email;
//     req.session.otpType = 'forgot-password';
//     req.session.otpExpiry = expiry;
//     req.session.success_msg = 'OTP sent successfully.';

//     return res.redirect('/verify-otp');
//   // } catch (error) {
//   //   if (error.isOperational) {
//   //     req.session.error_msg = error.message;
//   //     req.session.oldInput = { email };
//   //     return res.redirect('/forgot-password');
//   //   }
//   //   next(error);
//   // }


//   } catch (error) {
//   console.log('Forgot Password Error:', error.message);

//   if (error.isOperational) {
//     console.log('Saving session error:', error.message);

//     req.session.error_msg = error.message;
//     req.session.oldInput = { email };

//     return res.redirect('/forgot-password');
//   }

//   next(error);
// }


// });


exports.getForgotPassword = (req, res) => {
  const oldInput = req.session.oldInput || {};
  const successMsg = req.session.success_msg || null;
  const errorMsg = req.session.error_msg || null;

  console.log('Session Error:', errorMsg);

  delete req.session.oldInput;
  delete req.session.success_msg;
  delete req.session.error_msg;

  res.render('user/forgot-password', {
    title: 'Forgot Password - Livora',
    errors: [],
    oldInput,
    success_msg: successMsg,
    error_msg: errorMsg,
    hideHeaderFooter: true
  });
};


exports.postForgotPassword = catchAsync(async (req, res, next) => {
  const { email } = req.body;

  try {
    const { user, otp, expiry } = await authService.generateResetToken(email);

    user.otp = otp;
    user.otpExpiry = expiry;
    await user.save();

    await emailService.sendResetPasswordOtpEmail(email, otp);

    req.session.otpEmail = email;
    req.session.otpType = 'forgot-password';
    req.session.otpExpiry = expiry;
    req.session.success_msg = 'OTP sent successfully.';

    return req.session.save((err) => {
      if (err) return next(err);
      return res.redirect('/verify-otp');
    });

//   } catch (error) {
//     console.log('Forgot Password Error:', error.message);

//     if (error.isOperational) {
//       req.session.error_msg = error.message;
//       req.session.oldInput = { email };

//       return req.session.save((err) => {
//         if (err) return next(err);
//         // return res.redirect('/forgot-password'); 
//       });
//     }

//     next(error);
//   }

} catch (error) {
  console.log('Forgot Password Error:', error.message);

  if (error.isOperational) {
    req.session.error_msg = error.message;
    req.session.oldInput = { email };

    return req.session.save((err) => {
      if (err) return next(err);
      return res.redirect('/forgot-password');
    });
  }

  next(error);
}



 });



exports.getResetPassword = async (req, res) => {
  const { token } = req.params;

  try {
    const User = require('../models/User');
    const user = await User.findOne({
      otp: token,
      otpExpiry: { $gt: new Date() }
    });

    if (!user) {
      req.session.error_msg = 'Reset token is invalid or has expired.';
      return res.redirect('/forgot-password');
    }

    res.render('user/reset-password', {
      title: 'Reset Password - Livora',
      token,
      errors: [],
      success_msg: null,
      error_msg: null,
      hideHeaderFooter: true
    });
  } catch (error) {
    req.session.error_msg = 'Something went wrong. Please try again.';
    res.redirect('/forgot-password');
  }
};

exports.postResetPassword = catchAsync(async (req, res, next) => {
  const { token, password } = req.body;

  const User = require('../models/User');
  const user = await User.findOne({
    otp: token,
    otpExpiry: { $gt: new Date() }
  });

  if (!user) {
    return res.render('user/reset-password', {
      title: 'Reset Password - Livora',
      token,
      errors: [],
      error_msg: 'Reset token is invalid or has expired.',
      success_msg: null,
      hideHeaderFooter: true
    });
  }

  try {
    await authService.resetPassword(user.email, password);

    user.otp = null;
    user.otpExpiry = null;
    await user.save();

    req.session.success_msg = 'Password updated successfully.';
    return res.redirect('/login');
  } catch (error) {
    if (error.isOperational) {
      return res.render('user/reset-password', {
        title: 'Reset Password - Livora',
        token,
        errors: [],
        error_msg: error.message,
        success_msg: null,
        hideHeaderFooter: true
      });
    }
    next(error);
  }
});

exports.logout = (req, res, next) => {
  req.logout(function(err) {
    if (err) { return next(err); }

    delete req.session.userId;
    delete req.session.userEmail;
    delete req.session.isLoggedIn;
    delete req.session.passport;

    req.session.destroy((err) => {
      if (err) {
        console.error('Session destroy error on logout:', err);
      }
      res.clearCookie('livora.sid');
      res.redirect('/login');
    });
  });
};

exports.googleCallback = (req, res, next) => {
  const passportUser = req.session.passport;
  req.session.regenerate((err) => {
    if (err) return next(err);

    if (passportUser) {
      req.session.passport = passportUser;
    }

    req.session.userId = req.user._id;
    req.session.userEmail = req.user.email;
    req.session.isLoggedIn = true;

    req.session.success_msg = 'Logged in successfully.';
    return req.session.save((saveErr) => {
      if (saveErr) return next(saveErr);
      const redirectUrl = req.session.returnTo || '/home';
      delete req.session.returnTo;
      res.redirect(redirectUrl);
    });
  });
};
