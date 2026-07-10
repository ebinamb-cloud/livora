const User = require('../models/User');
const bcrypt = require('bcrypt');
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const emailService = require('../services/emailService');
const otpService = require('../services/otpService');

// Multer config for Profile Image
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, path.join(__dirname, '../resources/uploads/users'));
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, 'profile-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const fileFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png|webp/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype);

  if (extname && mimetype) {
    return cb(null, true);
  } else {
    cb(new Error('Only jpg, jpeg, png, and webp images are allowed'));
  }
};

const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: fileFilter
});

exports.uploadProfileImage = (req, res, next) => {
  const uploadSingle = upload.single('profileImage');
  uploadSingle(req, res, function (err) {
    if (err instanceof multer.MulterError) {
      req.session.error_msg = err.message;
      return res.redirect('/profile/edit');
    } else if (err) {
      req.session.error_msg = err.message;
      return res.redirect('/profile/edit');
    }
    next();
  });
};

// --- Controllers ---

exports.getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    if (!user) {
      delete req.session.userId;
      delete req.session.userEmail;
      delete req.session.isLoggedIn;
      return res.redirect('/login');
    }
    res.render('user/profile/index', {
      title: 'My Profile - Livora',
      user
    });
  } catch (error) {
    console.error(error);
    res.redirect('/login');
  }
};

exports.getEditProfile = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    if (!user) {
      delete req.session.userId;
      delete req.session.userEmail;
      delete req.session.isLoggedIn;
      return res.redirect('/login');
    }
    res.render('user/profile/edit', {
      title: 'Edit Profile - Livora',
      user
    });
  } catch (error) {
    console.error(error);
    res.redirect('/login');
  }
};

exports.postEditProfile = async (req, res) => {
  try {
    const { name, phone, dob, gender } = req.body;

    // ================= DOB VALIDATION =================
if (dob) {
    const birthDate = new Date(dob);
    const today = new Date();

    // Future date not allowed
    if (birthDate > today) {
        req.session.error_msg = 'Date of birth cannot be in the future.';
        return res.redirect('/profile/edit');
    }

    let age = today.getFullYear() - birthDate.getFullYear();

    const monthDifference = today.getMonth() - birthDate.getMonth();

    if (
        monthDifference < 0 ||
        (monthDifference === 0 &&
            today.getDate() < birthDate.getDate())
    ) {
        age--;
    }

    if (age < 18) {
        req.session.error_msg =
            'You must be at least 18 years old.';
        return res.redirect('/profile/edit');
    }
}

    const updateData = { name, phone, dob, gender };

    if (req.file) {
      updateData.profileImage = '/uploads/users/' + req.file.filename;
    } else if (req.body.removeImage === 'true') {
      updateData.profileImage = ''; // Remove image
    }

    await User.findByIdAndUpdate(req.session.userId, updateData);
    req.session.success_msg = 'Profile updated successfully.';
    res.redirect('/profile');
  } catch (error) {
    console.error(error);
    req.session.error_msg = 'Failed to update profile.';
    res.redirect('/profile/edit');
  }
};



exports.getChangePassword = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    if (!user) {
      delete req.session.userId;
      delete req.session.userEmail;
      delete req.session.isLoggedIn;
      return res.redirect('/login');
    }
    res.render('user/profile/change-password', {
      title: (user.googleId && !user.password) ? 'Create Password - Livora' : 'Change Password - Livora',
      user,
      path: '/profile/change-password'
    });
  } catch (error) {
    console.error(error);
    res.redirect('/login');
  }
};

exports.postChangePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    const user = await User.findById(req.session.userId);

    if (newPassword !== confirmPassword) {
      req.session.error_msg = 'Passwords do not match.';
      return res.redirect('/profile/change-password');
    }

    // Validation for new password
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/;
    if (!passwordRegex.test(newPassword)) {
      req.session.error_msg = 'Weak password.';
      return res.redirect('/profile/change-password');
    }

    const isCreating = !user.password;

    if (!isCreating) {
      if (newPassword === currentPassword) {
        req.session.error_msg = 'New password cannot be the same as current password.';
        return res.redirect('/profile/change-password');
      }
      
      const isMatch = await user.comparePassword(currentPassword);
      if (!isMatch) {
        req.session.error_msg = 'Current password incorrect.';
        return res.redirect('/profile/change-password');
      }
    }

    user.password = newPassword;
    await user.save(); // pre-save hook will hash it

    req.session.success_msg = isCreating ? 'Password created successfully.' : 'Password updated successfully.';
    res.redirect('/profile');
  } catch (error) {
    console.error(error);
    req.session.error_msg = 'Unable to update password.';
    res.redirect('/profile/change-password');
  }
};

// --- Email Update OTP Flow ---

