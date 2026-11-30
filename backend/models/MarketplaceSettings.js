const mongoose = require('mongoose');
const marketplaceSettingsSchema = new mongoose.Schema({
  key: { type: String, default: 'default', unique: true },
  commissionPercent: { type: Number, min: 0, max: 50, default: 10 },
  deliveryFeeRwf: { type: Number, min: 0, default: 5000 },
  freeDeliveryThresholdRwf: { type: Number, min: 0, default: 50000 },
  freeDeliveryAreas: { type: [String], default: ['Kigali'] },
  sellerSubscriptionProvider: { type: String, enum: ['MTN MoMo','Airtel Money','Both'], default: 'Both' },
  sellerSubscriptionMerchant: { type: String, default: '' },
  sellerSubscriptionInstructions: { type: String, default: 'Contact marketplace support for the subscription payment account.' },
  updatedAt: { type: Date, default: Date.now }
});
module.exports = mongoose.model('MarketplaceSettings', marketplaceSettingsSchema);
