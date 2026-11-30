const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
  orderNumber: { type: String, unique: true, sparse: true, index: true },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: false
  },
  customerName: {
    type: String,
    required: true
  },
  email: {
    type: String,
    required: true
  },
  items: [{
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'SellerShop' },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product'
    },
    name: String,
    category: String,
    image: String,
    quantity: Number,
    price: Number,
    size: String,
    color: String
  }],
  sellerOrders: [{
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'SellerShop' },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    itemIndexes: [Number],
    status: { type: String, enum: ['pending','confirmed','shipped','delivered','cancelled'], default: 'pending' },
    trackingNumber: String,
    updatedAt: Date,
    units: { type: Number, default: 0 },
    grossRwf: { type: Number, default: 0 },
    discountRwf: { type: Number, default: 0 },
    subtotalRwf: { type: Number, default: 0 },
    commissionPercent: { type: Number, default: 10 },
    commissionRwf: { type: Number, default: 0 },
    sellerNetRwf: { type: Number, default: 0 },
    payoutStatus: { type: String, enum: ['pending','paid'], default: 'pending' },
    payoutReference: String,
    payoutPaidAt: Date
  }],
  subtotal: {
    type: Number,
    required: true
  },
  deliveryFee: {
    type: Number,
    default: 0
  },
  discount: {
    type: Number,
    default: 0
  },
  couponCode: {
    type: String,
    uppercase: true
  },
  total: {
    type: Number,
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'],
    default: 'pending'
  },
  paymentMethod: {
    type: String,
    enum: ['momo', 'airtel', 'card', 'cash'],
    required: true
  },
  paymentStatus: {
    type: String,
    enum: ['pending', 'reported', 'completed', 'failed'],
    default: 'pending'
  },
  deliveryAddress: {
    type: String,
    required: true
  },
  location: {
    lat: Number,
    lng: Number
  },
  deliveryPerson: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  assignedAt: Date,
  deliveredAt: Date,
  phone: String,
  notes: String,
  adminNote: String,
  deliveryNote: String,
  transactionId: String,
  trackingTokenHash: { type: String, select: false },
  paymentProofNote: { type: String, maxlength: 1000 },
  paymentReportedAt: Date,
  paymentVerifiedAt: Date,
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model('Order', orderSchema);
