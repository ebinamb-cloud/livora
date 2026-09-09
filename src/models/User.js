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

    isReferralProcessed: {
      type: Boolean,
      default: false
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
    },

    walletTransactions: [
      {
        amount: { type: Number, required: true },
        type: { type: String, enum: ['credit', 'debit'], required: true },
        description: { type: String, required: true },
        reason: { type: String, default: '', trim: true },
        orderId: { type: String, default: null, trim: true },
        date: { type: Date, default: Date.now }
      }
    ]
  },
  {
    timestamps: true
  }
);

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

userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password) return false;

  return await bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema);