const crypto = require('crypto');
const { validationResult } = require('express-validator');
const User = require('../models/User');
const otpService = require('../services/otpService');
const emailService = require('../services/emailService');

// GET /signup
exports.getSignup = (req, res) => {
  res.render('user/signup', {
    title: 'Sign Up - Livora',
    errors: [],
    oldInput: {},
    success_msg: req.session.success_msg || null,
    error_msg: req.session.error_msg || null,
    hideHeaderFooter: true
  });
  req.session.success_msg = null;
  req.session.error_msg = null;
};

// POST /signup
exports.postSignup = async (req, res, next) => {
  const { name, email, password, confirmPassword, referralCode, terms } = req.body;
  console.log(`[Signup Flow] Signup request received for email: ${email}`);
  const errors = validationResult(req);

  const renderWithError = (errMsg) => {
    return res.render('user/signup', {
      title: 'Sign Up - Livora',
      errors: errors.array(),
      oldInput: { name, email, referralCode },
      error_msg: errMsg,
      success_msg: null,
      hideHeaderFooter: true
    });
  };

  if (!errors.isEmpty()) {
    return renderWithError(null);
  }

  try {
    // Check if email already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return renderWithError('Email already exists.');
    }

    // Check referral if present
    let referredByUser = null;
    if (referralCode && referralCode.trim() !== '') {
      referredByUser = await User.findOne({ referralCode: referralCode.trim().toUpperCase() });
      if (!referredByUser) {
        return renderWithError('Invalid referral code.');
      }
    }

    // Generate 6-digit OTP
    const otp = otpService.generateOtp();
    const otpExpiry = new Date(Date.now() + 2 * 60 * 1000); // 2 minutes

    // Send OTP email FIRST
    try {
      await emailService.sendOtpEmail(email, otp);
    } catch (mailError) {
      console.error('[Signup Flow] Signup OTP Email Send Error:', mailError.stack || mailError);
      return renderWithError(`Unable to send OTP email. Please try again.`);
    }

    // Save pending user details in session ONLY AFTER email is successfully sent
    req.session.pendingUser = {
      name,
      email,
      password, // Plain password, will be hashed automatically by User model pre-save hook
      referredBy: referredByUser ? referredByUser.referralCode : null,
      otp,
      otpExpiry
    };

    // Save session info for verification page
    req.session.otpEmail = email;
    req.session.otpType = 'signup';
    req.session.success_msg = 'OTP sent successfully.';

    return res.redirect('/verify-otp');
  } catch (error) {
    console.error('Signup Error:', error);
    next(error);
  }
};

// GET /verify-otp
exports.getVerifyOtp = (req, res) => {
  if (!req.session.otpEmail) {
    req.session.error_msg = 'Session expired. Please signup or login.';
    return res.redirect('/signup');
  }

  res.render('user/verify-otp', {
    title: 'Verify OTP - Livora',
    email: req.session.otpEmail,
    success_msg: req.session.success_msg || null,
    error_msg: req.session.error_msg || null,
    hideHeaderFooter: true
  });
  req.session.success_msg = null;
  req.session.error_msg = null;
};

// POST /verify-otp
exports.postVerifyOtp = async (req, res, next) => {
  const { otp } = req.body;
  const otpType = req.session.otpType;

  try {
    if (otpType === 'signup') {
      const pendingUser = req.session.pendingUser;
      if (!pendingUser) {
        return res.status(400).json({ success: false, message: 'Session expired. Please try again.' });
      }

      // Check if OTP matches and has not expired
      if (pendingUser.otp !== otp) {
        return res.status(400).json({ success: false, message: 'Invalid OTP.' });
      }

      if (new Date() > new Date(pendingUser.otpExpiry)) {
        return res.status(400).json({ success: false, message: 'OTP expired.' });
      }

      // Create and save verified User in MongoDB
      const newUser = new User({
        name: pendingUser.name,
        email: pendingUser.email,
        password: pendingUser.password,
        referredBy: pendingUser.referredBy,
        isVerified: true
      });

      // Handle referral benefits
      if (newUser.referredBy) {
        const referrer = await User.findOne({ referralCode: newUser.referredBy });
        if (referrer) {
          referrer.walletBalance += 100; // Referrer gets 100
          await referrer.save();
          newUser.walletBalance += 50; // New user gets 50
        }
      }

      await newUser.save();

      // Establish session with regeneration to prevent session fixation
      // CRITICAL: return here to prevent fall-through to the 'Invalid operation' response
      return req.session.regenerate((err) => {
        if (err) return next(err);
        
        req.session.userId = newUser._id;
        req.session.userEmail = newUser.email;
        req.session.isLoggedIn = true;
        req.session.success_msg = 'Account created and verified successfully.';

        // Save session to store before responding, so the client redirect finds the session ready
        req.session.save((saveErr) => {
          if (saveErr) return next(saveErr);
          return res.json({ success: true, redirectUrl: '/home' });
        });
      });
    } else if (otpType === 'forgot-password') {
      const email = req.session.otpEmail;
      if (!email) {
        return res.status(400).json({ success: false, message: 'Session expired. Please try again.' });
      }

      const user = await User.findOne({ email });
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }

      if (!user.otp || user.otp !== otp) {
        return res.status(400).json({ success: false, message: 'Invalid OTP.' });
      }

      if (new Date() > user.otpExpiry) {
        return res.status(400).json({ success: false, message: 'OTP expired.' });
      }

      // Generate one-time reset token
      const resetToken = crypto.randomBytes(32).toString('hex');
      user.otp = resetToken; // Reuse OTP field for forgot-password reset token temporarily
      user.otpExpiry = new Date(Date.now() + 10 * 60 * 1000); 
      await user.save();

      delete req.session.otpEmail;
      delete req.session.otpType;

      return res.json({ success: true, redirectUrl: `/reset-password/${resetToken}` });
    }

    return res.status(400).json({ success: false, message: 'Invalid operation.' });
  } catch (error) {
    console.error('Verify OTP Error:', error);
    next(error);
  }
};

// POST /resend-otp
exports.postResendOtp = async (req, res) => {
  const otpType = req.session.otpType;

  try {
    if (otpType === 'signup') {
      const pendingUser = req.session.pendingUser;
      if (!pendingUser) {
        return res.status(400).json({ success: false, message: 'Session expired. Please start over.' });
      }

      const otp = otpService.generateOtp();
      pendingUser.otp = otp;
      pendingUser.otpExpiry = new Date(Date.now() + 2 * 60 * 1000); // 2 minutes

      await emailService.sendOtpEmail(pendingUser.email, otp);
      return res.json({ success: true, message: 'OTP sent successfully.' });
    } else if (otpType === 'forgot-password') {
      const email = req.session.otpEmail;
      if (!email) {
        return res.status(400).json({ success: false, message: 'Session expired. Please start over.' });
      }

      const user = await User.findOne({ email });
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }

      const otp = otpService.generateOtp();
      user.otp = otp;
      user.otpExpiry = new Date(Date.now() + 2 * 60 * 1000); // 2 minutes

      await user.save();
      await emailService.sendOtpEmail(email, otp);

      return res.json({ success: true, message: 'OTP sent successfully.' });
    }

    return res.status(400).json({ success: false, message: 'Invalid operation.' });
  } catch (error) {
    console.error('Resend OTP Error:', error);
    return res.status(500).json({ success: false, message: 'Error resending OTP.' });
  }
};

// GET /login
exports.getLogin = (req, res) => {
  let errorMsg = req.session.error_msg || null;
  if (req.query.blocked === 'true') {
    errorMsg = 'Your account has been blocked by the administrator.';
  }

  res.render('user/login', {
    title: 'Login - Livora',
    errors: [],
    oldInput: {},
    success_msg: req.session.success_msg || null,
    error_msg: errorMsg,
    hideHeaderFooter: true
  });
  
  req.session.success_msg = null;
  if (!req.query.blocked) req.session.error_msg = null;
};

// POST /login
exports.postLogin = async (req, res, next) => {
  const { email, password, rememberMe } = req.body;
  const errors = validationResult(req);

  const renderWithError = (errMsg) => {
    return res.render('user/login', {
      title: 'Login - Livora',
      errors: errors.array(),
      oldInput: { email },
      error_msg: errMsg,
      success_msg: null,
      hideHeaderFooter: true
    });
  };

  if (!errors.isEmpty()) {
    return renderWithError(null);
  }

  try {
    const user = await User.findOne({ email });
    if (!user) {
      return renderWithError('User not found.');
    }

    if (user.isBlocked) {
      return renderWithError('Your account has been blocked. Please contact support.');
    }

    if (!user.isVerified) {
      return renderWithError('Please verify your account first.');
    }

    // Google account without password check
    if (!user.password && user.googleId) {
      return renderWithError('Please log in using Google.');
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return renderWithError('Wrong password.');
    }

    // Establish session with regeneration
    req.session.regenerate((err) => {
      if (err) return next(err);

      req.session.userId = user._id;
      req.session.userEmail = user.email;
      req.session.isLoggedIn = true;

      // If rememberMe is checked, configure session to last 7 days
      if (rememberMe) {
        req.session.cookie.maxAge = 7 * 24 * 60 * 60 * 1000;
      } else {
        req.session.cookie.expires = false; // expires when browser closes
      }

      req.session.success_msg = 'Logged in successfully.';
      return req.session.save((err) => {
        if (err) return next(err);
        return res.redirect('/home');
      });
    });
  } catch (error) {
    console.error('Login Error:', error);
    next(error);
  }
};

