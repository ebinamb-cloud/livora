import mongoose from 'mongoose';
import { ORDER_STATUS, RETURN_STATUS, REQUEST_STATUS } from '../constants/orderStatus.js';

const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    productName: {
      type: String,
      required: true,
      trim: true,
    },
    productImage: {
      type: String,
      default: '',
    },
    color: {
      type: String,
      default: '',
      trim: true,
    },
    size: {
      type: String,
      default: '',
      trim: true,
    },
    fabric: {
      type: String,
      default: '',
      trim: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    originalPrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    variantPrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    productOfferDiscount: {
      type: Number,
      default: 0,
      min: 0,
    },
    categoryOfferDiscount: {
      type: Number,
      default: 0,
      min: 0,
    },
    appliedOfferDiscount: {
      type: Number,
      default: 0,
      min: 0,
    },
    offerPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    itemTotal: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: Object.values(ORDER_STATUS),
      default: ORDER_STATUS.PENDING,
    },
    cancelRequest: {
      requested: { type: Boolean, default: false },
      reason: { type: String, default: '', trim: true },
      status: {
        type: String,
        enum: Object.values(REQUEST_STATUS),
        default: REQUEST_STATUS.NONE,
      },
      requestedAt: { type: Date },
    },
    returnRequest: {
      requested: { type: Boolean, default: false },
      reason: { type: String, default: '', trim: true },
      status: {
        type: String,
        enum: Object.values(REQUEST_STATUS),
        default: REQUEST_STATUS.NONE,
      },
      requestedAt: { type: Date },
    },
    returnStatus: {
      type: String,
      enum: Object.values(RETURN_STATUS),
      default: RETURN_STATUS.NONE,
    },
    cancellationReason: {
      type: String,
      default: '',
      trim: true,
    },
    cancelledAt: {
      type: Date,
    },
    returnReason: {
      type: String,
      default: '',
      trim: true,
    },
    returnedAt: {
      type: Date,
    },
    deliveredAt: {
      type: Date,
    },
    refunded: {
      type: Boolean,
      default: false,
    },
    refundAmount: {
      type: Number,
      default: 0,
    },
    statusHistory: [
      {
        previousStatus: { type: String, required: true },
        newStatus: { type: String, required: true },
        changedAt: { type: Date, default: Date.now },
        undone: { type: Boolean, default: false },
      },
    ],
  },
  { _id: true }
);

const shippingAddressSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    alternatePhone: { type: String, default: '', trim: true },
    house: { type: String, required: true, trim: true },
    street: { type: String, required: true, trim: true },
    landmark: { type: String, default: '', trim: true },
    city: { type: String, required: true, trim: true },
    district: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    country: { type: String, default: 'India', trim: true },
    pincode: { type: String, required: true, trim: true },
    addressType: { type: String, default: 'Home', trim: true },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    items: [orderItemSchema],
    shippingAddress: {
      type: shippingAddressSchema,
      required: true,
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
    },
    couponCode: {
      type: String,
      default: '',
      trim: true,
    },
    couponDiscount: {
      type: Number,
      default: 0,
      min: 0,
    },
    tax: {
      type: Number,
      default: 0,
      min: 0,
    },
    taxRate: {
      type: Number,
      default: 18,
      min: 0,
    },
    shippingFee: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    refundedAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    paymentMethod: {
      type: String,
      enum: ['Cash on Delivery', 'Wallet', 'Online Payment'],
      default: 'Cash on Delivery',
    },
    paymentStatus: {
      type: String,
      enum: ['Pending', 'Paid', 'Failed', 'Refunded'],
      default: 'Pending',
    },
    paymentFailedAt: {
      type: Date,
      default: null,
    },
    razorpayOrderId: {
      type: String,
      default: null,
    },
    razorpayPaymentId: {
      type: String,
      default: null,
    },
    razorpaySignature: {
      type: String,
      default: null,
    },
    orderStatus: {
      type: String,
      enum: [
        ...Object.values(ORDER_STATUS),
        ...Object.values(RETURN_STATUS).filter((s) => s !== RETURN_STATUS.NONE),
      ],
      default: ORDER_STATUS.PENDING,
    },
    cancellationReason: {
      type: String,
      default: '',
      trim: true,
    },
    cancelledAt: {
      type: Date,
    },
    returnReason: {
      type: String,
      default: '',
      trim: true,
    },
    returnedAt: {
      type: Date,
    },
    returnStatus: {
      type: String,
      enum: Object.values(REQUEST_STATUS),
      default: REQUEST_STATUS.NONE,
    },
    estimatedDeliveryDate: {
      type: Date,
      default: null,
    },
    deliveredAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

orderSchema.index({ user: 1, createdAt: -1 });

export default mongoose.model('Order', orderSchema);
