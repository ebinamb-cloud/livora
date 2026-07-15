const User = require('../models/User');
const bcrypt = require('bcrypt');
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const emailService = require('../services/emailService');
const otpService = require('../services/otpService');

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


exports.getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    if (!user) {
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
      return res.redirect('/login');
    }
    const oldInput = req.session.oldInput;
    delete req.session.oldInput;

    // verifiedEmail is set after successful OTP and stays in session until
    // Save Changes is submitted. Do NOT delete it here.
    const verifiedEmail = req.session.verifiedEmail || null;

    res.render('user/profile/edit', {
      title: 'Edit Profile - Livora',
      user,
      oldInput,
      verifiedEmail
    });
  } catch (error) {
    console.error(error);
    res.redirect('/login');
  }
};

exports.postEditProfile = async (req, res) => {
  try {
    const { name, phone, dob, gender } = req.body;

    if (dob) {
      const birthDate = new Date(dob);
      const today = new Date();

      if (birthDate > today) {
        req.session.error_msg = 'Date of birth cannot be in the future.';
        req.session.oldInput = req.body;
        return res.redirect('/profile/edit'); // verifiedEmail preserved in session
      }

      let age = today.getFullYear() - birthDate.getFullYear();
      const monthDifference = today.getMonth() - birthDate.getMonth();
      if (monthDifference < 0 || (monthDifference === 0 && today.getDate() < birthDate.getDate())) {
        age--;
      }

      if (age < 18) {
        req.session.error_msg = 'You must be at least 18 years old.';
        req.session.oldInput = req.body;
        return res.redirect('/profile/edit'); // verifiedEmail preserved in session
      }
    }

    const updateData = { name, phone, dob, gender };

    // If an email was verified via OTP but not yet saved, include it now.
    // This is the only place that writes the new email to the DB.
    if (req.session.verifiedEmail) {
      updateData.email = req.session.verifiedEmail;
      updateData.emailVerified = true;
    }

    // Phone uniqueness check — skip if phone is empty or unchanged
    if (phone) {
      const phoneExists = await User.findOne({
        phone,
        _id: { $ne: req.session.userId }
      });
      if (phoneExists) {
        req.session.error_msg = 'Phone number is already in use.';
        req.session.oldInput = req.body;
        return res.redirect('/profile/edit'); // verifiedEmail preserved in session
      }
    }

    if (req.file) {
      updateData.profileImage = '/uploads/users/' + req.file.filename;
    } else if (req.body.removeImage === 'true') {
      updateData.profileImage = '';
    }

    await User.findByIdAndUpdate(req.session.userId, updateData);

    // Update session email if it changed
    if (updateData.email) {
      req.session.userEmail = updateData.email;
    }

    // Email is now committed — clear the pending verified email from session
    delete req.session.verifiedEmail;

    req.session.success_msg = 'Profile updated successfully.';
    res.redirect('/profile');
  } catch (error) {
    console.error(error);
    req.session.error_msg = 'Failed to update profile.';
    req.session.oldInput = req.body;
    res.redirect('/profile/edit');
  }
};



exports.getChangePassword = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    if (!user) {
      return res.redirect('/login');
    }
    // res.render('user/profile/change-password', {
    //   title: (user.googleId && !user.password) ? 'Create Password - Livora' : 'Change Password - Livora',
    //   user,
    //   path: '/profile/change-password'
    // });

 
res.render('user/profile/change-password', {


  
  title: (user.googleId && !user.password)
    ? 'Create Password - Livora'
    : 'Change Password - Livora',
  user,
  path: '/profile/change-password',
  // error_msg: req.session.error_msg || null,
  // success_msg: req.session.success_msg || null
});

req.session.error_msg = null;
req.session.success_msg = null;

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

    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/;
    if (!passwordRegex.test(newPassword)) {
      req.session.error_msg = 'Weak password.';
      return res.redirect('/profile/change-password');
    }

    const isCreating = !user.password;

    // if (!isCreating) {
    //   if (newPassword === currentPassword) {
    //     req.session.error_msg = 'New password cannot be the same as current password.';
    //     return res.redirect('/profile/change-password');
    //   }
      
    //   const isMatch = await user.comparePassword(currentPassword);
    //   if (!isMatch) {
    //     req.session.error_msg = 'Current password incorrect.';
    //     return res.redirect('/profile/change-password');
    //   }
    // }


