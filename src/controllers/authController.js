const authService = require('../services/authService');
const otpService = require('../services/otpService');
const emailService = require('../services/emailService');
const userService = require('../services/userService');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/AppError');



// ─── Signup ───────────────────────────────────────────────────────────────────

exports.getSignup = (req, res) => {
  const oldInput = req.session.oldInput || {};
  const errors   = req.session.validationErrors || [];

  const successMsg = req.session.success_msg || res.locals.success_msg || null;
  const errorMsg   = req.session.error_msg   || res.locals.error_msg   || null;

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
    req.session.validationErrors = [{ path: 'email', msg: 'Email already exists.' }];
    req.session.error_msg = 'Please correct the highlighted fields and try again.';
    req.session.oldInput  = { name, email, referralCode };
    return req.session.save((err) => {
      if (err) return next(err);
      res.redirect('/signup');
    });
  }

  const otp      = otpService.generateOtp();
  const otpExpiry = otpService.generateOtpExpiry(2);

  try {
    await emailService.sendOtpEmail(email, otp);
  } catch (mailError) {
    console.error('[Signup Flow] Signup OTP Email Send Error:', mailError);
    req.session.error_msg = 'Unable to send OTP email. Please try again.';
    req.session.oldInput  = { name, email, referralCode };
    return res.redirect('/signup');
  }

  const referredBy =
    referralCode && referralCode.trim() !== ''
      ? referralCode.trim().toUpperCase()
      : null;

  req.session.pendingUser = { name, email, password, referredBy, otp, otpExpiry };
  req.session.otpEmail    = email;
  req.session.otpType     = 'signup';
  req.session.otpExpiry   = otpExpiry;
  req.session.resendCount = 0;
  req.session.success_msg = 'OTP sent successfully.';

  return res.redirect('/verify-otp');
});


// ─── OTP Verify ───────────────────────────────────────────────────────────────

exports.getVerifyOtp = (req, res) => {
  if (!req.session.otpEmail) {
    req.session.error_msg = 'Session expired. Please signup or login.';
    return res.redirect('/signup');
  }

  const success_msg = req.session.success_msg || null;
  const error_msg   = req.session.error_msg   || null;
  delete req.session.success_msg;
  delete req.session.error_msg;

  let rawExpiry = req.session.otpExpiry;
  let otpExpiry = 0;
  if (rawExpiry) {
    otpExpiry = typeof rawExpiry === 'number' ? rawExpiry : new Date(rawExpiry).getTime();
  }

  res.render('user/verify-otp', {
    title: 'Verify OTP - Livora',
    email: req.session.otpEmail,
    success_msg,
    error_msg,
    hideHeaderFooter: true,
    otpExpiry
  });
};

exports.postVerifyOtp = catchAsync(async (req, res, next) => {
  const { otp }   = req.body;
  const otpType   = req.session.otpType;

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
      name:       pendingUser.name,
      email:      pendingUser.email,
      password:   pendingUser.password,
      isVerified: true
    });

    if (pendingUser.referredBy) {
      await authService.processReferral(pendingUser.referredBy, newUser._id);
    }

    // Clear OTP temp state from session
    delete req.session.pendingUser;
    delete req.session.otpEmail;
    delete req.session.otpType;
    delete req.session.otpExpiry;
    delete req.session.resendCount;

 req.session.userId = newUser._id;
req.session.userEmail = newUser.email;
req.session.isLoggedIn = true;


    const redirectUrl = req.session.returnTo || '/home';
    delete req.session.returnTo;

    return res.json({ success: true, redirectUrl });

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

    const crypto      = require('crypto');
    const resetToken  = crypto.randomBytes(32).toString('hex');
    user.otp          = resetToken;
    user.otpExpiry    = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    delete req.session.otpEmail;
    delete req.session.otpType;
    delete req.session.otpExpiry;
    delete req.session.resendCount;

    return res.json({ success: true, redirectUrl: `/reset-password/${resetToken}` });
  }

  return res.status(400).json({ success: false, message: 'Invalid operation.' });
});


