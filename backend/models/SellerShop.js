const mongoose = require('mongoose');

const sellerShopSchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120 },
  description: { type: String, default: '', maxlength: 2000 },
  logo: String,
  banner: String,
  contactEmail: { type: String, required: true, lowercase: true, trim: true },
  phone: { type: String, required: true, trim: true },
  address: { type: String, required: true, trim: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'suspended'], default: 'pending', index: true },
  reviewNote: String,
  approvedAt: Date,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});
sellerShopSchema.index({ ownerId: 1, status: 1 });
module.exports = mongoose.model('SellerShop', sellerShopSchema);
