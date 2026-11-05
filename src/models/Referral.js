import mongoose from 'mongoose';

const referralSchema = new mongoose.Schema(
  {
    referrer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Referrer user is required'],
    },
    referredUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Referred user is required'],
      unique: true,
    },
    referralCode: {
      type: String,
      required: [true, 'Referral code is required'],
      trim: true,
    },
    rewardAmount: {
      type: Number,
      default: 100,
      min: [0, 'Reward amount cannot be negative'],
    },
    status: {
      type: String,
      enum: [
        'Pending',
        'Approved',
        'Rejected',
        'pending',
        'approved',
        'rejected',
        'completed',
        'cancelled',
      ],
      default: 'Pending',
    },
    rewardCredited: {
      type: Boolean,
      default: false,
    },
    rewardedAt: {
      type: Date,
      default: null,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

referralSchema.index({ referrer: 1, createdAt: -1 });
referralSchema.index({ referralCode: 1 });

export default mongoose.model('Referral', referralSchema);
