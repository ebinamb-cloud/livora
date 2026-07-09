// const mongoose = require('mongoose');
// const bcrypt = require('bcrypt');

// const userSchema = new mongoose.Schema({
//   name: {
//     type: String,
//     required: [true, 'Name is required'],
//     trim: true,
//     minlength: [3, 'Name must be at least 3 characters long']
//   },
//   email: {
//     type: String,
//     required: [true, 'Email is required'],
//     unique: true,
//     trim: true,
//     lowercase: true
//   },
//   password: {
//     type: String,
//     // Password is only optional if they signup via Google OAuth
//     required: function() {
//       return !this.googleId;
//     }
//   },
//   phone: {
//     type: String,
//     trim: true,
//     default: ''
//   },
//   referralCode: {
//     type: String,
//     unique: true,
//     sparse: true // Allows multiple null/undefined values if not set yet, though we'll generate one
//   },
//   referredBy: {
//     type: String,
//     default: null
//   },
//   walletBalance: {
//     type: Number,
//     default: 0
//   },
//   isVerified: {
//     type: Boolean,
//     default: false
//   },
//   isBlocked: {
//     type: Boolean,
//     default: false
//   },
//   googleId: {
//     type: String,
//     default: null
//   },
//   profileImage: {
//     type: String,
//     default: ''
//   },
//   role: {
//     type: String,
//     enum: ['user', 'admin'],
//     default: 'user'
//   },
//   otp: {
//     type: String,
//     default: null
//   },
//   otpExpiry: {
//     type: Date,
//     default: null
//   }
// }, {
//   timestamps: true
// });

// // Generate referral code before validation if not present
// userSchema.pre('validate', function(next) {
//   if (!this.referralCode) {
//     // Generate a unique 8 character alphanumeric referral code
//     this.referralCode = 'LIV' + Math.random().toString(36).substring(2, 7).toUpperCase();
//   }
//   next();
// });

// // Hash password before saving
// // userSchema.pre('save', async function(next) {
// //   const user = this;
// //   if (!user.isModified('password')) return next();

// //   try {
// //     const salt = await bcrypt.genSalt(10);
// //     user.password = await bcrypt.hash(user.password, salt);
// //     next();
// //   } catch (error) {
// //     next(error);
// //   }
// // });

// userSchema.pre('save', async function () {
//   if (!this.isModified('password')) {
//     return;
//   }

//   const salt = await bcrypt.genSalt(10);
//   this.password = await bcrypt.hash(this.password, salt);
// });

// // Helper method to compare passwords
// userSchema.methods.comparePassword = async function(candidatePassword) {
//   if (!this.password) return false;
//   return bcrypt.compare(candidatePassword, this.password);
// };

// const User = mongoose.model('User', userSchema);

// module.exports = User;
























const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [3, 'Name must be at least 3 characters long']
    },

    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      trim: true,
      lowercase: true
    },

    pendingEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: null
    },

    password: {
      type: String,
      required: function () {
        return !this.googleId;
      }
    },

    phone: {
      type: String,
      trim: true,
      default: ''
    },

    referralCode: {
      type: String,
      unique: true,
      sparse: true
    },

    referredBy: {
      type: String,
      default: null
    },

    walletBalance: {
      type: Number,
      default: 0
    },

    isVerified: {
      type: Boolean,
      default: false
    },

    isBlocked: {
      type: Boolean,
      default: false
    },

    googleId: {
      type: String,
      default: null
    },

    profileImage: {
      type: String,
      default: ''
    },

    dob: {
      type: Date,
      default: null
    },

    gender: {
      type: String,
      enum: ['Male', 'Female', 'Other'],
      default: null
    },

    provider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local'
    },

    emailVerified: {
      type: Boolean,
      default: false
    },

    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user'
    },

    otp: {
      type: String,
      default: null
    },

    otpExpiry: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

// Generate referral code
userSchema.pre('validate', function () {
  if (!this.referralCode) {
    this.referralCode =
      'LIV' +
      Math.random()
        .toString(36)
        .substring(2, 7)
        .toUpperCase();
  }
});

// Hash password
userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// Compare Password
userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password) return false;

  return await bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema); 