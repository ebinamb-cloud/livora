import mongoose from 'mongoose';

const offerSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Offer title is required'],
      trim: true,
      minlength: [2, 'Offer title must be at least 2 characters long'],
      maxlength: [100, 'Offer title cannot exceed 100 characters'],
    },
    offerType: {
      type: String,
      enum: ['Product', 'Category'],
      required: [true, 'Offer type is required'],
    },
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      default: null,
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      default: null,
    },
    discountPercentage: {
      type: Number,
      required: [true, 'Discount percentage is required'],
      min: [1, 'Discount percentage must be at least 1%'],
      max: [99, 'Discount percentage cannot exceed 99%'],
    },
    startDate: {
      type: Date,
      default: null,
    },
    expiryDate: {
      type: Date,
      default: null,
    },
    isListed: {
      type: Boolean,
      default: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

offerSchema.index({ offerType: 1, isDeleted: 1 });
offerSchema.index({ product: 1 });
offerSchema.index({ category: 1 });

export default mongoose.model('Offer', offerSchema);
