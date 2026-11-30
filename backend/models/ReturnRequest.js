const mongoose = require('mongoose');
const returnRequestSchema = new mongoose.Schema({
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  reason: { type: String, required: true, maxlength: 1000 },
  status: { type: String, enum: ['requested','approved','rejected','received','refund_pending','refunded','closed'], default: 'requested', index: true },
  items: [{
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: 'SellerShop' },
    name: String,
    quantity: { type: Number, min: 1 },
    unitPriceRwf: Number,
    refundAmountRwf: Number
  }],
  evidenceUrls: [String],
  adminNote: { type: String, maxlength: 1000 },
  refundStatus: { type: String, enum: ['not_applicable','pending','refunded'], default: 'not_applicable' },
  refundReference: String,
  requestedAt: { type: Date, default: Date.now },
  decidedAt: Date,
  refundedAt: Date,
  updatedAt: { type: Date, default: Date.now }
});
returnRequestSchema.index({ orderId: 1, userId: 1 });
module.exports = mongoose.model('ReturnRequest', returnRequestSchema);