const getTransporter = () => {
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: process.env.EMAIL_PORT,
    secure: false,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS
    }
  });
};

exports.getVerifyEmail = async (req, res) => {
  try {
    if (!req.session.newEmailPending || !req.session.emailOtp) {
      return res.redirect('/profile/edit');
    }
    
    const user = await User.findById(req.session.userId);
    res.render('user/profile/verify-email', {
      title: 'Verify Email - Livora',
      user,
      pendingEmail: req.session.newEmailPending
    });
  } catch (error) {
    console.error(error);
    res.redirect('/profile/edit');
  }
};

exports.sendEmailOtp = async (req, res) => {
  try {
    const { newEmail } = req.body;
    const user = await User.findById(req.session.userId);
    
    if (user.email === newEmail) {
      return res.status(400).json({ success: false, message: 'You cannot use your current email.' });
    }

    // Rate limiting: Maximum resend limit
    req.session.otpResendCount = (req.session.otpResendCount || 0) + 1;
    if (req.session.otpResendCount > 3) {
      return res.status(429).json({ success: false, message: 'Maximum OTP resend limit reached. Try again later.' });
    }

    // Check if email already exists
    const existingUser = await User.findOne({ email: newEmail });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'Email already exists.' });
    }

    console.log(`[DEBUG] Recipient email: ${newEmail}`);
    const otp = crypto.randomInt(100000, 999999).toString();
    console.log(`[DEBUG] OTP generated: ${otp}`);
    const otpExpiry = new Date(Date.now() + 120 * 1000); // 2 minutes

    req.session.newEmailPending = newEmail;
    req.session.emailOtp = otp;
    req.session.emailOtpExpiry = otpExpiry;

    const transporter = getTransporter();
    console.log(`[DEBUG] SMTP verification started`);
    await transporter.sendMail({
      from: `"Livora" <${process.env.EMAIL_FROM}>`,
      to: newEmail,
      subject: 'Verify your new email address',
      text: `Your OTP to change email is ${otp}. It is valid for 5 minutes.`
    });
    console.log(`[DEBUG] Email successfully sent to ${newEmail}`);
    console.log(`[DEBUG] Redirect started to /profile/verify-email`);

    res.json({ success: true, redirectUrl: '/profile/verify-email' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Unable to update email.' });
  }
};

exports.verifyEmailOtp = async (req, res) => {
  try {
    const { otp } = req.body;
    
    if (!req.session.emailOtp || !req.session.emailOtpExpiry) {
      req.session.error_msg = 'OTP expired or not requested.';
      return res.redirect('/profile/verify-email');
    }

    if (new Date() > new Date(req.session.emailOtpExpiry)) {
      req.session.error_msg = 'OTP expired. Please resend.';
      return res.redirect('/profile/verify-email');
    }

    if (otp !== req.session.emailOtp) {
      req.session.error_msg = 'Invalid OTP.';
      return res.redirect('/profile/verify-email');
    }

    // OTP is valid, update email
    const user = await User.findById(req.session.userId);
    console.log(`[DEBUG] OTP verification success for ${req.session.newEmailPending}`);
    user.email = req.session.newEmailPending;
    user.emailVerified = true;
    await user.save();

    // Update Session
    req.session.userEmail = user.email;

    // Clear session variables
    delete req.session.newEmailPending;
    delete req.session.emailOtp;
    delete req.session.emailOtpExpiry;
    delete req.session.otpResendCount;

    req.session.success_msg = 'Email updated successfully.';
    res.redirect('/profile');
  } catch (error) {
    console.error(error);
    req.session.error_msg = 'Unable to update email.';
    res.redirect('/profile/verify-email');
  }
};

exports.resendEmailOtp = async (req, res) => {
  try {
    const pendingEmail = req.session.newEmailPending;
    
    if (!pendingEmail) {
      return res.status(400).json({ success: false, message: 'No pending email change.' });
    }

    req.session.otpResendCount = (req.session.otpResendCount || 0) + 1;
    if (req.session.otpResendCount > 3) {
      return res.status(429).json({ success: false, message: 'Maximum OTP resend limit reached. Try again later.' });
    }

    const otp = crypto.randomInt(100000, 999999).toString();
    const otpExpiry = new Date(Date.now() + 120 * 1000); // 2 minutes

    req.session.emailOtp = otp;
    req.session.emailOtpExpiry = otpExpiry;

    const transporter = getTransporter();
    await transporter.sendMail({
      from: `"Livora" <${process.env.EMAIL_FROM}>`,
      to: pendingEmail,
      subject: 'Verify your new email address (Resend)',
      text: `Your new OTP to change email is ${otp}. It is valid for 5 minutes.`
    });

    res.json({ success: true, message: 'OTP resent successfully.' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Unable to resend OTP.' });
  }
};