// ─── Resend OTP ───────────────────────────────────────────────────────────────

const MAX_OTP_RESEND = 3;

exports.postResendOtp = catchAsync(async (req, res) => {
  const otpType      = req.session.otpType;
  const currentCount = req.session.resendCount ?? 0;

  if (currentCount >= MAX_OTP_RESEND) {
    return res.status(429).json({
      success: false,
      resendLimitReached: true,
      message: 'Maximum resend limit reached. Please restart the process to request a new OTP.'
    });
  }

  if (otpType === 'signup') {
    const pendingUser = req.session.pendingUser;
    if (!pendingUser) {
      return res.status(400).json({ success: false, message: 'Session expired. Please start over.' });
    }

    const otp    = otpService.generateOtp();
    const expiry = otpService.generateOtpExpiry(2);
    pendingUser.otp       = otp;
    pendingUser.otpExpiry = expiry;

    await emailService.sendOtpEmail(pendingUser.email, otp);
    req.session.otpExpiry   = expiry;
    req.session.resendCount = currentCount + 1;
    return res.json({ success: true, message: 'OTP sent successfully.', otpExpiry: expiry });

  } else if (otpType === 'forgot-password') {
    const email = req.session.otpEmail;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Session expired. Please start over.' });
    }

    const user = await userService.findByEmail(email);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const otp    = otpService.generateOtp();
    const expiry = otpService.generateOtpExpiry(2);
    user.otp         = otp;
    user.otpExpiry   = new Date(expiry);

    await user.save();
    await emailService.sendOtpEmail(email, otp);

    req.session.otpExpiry   = expiry;
    req.session.resendCount = currentCount + 1;
    return res.json({ success: true, message: 'OTP sent successfully.', otpExpiry: expiry });
  }

  return res.status(400).json({ success: false, message: 'Invalid operation.' });
});


// ─── Login ────────────────────────────────────────────────────────────────────

// exports.getLogin = (req, res) => {
//   let errorMsg        = req.session.error_msg || res.locals.error_msg || null;
//   const oldInput      = req.session.oldInput || {};
//   let validationErrors = req.session.validationErrors || [];
//   const successMsg    = req.session.success_msg || res.locals.success_msg || null;

//   delete req.session.oldInput;
//   delete req.session.error_msg;
//   delete req.session.validationErrors;
//   delete req.session.success_msg;

//   if (req.query.blocked === 'true') {
//     errorMsg = 'Your account has been blocked by the administrator.';
//   }

//   if (errorMsg && validationErrors.length === 0) {
//     validationErrors.push({ msg: errorMsg });
//   }

//   res.render('user/login', {
//     title: 'Login - Livora',
//     errors: validationErrors,
//     oldInput,
//     success_msg: successMsg,
//     hideHeaderFooter: true
//   });
// };


exports.getLogin = (req, res) => {
  let errorMsg = req.session.error_msg || null;
  const successMsg = req.session.success_msg || null;
  const oldInput = req.session.oldInput || {};
  let validationErrors = req.session.validationErrors || [];

  delete req.session.error_msg;
  delete req.session.success_msg;
  delete req.session.oldInput;
  delete req.session.validationErrors;

  if (req.query.blocked === 'true') {
    errorMsg = 'Your account has been blocked by the administrator.';
  }

  if (errorMsg && validationErrors.length === 0) {
    validationErrors.push({ msg: errorMsg });
  }

  res.render('user/login', {
    title: 'Login - Livora',
    errors: validationErrors,
    oldInput,
    success_msg: successMsg,
    hideHeaderFooter: true
  });
};

// exports.postLogin = catchAsync(async (req, res, next) => {
//   const { email, password, rememberMe } = req.body;

//   try {
//     const user = await authService.loginUser(email, password);

