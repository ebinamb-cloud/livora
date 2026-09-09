const mongoose = require('mongoose');

const referralConfigSchema = new mongoose.Schema(
  {
    rewardAmount: {
      type: Number,
      default: 100,
      min: [0, 'Reward amount cannot be negative']
    },
    startDate: {
      type: Date,
      default: Date.now
    },
    expiryDate: {
      type: Date,
      default: null
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active'
    },
    isDeleted: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model('ReferralConfig', referralConfigSchema);