// if (!isCreating) {
//   const isMatch = await user.comparePassword(currentPassword);

//   if (!isMatch) {
//     req.session.error_msg = 'Current password is incorrect.';
//     return res.redirect('/profile/change-password');
//   }

//   const isSamePassword = await bcrypt.compare(newPassword, user.password);

//   if (isSamePassword) {
//     req.session.error_msg = 'New password cannot be the same as your current password.';
//     return res.redirect('/profile/change-password');
//   }
// }



// if (!isCreating) {
//   if (newPassword === currentPassword) {
//     console.log("❌ SAME PASSWORD CONDITION HIT");
//     req.session.error_msg = "New password cannot be the same as your current password.";
//     return res.redirect("/profile/change-password");
//   }

//   const isMatch = await user.comparePassword(currentPassword);
//   if (!isMatch) {
//     req.session.error_msg = "Current password incorrect.";
//     return res.redirect("/profile/change-password");
//   }
// }



if (!isCreating) {

  const isMatch = await user.comparePassword(currentPassword);


  if (!isMatch) {
    req.session.error_msg = "Current password is incorrect.";
    return res.redirect("/profile/change-password");
  }

  const isSamePassword = await bcrypt.compare(newPassword, user.password);


  if (isSamePassword) {
    req.session.error_msg =
      "New password cannot be the same as your current password.";
    return res.redirect("/profile/change-password");
  }
}


    user.password = newPassword;
    await user.save(); 

    req.session.success_msg = isCreating ? 'Password created successfully.' : 'Password updated successfully.';
    res.redirect('/profile');
  } catch (error) {
    console.error(error);
    req.session.error_msg = 'Unable to update password.';
    res.redirect('/profile/change-password');
  }
};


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
      pendingEmail: req.session.newEmailPending,
      otpExpiry: req.session.emailOtpExpiry ? new Date(req.session.emailOtpExpiry).getTime() : 0
    });
  } catch (error) {
    console.error(error);
    res.redirect('/profile/edit');
  }
};

// exports.sendEmailOtp = async (req, res) => {
//   try {
//     const { newEmail, name, phone, dob, gender } = req.body;
//     const user = await User.findById(req.session.userId);

//     if (user.email === newEmail) {
//       return res.status(400).json({ success: false, message: 'You cannot use your current email.' });
//     }

//     req.session.otpResendCount = (req.session.otpResendCount || 0) + 1;
//     if (req.session.otpResendCount > 3) {
//       return res.status(429).json({ success: false, message: 'Maximum OTP resend limit reached. Try again later.' });
//     }

//     const existingUser = await User.findOne({ email: newEmail });
//     if (existingUser) {
//       return res.status(400).json({ success: false, message: 'Email already exists.' });
//     }

   

//     const otp = crypto.randomInt(100000, 999999).toString();



    
//     const otpExpiry = new Date(Date.now() + 120 * 1000);
//     req.session.newEmailPending = newEmail;
//     req.session.emailOtp = otp;
//     req.session.emailOtpExpiry = otpExpiry;

//     // Store the other form fields so the edit page can be pre-filled after
//     // OTP verification. These are NOT written to DB here.
//     req.session.pendingProfileUpdate = {
//       ...(name   && { name }),
//       ...(phone  && { phone }),
//       ...(dob    && { dob }),
//       ...(gender && { gender }),
//     };

//     const transporter = getTransporter();
//     await transporter.sendMail({
//       from: `"Livora" <${process.env.EMAIL_FROM}>`,
//       to: newEmail,
//       subject: 'Verify your new email address',
//       text: `Your OTP to change email is ${otp}. It is valid for 5 minutes.`
//     });