//     // Issue JWT cookie
   

//     req.session.success_msg = 'Logged in successfully.';

//     const redirectUrl = req.session.returnTo || '/home';
//     delete req.session.returnTo;

//     return res.redirect(redirectUrl);
//   } catch (error) {
//     if (error.isOperational) {
//       req.session.error_msg = error.message;
//       req.session.oldInput  = { email };
//       return res.redirect('/login');
//     }
//     next(error);
//   }
// });


// ─── Forgot Password ──────────────────────────────────────────────────────────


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

      const redirectUrl = req.session.returnTo || '/home';
      delete req.session.returnTo;

      req.session.save((err) => {
        if (err) return next(err);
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

exports.getForgotPassword = (req, res) => {
  const oldInput   = req.session.oldInput || {};
  const errors     = req.session.validationErrors || [];
  const successMsg = req.session.success_msg || res.locals.success_msg || null;
  const errorMsg   = req.session.error_msg   || res.locals.error_msg   || null;

  delete req.session.oldInput;
  delete req.session.validationErrors;
  delete req.session.success_msg;
  delete req.session.error_msg;

  res.render('user/forgot-password', {
    title: 'Forgot Password - Livora',
    errors,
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

    user.otp       = otp;
    user.otpExpiry = expiry;
    await user.save();

    await emailService.sendResetPasswordOtpEmail(email, otp);
    req.session.otpEmail    = email;
    req.session.otpType     = 'forgot-password';
    req.session.otpExpiry   = expiry;
    req.session.resendCount = 0;
    req.session.success_msg = 'OTP sent successfully.';

    return req.session.save((err) => {
      if (err) return next(err);
      return res.redirect('/verify-otp');
    });

  } catch (error) {
    if (error.isOperational) {
      req.session.validationErrors = [{ path: 'email', msg: error.message }];
      req.session.error_msg        = 'Please correct the highlighted fields and try again.';
      req.session.oldInput         = { email };

      return req.session.save((err) => {
        if (err) return next(err);
        return res.redirect('/forgot-password');
      });
    }

    next(error);
  }
});


// ─── Reset Password ───────────────────────────────────────────────────────────

exports.getResetPassword = async (req, res) => {
  const { token } = req.params;

  try {
    const User = require('../models/User');
    const user = await User.findOne({ otp: token, otpExpiry: { $gt: new Date() } });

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
  const user = await User.findOne({ otp: token, otpExpiry: { $gt: new Date() } });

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

    user.otp       = null;
    user.otpExpiry = null;
    await user.save();

    req.session.success_msg = 'Password reset successfully. Please log in with your new password.';
    return req.session.save((err) => {
      if (err) return next(err);
      res.redirect('/login');
    });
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


// ─── Logout ───────────────────────────────────────────────────────────────────

// exports.logout = (req, res, next) => {
//   // Clear the JWT cookie — this is the entire logout action for JWT auth
//   clearUserCookie(res);

//   // Also destroy the session to wipe flash messages and OTP state
//   if (req.session) {
//     req.session.destroy((err) => {
//       if (err) console.error('Session destroy error on logout:', err);
//       res.redirect('/login');
//     });
//   } else {
//     res.redirect('/login');
//   }
// };

exports.logout = (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('Session destroy error on logout:', err);
      return res.redirect('/home');
    }

    res.clearCookie('connect.sid'); // or your custom session cookie name
    return res.redirect('/login');
  });
};


// ─── Google OAuth Callback ────────────────────────────────────────────────────

exports.googleCallback = (req, res, next) => {
  // req.user is set by Passport's authenticate() in the route
  const user = req.user;

  // Issue JWT cookie — no session auth keys needed
 
  req.session.success_msg = 'Logged in successfully.';
  const redirectUrl = req.session.returnTo || '/home';
  delete req.session.returnTo;

  return res.redirect(redirectUrl);
};