// GET /forgot-password
exports.getForgotPassword = (req, res) => {
  res.render('user/forgot-password', {
    title: 'Forgot Password - Livora',
    errors: [],
    oldInput: {},
    success_msg: req.session.success_msg || null,
    error_msg: req.session.error_msg || null,
    hideHeaderFooter: true
  });
  req.session.success_msg = null;
  req.session.error_msg = null;
};

// POST /forgot-password
exports.postForgotPassword = async (req, res, next) => {
  const { email } = req.body;
  const errors = validationResult(req);

  const renderWithError = (errMsg) => {
    return res.render('user/forgot-password', {
      title: 'Forgot Password - Livora',
      errors: errors.array(),
      oldInput: { email },
      error_msg: errMsg,
      success_msg: null,
      hideHeaderFooter: true
    });
  };

  if (!errors.isEmpty()) {
    return renderWithError(null);
  }

  try {
    const user = await User.findOne({ email });
    if (!user) {
      return renderWithError('User not found.');
    }

    if (user.isBlocked) {
      return renderWithError('Account blocked.');
    }

    // Generate OTP
    const otp = otpService.generateOtp();
    user.otp = otp;
    user.otpExpiry = new Date(Date.now() + 2 * 60 * 1000);
    await user.save();

    try {
      await emailService.sendOtpEmail(email, otp);
    } catch (mailError) {
      console.error('[Signup Flow] ForgotPassword OTP Email Send Error:', mailError.stack || mailError);
      return renderWithError(`Unable to send OTP email. Please try again.`);
    }

    req.session.otpEmail = email;
    req.session.otpType = 'forgot-password';
    req.session.success_msg = 'OTP sent successfully.';

    return res.redirect('/verify-otp');
  } catch (error) {
    console.error('Forgot Password Error:', error);
    next(error);
  }
};

// GET /reset-password/:token
exports.getResetPassword = async (req, res) => {
  const { token } = req.params;

  try {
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

// POST /reset-password
exports.postResetPassword = async (req, res, next) => {
  const { token, password, confirmPassword } = req.body;
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    return res.render('user/reset-password', {
      title: 'Reset Password - Livora',
      token,
      errors: errors.array(),
      error_msg: null,
      success_msg: null,
      hideHeaderFooter: true
    });
  }

  try {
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

    // Set new password (will be hashed automatically by pre-save)
    user.password = password;
    user.otp = null;
    user.otpExpiry = null;
    await user.save();

    req.session.success_msg = 'Password updated successfully.';
    return res.redirect('/login');
  } catch (error) {
    next(error);
  }
};

// POST /logout
exports.logout = (req, res, next) => {
  // Clear passport session if exists
  req.logout(function(err) {
    if (err) { return next(err); }
    
    delete req.session.userId;
    delete req.session.userEmail;
    delete req.session.isLoggedIn;

    if (!req.session.adminLoggedIn) {
      req.session.destroy((err) => {
        if (err) {
          console.error('Session destroy error on logout:', err);
        }
        res.clearCookie('connect.sid');
        // Redirect to login after logout
        res.redirect('/login');
      });
    } else {
      req.session.save((err) => {
        if (err) console.error('Session save error on logout:', err);
        res.redirect('/login');
      });
    }
  });
};

// Google Callback
exports.googleCallback = (req, res, next) => {
  const passportUser = req.session.passport;
  req.session.regenerate((err) => {
    if (err) return next(err);
    
    // Restore passport session data
    if (passportUser) {
      req.session.passport = passportUser;
    }

    // Passport successfully authenticated. Set session variables.
    req.session.userId = req.user._id;
    req.session.userEmail = req.user.email;
    req.session.isLoggedIn = true;

    req.session.success_msg = 'Logged in successfully.';
    return req.session.save((saveErr) => {
      if (saveErr) return next(saveErr);
      res.redirect('/home');
    });
  });
};