//     // Explicitly save session before responding so all OTP/pending data is
//     // committed to the store before the client hits /profile/verify-email.
//     req.session.save((err) => {
//       if (err) {
//         console.error('[Session save error in sendEmailOtp]', err);
//         return res.status(500).json({ success: false, message: 'Session error. Please try again.' });
//       }
//       res.json({ success: true, redirectUrl: '/profile/verify-email' });
//     });
//   } catch (error) {
//     console.error(error);
//     res.status(500).json({ success: false, message: 'Unable to update email.' });
//   }
// };

// exports.verifyEmailOtp = async (req, res) => {
//   try {
//     const { otp } = req.body;

//     if (!req.session.emailOtp || !req.session.emailOtpExpiry) {
//       return res.status(400).json({ success: false, message: 'OTP expired or not requested.' });
//     }

//     if (new Date() > new Date(req.session.emailOtpExpiry)) {
//       return res.status(400).json({ success: false, message: 'OTP expired. Please resend.' });
//     }

//     if (otp !== req.session.emailOtp) {
//       return res.status(400).json({ success: false, message: 'Invalid OTP.' });
//     }

//     // OTP passed — mark email as session-verified. It will be written to DB
//     // only when the user clicks Save Changes (postEditProfile).
//     req.session.verifiedEmail = req.session.newEmailPending;

//     // Pre-fill the edit form with the values the user had entered
//     const pending = req.session.pendingProfileUpdate || {};
//     req.session.oldInput = {
//       name:   pending.name,
//       phone:  pending.phone,
//       dob:    pending.dob,
//       gender: pending.gender,
//     };

//     // Clean up OTP keys
//     delete req.session.newEmailPending;
//     delete req.session.emailOtp;
//     delete req.session.emailOtpExpiry;
//     delete req.session.otpResendCount;
//     delete req.session.pendingProfileUpdate;

//     req.session.success_msg = 'Email verified! Review your details and click Save Changes.';

//     // Explicitly save session before responding so verifiedEmail and oldInput
//     // are committed to the store before getEditProfile reads them on redirect.
//     req.session.save((err) => {
//       if (err) {
//         console.error('[Session save error in verifyEmailOtp]', err);
//         return res.status(500).json({ success: false, message: 'Session error. Please try again.' });
//       }
//       return res.json({ success: true, redirectUrl: '/profile/edit' });
//     });
//   } catch (error) {
//     console.error(error);
//     return res.status(500).json({ success: false, message: 'Unable to verify OTP.' });
//   }
// };

// exports.resendEmailOtp = async (req, res) => {
//   try {
//     const pendingEmail = req.session.newEmailPending;
    
//     if (!pendingEmail) {
//       return res.status(400).json({ success: false, message: 'No pending email change.' });
//     }

//     req.session.otpResendCount = (req.session.otpResendCount || 0) + 1;
//     if (req.session.otpResendCount > 3) {
//       return res.status(429).json({ success: false, message: 'Maximum OTP resend limit reached. Try again later.' });
//     }

//     const otp = crypto.randomInt(100000, 999999).toString();
//     const otpExpiry = new Date(Date.now() + 120 * 1000); 

//     req.session.emailOtp = otp;
//     req.session.emailOtpExpiry = otpExpiry;

//     const transporter = getTransporter();
//     await transporter.sendMail({
//       from: `"Livora" <${process.env.EMAIL_FROM}>`,
//       to: pendingEmail,
//       subject: 'Verify your new email address (Resend)',
//       text: `Your new OTP to change email is ${otp}. It is valid for 5 minutes.`
//     });

//     res.json({ success: true, message: 'OTP resent successfully.', otpExpiry: req.session.emailOtpExpiry.getTime() });
//   } catch (error) {
//     console.error(error);
//     res.status(500).json({ success: false, message: 'Unable to resend OTP.' });
//   }
// };







