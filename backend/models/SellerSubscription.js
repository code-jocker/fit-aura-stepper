const mongoose = require('mongoose');

const sellerSubscriptionSchema = new mongoose.Schema({
  shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'SellerShop', required: true, index: true },
  plan: { type: String, enum: ['starter', 'growth'], default: 'starter' },
  status: { type: String, enum: ['trialing', 'active', 'payment_pending', 'past_due', 'expired', 'cancelled'], default: 'trialing', index: true },
  trialStart: { type: Date, required: true },
  trialEnd: { type: Date, required: true },
  currentPeriodStart: Date,
  currentPeriodEnd: Date,
  amountRwf: { type: Number, default: 0 },
  paymentReference: { type: String, unique: true, sparse: true },
  paymentReportedAt: Date,
  paymentVerifiedAt: Date,
  cancelledAt: Date,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});
sellerSubscriptionSchema.index({ shopId: 1, status: 1 });
module.exports = mongoose.model('SellerSubscription', sellerSubscriptionSchema);
