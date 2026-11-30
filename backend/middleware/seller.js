const SellerShop = require('../models/SellerShop');
const SellerSubscription = require('../models/SellerSubscription');

const requireSeller = async (req, res, next) => {
  try {
    const shop = await SellerShop.findOne({ ownerId: req.user.id }).sort({ createdAt: -1 });
    if (!shop) return res.status(404).json({ message: 'Create a seller shop first' });
    if (shop.status !== 'approved') return res.status(403).json({ message: 'Your shop is not approved yet', shopStatus: shop.status });
    const now = new Date();
    const subscription = await SellerSubscription.findOne({ shopId: shop._id, $or: [
      { status: 'trialing', trialEnd: { $gt: now } },
      { status: 'active', currentPeriodEnd: { $gt: now } }
    ] }).sort({ currentPeriodEnd: -1, trialEnd: -1 });
    const trialValid = subscription && subscription.status === 'trialing' && subscription.trialEnd > now;
    const paidValid = subscription && subscription.status === 'active' && subscription.currentPeriodEnd > now;
    if (!trialValid && !paidValid) {
      const latest = await SellerSubscription.findOne({ shopId: shop._id }).sort({ createdAt: -1 });
      return res.status(402).json({ message: 'Seller subscription is inactive. Choose a plan and submit payment for admin verification.', subscriptionStatus: latest?.status || 'missing' });
    }
    req.sellerShop = shop;
    req.sellerSubscription = subscription;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = { requireSeller };