exports.sendEmailOtp = async (req, res) => {
  try {
    const { newEmail, name, phone, dob, gender } = req.body;

    const user = await User.findById(req.session.userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found."
      });
    }

    if (user.email === newEmail) {
      return res.status(400).json({
        success: false,
        message: "You cannot use your current email."
      });
    }

    const existingUser = await User.findOne({ email: newEmail });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: "Email already exists."
      });
    }

    // Reset resend count for a fresh verification
    req.session.otpResendCount = 0;

    const otp = crypto.randomInt(100000, 999999).toString();
    const otpExpiry = new Date(Date.now() + 2 * 60 * 1000);

    console.log("\n========== PROFILE EMAIL OTP ==========");
    console.log("Email :", newEmail);
    console.log("OTP   :", otp);
    console.log("Expiry:", otpExpiry);
    console.log("=======================================\n");

    req.session.newEmailPending = newEmail;
    req.session.emailOtp = otp;
    req.session.emailOtpExpiry = otpExpiry;

    req.session.pendingProfileUpdate = {
      ...(name && { name }),
      ...(phone && { phone }),
      ...(dob && { dob }),
      ...(gender && { gender })
    };

    const transporter = getTransporter();

    await transporter.sendMail({
      from: `"Livora" <${process.env.EMAIL_FROM}>`,
      to: newEmail,
      subject: "Verify your new email address",
      text: `Your OTP is ${otp}. It is valid for 2 minutes.`
    });

    req.session.save(err => {
      if (err) {
        console.error(err);
        return res.status(500).json({
          success: false,
          message: "Session error."
        });
      }

      return res.json({
        success: true,
        redirectUrl: "/profile/verify-email"
      });
    });

  } catch (error) {
    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Unable to send OTP."
    });
  }
};



exports.verifyEmailOtp = async (req, res) => {
  try {

    const { otp } = req.body;

    if (!req.session.emailOtp || !req.session.emailOtpExpiry) {
      return res.status(400).json({
        success: false,
        message: "OTP expired or not requested."
      });
    }

    if (Date.now() > new Date(req.session.emailOtpExpiry).getTime()) {
      return res.status(400).json({
        success: false,
        message: "OTP expired. Please resend."
      });
    }

    if (otp !== req.session.emailOtp) {
      return res.status(400).json({
        success: false,
        message: "Invalid OTP."
      });
    }

    req.session.verifiedEmail = req.session.newEmailPending;

    req.session.oldInput = req.session.pendingProfileUpdate || {};

    delete req.session.newEmailPending;
    delete req.session.emailOtp;
    delete req.session.emailOtpExpiry;
    delete req.session.pendingProfileUpdate;
    delete req.session.otpResendCount;

    req.session.success_msg =
      "Email verified successfully. Click Save Changes to update your profile.";

    req.session.save(err => {

      if (err) {
        console.error(err);

        return res.status(500).json({
          success: false,
          message: "Session error."
        });
      }

      return res.json({
        success: true,
        redirectUrl: "/profile/edit"
      });

    });

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Unable to verify OTP."
    });

  }
};



exports.resendEmailOtp = async (req, res) => {

  try {

    const pendingEmail = req.session.newEmailPending;

    if (!pendingEmail) {
      return res.status(400).json({
        success: false,
        message: "No pending email change."
      });
    }

    req.session.otpResendCount =
      (req.session.otpResendCount || 0) + 1;

    if (req.session.otpResendCount >= 3) {
      return res.status(429).json({
        success: false,
        message: "Maximum OTP resend limit reached."
      });
    }

    const otp = crypto.randomInt(100000, 999999).toString();
    const otpExpiry = new Date(Date.now() + 2 * 60 * 1000);

    console.log("\n========== RESEND EMAIL OTP ==========");
    console.log("Email :", pendingEmail);
    console.log("OTP   :", otp);
    console.log("======================================\n");

    req.session.emailOtp = otp;
    req.session.emailOtpExpiry = otpExpiry;

    const transporter = getTransporter();

    await transporter.sendMail({
      from: `"Livora" <${process.env.EMAIL_FROM}>`,
      to: pendingEmail,
      subject: "Verify your new email address",
      text: `Your new OTP is ${otp}. It is valid for 2 minutes.`
    });

    req.session.save(err => {

      if (err) {
        console.error(err);

        return res.status(500).json({
          success: false,
          message: "Session error."
        });
      }

      return res.json({
        success: true,
        message: "OTP resent successfully.",
        otpExpiry: otpExpiry.getTime()
      });

    });

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Unable to resend OTP."
    });

  }

};