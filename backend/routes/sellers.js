const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const { auth, adminAuth } = require('../middleware/auth');
const { requireSeller } = require('../middleware/seller');
const SellerShop = require('../models/SellerShop');
const SellerSubscription = require('../models/SellerSubscription');
const Product = require('../models/Product');
const Order = require('../models/Order');
const { upload } = require('../config/cloudinary');
const MarketplaceSettings = require('../models/MarketplaceSettings');

const PLANS = {
  starter: { id: 'starter', name: 'Starter', monthlyRwf: 5000, productLimit: 50, description: 'For growing independent sellers' },
  growth: { id: 'growth', name: 'Growth', monthlyRwf: 15000, productLimit: 500, description: 'For established shops with larger catalogs' }
};
const slugify = value => String(value || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100);

router.get('/plans', async (req, res) => {
  const settings = await MarketplaceSettings.findOne({ key: 'default' }).lean();
  res.json({ trialDays: 30, plans: Object.values(PLANS), commissionPercent: settings?.commissionPercent ?? 10, payment: { provider: settings?.sellerSubscriptionProvider || 'Both', merchantNumber: settings?.sellerSubscriptionMerchant || '', instructions: settings?.sellerSubscriptionInstructions || 'Contact marketplace support for the subscription payment account.' }, note: 'New approved shops receive a 30-day trial. Subscription payment is manually verified until an online billing provider is configured.' });
});

router.post('/apply', auth, async (req, res) => {
  try {
    const { name, slug, description, contactEmail, phone, address } = req.body || {};
    if (!name || !contactEmail || !phone || !address) return res.status(400).json({ message: 'Shop name, contact email, phone and address are required' });
    const existing = await SellerShop.findOne({ ownerId: req.user.id });
    if (existing && existing.status !== 'rejected') return res.status(409).json({ message: 'You already have a shop application', shop: existing });
    const normalizedSlug = slugify(slug || name);
    if (normalizedSlug.length < 3) return res.status(400).json({ message: 'Shop URL must contain at least 3 characters' });
    if (await SellerShop.findOne({ slug: normalizedSlug })) return res.status(409).json({ message: 'This shop URL is already taken' });
    const shop = existing ? Object.assign(existing, { name: name.trim(), slug: normalizedSlug, description, contactEmail, phone, address, status: 'pending', reviewNote: undefined, updatedAt: new Date() }) : await SellerShop.create({ ownerId: req.user.id, name: name.trim(), slug: normalizedSlug, description, contactEmail, phone, address, status: 'pending' });
    await shop.save();
    res.status(existing ? 200 : 201).json({ shop, message: 'Application submitted. A marketplace administrator must approve your shop.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/me', auth, async (req, res) => {
  try {
    const shop = await SellerShop.findOne({ ownerId: req.user.id }).sort({ createdAt: -1 });
    if (!shop) return res.status(404).json({ message: 'No seller shop found' });
    const now = new Date();
    const subscription = await SellerSubscription.findOne({ shopId: shop._id, $or: [ { status: 'trialing', trialEnd: { $gt: now } }, { status: 'active', currentPeriodEnd: { $gt: now } } ] }).sort({ currentPeriodEnd: -1, trialEnd: -1 });
    const pendingPayment = await SellerSubscription.findOne({ shopId: shop._id, status: 'payment_pending' }).sort({ createdAt: -1 });
    res.json({ shop, subscription, pendingPayment, plans: Object.values(PLANS), trialDays: 30 });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

router.get('/public/:slug', async (req, res) => {
  try {
    const shop = await SellerShop.findOne({ slug: req.params.slug, status: 'approved' }).select('name slug description logo banner createdAt');
    if (!shop) return res.status(404).json({ message: 'Shop not found' });
    const products = await Product.find({ shopId: shop._id, isPublished: true, status: 'published' }).sort('-createdAt').limit(100);
    res.json({ shop, products });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

router.put('/me', auth, requireSeller, async (req, res) => {
  try {
    const allowed = ['name', 'description', 'logo', 'banner', 'contactEmail', 'phone', 'address'];
    allowed.forEach(key => { if (req.body[key] !== undefined) req.sellerShop[key] = req.body[key]; });
    req.sellerShop.updatedAt = new Date();
    await req.sellerShop.save();
    res.json(req.sellerShop);
  } catch (error) { res.status(400).json({ message: error.message }); }
});

router.get('/dashboard', auth, requireSeller, async (req, res) => {
  try {
    const shopId = req.sellerShop._id;
    const products = await Product.countDocuments({ shopId });
    const liveProducts = await Product.countDocuments({ shopId, isPublished: true, status: 'published' });
    const orderItems = await Order.aggregate([
      { $unwind: '$sellerOrders' },
      { $match: { 'sellerOrders.shopId': shopId } },
      { $group: { _id: null, orderCount: { $addToSet: '$_id' }, units: { $sum: '$sellerOrders.units' }, grossRwf: { $sum: { $cond: [{ $ne: ['$sellerOrders.status', 'cancelled'] }, '$sellerOrders.grossRwf', 0] } }, commissionRwf: { $sum: { $cond: [{ $ne: ['$sellerOrders.status', 'cancelled'] }, '$sellerOrders.commissionRwf', 0] } }, sellerNetRwf: { $sum: { $cond: [{ $ne: ['$sellerOrders.status', 'cancelled'] }, '$sellerOrders.sellerNetRwf', 0] } }, pendingPayoutRwf: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'delivered'] }, { $eq: ['$paymentStatus', 'completed'] }, { $eq: ['$sellerOrders.payoutStatus', 'pending'] }] }, '$sellerOrders.sellerNetRwf', 0] } } } }
    ]);
    res.json({ shop: req.sellerShop, subscription: req.sellerSubscription, products, liveProducts, orders: orderItems[0]?.orderCount?.length || 0, unitsSold: orderItems[0]?.units || 0, grossRwf: orderItems[0]?.grossRwf || 0, commissionRwf: orderItems[0]?.commissionRwf || 0, sellerNetRwf: orderItems[0]?.sellerNetRwf || 0, pendingPayoutRwf: orderItems[0]?.pendingPayoutRwf || 0 });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

router.post('/upload', auth, requireSeller, upload.array('images', 10), async (req, res) => {
  if (!req.files || !req.files.length) return res.status(400).json({ message: 'Select at least one image' });
  res.json({ urls: req.files.map(file => file.path) });
});

router.get('/products', auth, requireSeller, async (req, res) => {
  const products = await Product.find({ shopId: req.sellerShop._id }).sort('-createdAt');
  res.json(products);
});

router.post('/products', auth, requireSeller, async (req, res) => {
  try {
    const { name, brand, category, price, description, images, stock, salePrice, sizes, colors, variants, sku, tags } = req.body || {};
    if (!name || !brand || !category || !description || !Array.isArray(images) || !images.length || !Number.isFinite(Number(price)) || Number(price) <= 0) {
      return res.status(400).json({ message: 'Name, brand, category, positive price, description and at least one image are required' });
    }
    const plan = PLANS[req.sellerSubscription.plan] || PLANS.starter;
    const count = await Product.countDocuments({ shopId: req.sellerShop._id });
    if (count >= plan.productLimit) return res.status(403).json({ message: `Your ${plan.name} plan allows ${plan.productLimit} products` });
    const product = await Product.create({
      name, brand, category, price: Number(price), description, images,
      salePrice: salePrice ? Number(salePrice) : undefined,
      stock: Math.max(0, Number(stock) || 0), sizes: sizes || [], colors: colors || [], variants: variants || [],
      sku, slug: `${req.sellerShop.slug}-${slugify(name)}-${Date.now().toString(36)}`, tags: tags || [], isPublished: false, status: 'draft',
      sellerId: req.user.id, shopId: req.sellerShop._id
    });
    res.status(201).json(product);
  } catch (error) { res.status(400).json({ message: error.message }); }
});

router.put('/products/:id', auth, requireSeller, async (req, res) => {
  try {
    const product = await Product.findOne({ _id: req.params.id, shopId: req.sellerShop._id });
    if (!product) return res.status(404).json({ message: 'Product not found in your shop' });
    const allowed = ['name','brand','category','subcategory','audience','price','salePrice','description','shortDescription','images','sizes','colors','variants','stock','tags','sku'];
    allowed.forEach(key => { if (req.body[key] !== undefined) product[key] = req.body[key]; });
    product.isPublished = false;
    product.status = 'draft';
    product.marketplaceReviewStatus = 'rejected';
    await product.save();
    res.json(product);
  } catch (error) { res.status(400).json({ message: error.message }); }
});

router.delete('/products/:id', auth, requireSeller, async (req, res) => {
  const result = await Product.deleteOne({ _id: req.params.id, shopId: req.sellerShop._id });
  if (!result.deletedCount) return res.status(404).json({ message: 'Product not found in your shop' });
  res.json({ message: 'Product deleted' });
});

router.get('/orders', auth, requireSeller, async (req, res) => {
  const orders = await Order.find({ 'sellerOrders.shopId': req.sellerShop._id }).sort('-createdAt').limit(200)
    .select('orderNumber customerName phone deliveryAddress paymentMethod paymentStatus status createdAt updatedAt sellerOrders items');
  res.json(orders.map(order => {
    const doc = order.toObject();
    doc.items = doc.items.filter(item => String(item.shopId) === String(req.sellerShop._id));
    doc.sellerOrders = doc.sellerOrders.filter(group => String(group.shopId) === String(req.sellerShop._id));
    delete doc.email;
    delete doc.notes;
    delete doc.location;
    delete doc.trackingTokenHash;
    return doc;
  }));
});

router.put('/orders/:orderId/status', auth, requireSeller, async (req, res) => {
  const allowed = ['confirmed', 'shipped', 'delivered', 'cancelled'];
  if (!allowed.includes(req.body.status)) return res.status(400).json({ message: 'Invalid fulfillment status' });

  const order = await Order.findOne({ _id: req.params.orderId, 'sellerOrders.shopId': req.sellerShop._id });
  if (!order) return res.status(404).json({ message: 'Order not found for your shop' });
  if (req.body.status === 'cancelled' && order.paymentStatus !== 'pending') return res.status(409).json({ message: 'Orders with a reported or completed payment must be handled by marketplace support for safe cancellation/refund.' });
  if (req.body.status === 'confirmed' && ['momo','airtel'].includes(order.paymentMethod) && order.paymentStatus !== 'completed') return res.status(409).json({ message: 'Verify Mobile Money payment before confirming fulfillment.' });
  const fulfillment = order.sellerOrders.find(group => String(group.shopId) === String(req.sellerShop._id));
  if (!fulfillment) return res.status(404).json({ message: 'Shop fulfillment not found' });
  if (['delivered', 'cancelled'].includes(fulfillment.status)) return res.status(409).json({ message: 'This shop fulfillment is already closed' });
  if (['shipped', 'delivered'].includes(req.body.status) && ['momo', 'airtel'].includes(order.paymentMethod) && order.paymentStatus !== 'completed') return res.status(409).json({ message: 'Verify the Mobile Money payment before shipping or delivering this order.' });
  const transitions = { pending: ['confirmed','cancelled'], confirmed: ['shipped','cancelled'], shipped: ['delivered'] };
  if (!(transitions[fulfillment.status] || []).includes(req.body.status)) return res.status(409).json({ message: 'Invalid fulfillment status transition' });
  if (req.body.status === 'cancelled') {
    const Product = require('../models/Product');
    for (const index of fulfillment.itemIndexes || []) {
      const item = order.items[index];
      if (!item?.productId) continue;
      const product = await Product.findById(item.productId);
      if (!product) continue;
      if (product.variants && product.variants.length && item.size && item.size !== 'N/A') {
        await Product.updateOne({ _id: item.productId, variants: { $elemMatch: { size: item.size, color: item.color } } }, { $inc: { 'variants.$.stock': item.quantity } });
      } else {
        await Product.updateOne({ _id: item.productId }, { $inc: { stock: item.quantity } });
      }
    }
  }
  fulfillment.status = req.body.status;
  if (req.body.trackingNumber !== undefined) fulfillment.trackingNumber = String(req.body.trackingNumber).trim().slice(0,120);
  fulfillment.updatedAt = new Date();
  const states = order.sellerOrders.map(group => group.status);
  if (states.length && states.every(status => status === 'delivered')) { order.status = 'delivered'; order.deliveredAt = new Date(); }
  if (order.status === 'delivered' && order.paymentMethod === 'cash') { order.paymentStatus = 'completed'; order.paymentVerifiedAt = new Date(); }
  else if (states.length && states.every(status => status === 'cancelled')) order.status = 'cancelled';
  else if (states.length && states.every(status => ['shipped','delivered','cancelled'].includes(status)) && states.some(status => status === 'shipped' || status === 'delivered')) order.status = 'shipped';
  else if (states.length && states.every(status => ['confirmed','shipped','delivered','cancelled'].includes(status)) && states.some(status => ['confirmed','shipped','delivered'].includes(status))) order.status = 'confirmed';
  else order.status = 'pending';
  order.updatedAt = new Date();
  await order.save();
  res.json({ message: 'Shop fulfillment updated', fulfillment });
});

router.post('/subscription/report-payment', auth, async (req, res) => {
  try {
    const shop = await SellerShop.findOne({ ownerId: req.user.id });
    if (!shop || shop.status !== 'approved') return res.status(403).json({ message: 'Approved shop required' });
    const plan = PLANS[req.body.plan];
    if (!plan) return res.status(400).json({ message: 'Choose a valid plan' });
    const reference = String(req.body.reference || '').trim();
    if (reference.length < 5 || reference.length > 120) return res.status(400).json({ message: 'Enter a valid Mobile Money transaction reference' });
    const subscription = await SellerSubscription.create({ shopId: shop._id, plan: plan.id, status: 'payment_pending', trialStart: new Date(), trialEnd: new Date(), amountRwf: plan.monthlyRwf, paymentReference: reference, paymentReportedAt: new Date() });
    res.status(201).json({ message: 'Payment reference submitted for admin verification. Your subscription is not active until verified.', subscription });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

router.post('/products/:id/submit-review', auth, requireSeller, async (req, res) => {
  const product = await Product.findOne({ _id: req.params.id, shopId: req.sellerShop._id });
  if (!product) return res.status(404).json({ message: 'Product not found in your shop' });
  if (!product.name || !product.description || !product.images?.length || !(product.price > 0)) return res.status(400).json({ message: 'Complete product details before submitting for review' });
  product.marketplaceReviewStatus = 'pending';
  product.isPublished = false;
  product.status = 'draft';
  await product.save();
  res.json({ message: 'Product submitted for marketplace review', product });
});

router.get('/admin/products/review', adminAuth, async (req, res) => {
  const products = await Product.find({ shopId: { $ne: null }, marketplaceReviewStatus: 'pending' }).populate('shopId', 'name slug').sort('createdAt').limit(200);
  res.json(products);
});

router.put('/admin/products/:productId/approve', adminAuth, async (req, res) => {
  const product = await Product.findById(req.params.productId);
  if (!product || !product.shopId) return res.status(404).json({ message: 'Marketplace product not found' });
  const shop = await SellerShop.findOne({ _id: product.shopId, status: 'approved' });
  if (!shop) return res.status(409).json({ message: 'Seller shop must be approved first' });
  product.marketplaceReviewStatus = 'approved';
  product.isPublished = true;
  product.status = 'published';
  product.publishDate = new Date();
  await product.save();
  res.json({ message: 'Product approved and published', product });
});

router.put('/admin/products/:productId/reject', adminAuth, async (req, res) => {
  const product = await Product.findOneAndUpdate({ _id: req.params.productId, shopId: { $ne: null } }, { marketplaceReviewStatus: 'rejected', isPublished: false, status: 'draft' }, { new: true });
  if (!product) return res.status(404).json({ message: 'Marketplace product not found' });
  res.json({ message: 'Product rejected', product });
});

router.get('/admin/settings', adminAuth, async (req, res) => {
  let settings = await MarketplaceSettings.findOne({ key: 'default' });
  if (!settings) settings = await MarketplaceSettings.create({ key: 'default' });
  res.json(settings);
});

router.put('/admin/settings', adminAuth, async (req, res) => {
  try {
    const provider = ['MTN MoMo','Airtel Money','Both'].includes(req.body.sellerSubscriptionProvider) ? req.body.sellerSubscriptionProvider : 'Both';
    const merchant = String(req.body.sellerSubscriptionMerchant || '').trim().slice(0, 100);
    const instructions = String(req.body.sellerSubscriptionInstructions || '').trim().slice(0, 1000);
    const commissionPercent = Math.max(0, Math.min(50, Number(req.body.commissionPercent ?? 10) || 0));
    const deliveryFeeRwf = Math.max(0, Math.min(1000000, Number(req.body.deliveryFeeRwf ?? 5000) || 0));
    const freeDeliveryThresholdRwf = Math.max(0, Math.min(10000000, Number(req.body.freeDeliveryThresholdRwf ?? 50000) || 0));
    const freeDeliveryAreas = Array.isArray(req.body.freeDeliveryAreas) ? req.body.freeDeliveryAreas.map(area=>String(area).trim()).filter(Boolean).slice(0,20) : ['Kigali'];
    const settings = await MarketplaceSettings.findOneAndUpdate({ key: 'default' }, {
      key: 'default', sellerSubscriptionProvider: provider, sellerSubscriptionMerchant: merchant, commissionPercent,
      sellerSubscriptionInstructions: instructions || 'Contact marketplace support for subscription payment details.', deliveryFeeRwf, freeDeliveryThresholdRwf, freeDeliveryAreas, updatedAt: new Date()
    }, { new: true, upsert: true, runValidators: true });
    res.json({ message: 'Marketplace subscription payment settings saved', settings });
  } catch (error) { res.status(400).json({ message: error.message }); }
});

router.get('/admin/applications', adminAuth, async (req, res) => {
  const shops = await SellerShop.find({ status: 'pending' }).sort('createdAt').limit(200);
  res.json(shops);
});

router.put('/admin/:shopId/approve', adminAuth, async (req, res) => {
  try {
    const shop = await SellerShop.findById(req.params.shopId);
    if (!shop) return res.status(404).json({ message: 'Shop not found' });
    shop.status = 'approved'; shop.approvedAt = new Date(); shop.reviewNote = String(req.body.note || 'Approved'); shop.updatedAt = new Date();
    await shop.save();
    const existing = await SellerSubscription.findOne({ shopId: shop._id });
    if (!existing) {
      const start = new Date(); const end = new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000);
      await SellerSubscription.create({ shopId: shop._id, plan: 'starter', status: 'trialing', trialStart: start, trialEnd: end, currentPeriodStart: start, currentPeriodEnd: end, amountRwf: 0 });
    }
    res.json({ message: 'Shop approved and 30-day free trial started', shop });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

router.put('/admin/:shopId/reject', adminAuth, async (req, res) => {
  const shop = await SellerShop.findByIdAndUpdate(req.params.shopId, { status: 'rejected', reviewNote: String(req.body.note || 'Rejected'), updatedAt: new Date() }, { new: true });
  if (!shop) return res.status(404).json({ message: 'Shop not found' });
  res.json(shop);
});

router.get('/admin/payouts/pending', adminAuth, async (req, res) => {
  const orders = await Order.find({ status: 'delivered', paymentStatus: 'completed', 'sellerOrders.payoutStatus': 'pending' }).populate('sellerOrders.shopId', 'name slug').sort('-deliveredAt').limit(300);
  const payouts = [];
  for (const order of orders) {
    for (const group of order.sellerOrders) {
      if (group.payoutStatus === 'pending' && group.status === 'delivered') payouts.push({ orderId: order._id, orderNumber: order.orderNumber, shop: group.shopId, sellerId: group.sellerId, grossRwf: group.grossRwf, commissionRwf: group.commissionRwf, sellerNetRwf: group.sellerNetRwf, payoutStatus: group.payoutStatus });
    }
  }
  res.json(payouts);
});

router.put('/admin/orders/:orderId/shops/:shopId/payout', adminAuth, async (req, res) => {
  const reference = String(req.body.reference || '').trim();
  if (reference.length < 4 || reference.length > 120) return res.status(400).json({ message: 'Actual seller payout transaction reference is required' });
  const order = await Order.findOne({ _id: req.params.orderId, status: 'delivered', paymentStatus: 'completed' });
  if (!order) return res.status(404).json({ message: 'Delivered and paid order not found' });
  const group = order.sellerOrders.find(item => String(item.shopId) === String(req.params.shopId));
  if (!group || group.status !== 'delivered') return res.status(409).json({ message: 'Seller fulfillment is not delivered' });
  if (group.payoutStatus === 'paid') return res.status(409).json({ message: 'Seller payout already recorded' });
  group.payoutStatus = 'paid'; group.payoutReference = reference; group.payoutPaidAt = new Date(); order.updatedAt = new Date();
  await order.save();
  res.json({ message: 'Manual seller payout recorded. This endpoint does not transfer funds.', payout: group });
});

router.get('/admin/subscriptions/pending', adminAuth, async (req, res) => {
  const subscriptions = await SellerSubscription.find({ status: 'payment_pending', paymentReportedAt: { $ne: null }, paymentVerifiedAt: null }).populate('shopId', 'name slug ownerId');
  res.json(subscriptions);
});

router.put('/admin/subscriptions/:subscriptionId/verify', adminAuth, async (req, res) => {
  try {
    const subscription = await SellerSubscription.findById(req.params.subscriptionId);
    if (!subscription) return res.status(404).json({ message: 'Subscription not found' });
    if (!subscription.paymentReference || subscription.paymentVerifiedAt) return res.status(409).json({ message: 'No pending payment reference to verify' });
    const now = new Date(); const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    subscription.status = 'active'; subscription.paymentVerifiedAt = now; subscription.currentPeriodStart = now; subscription.currentPeriodEnd = periodEnd; subscription.updatedAt = now;
    await subscription.save();
    res.json({ message: 'Subscription payment verified and activated', subscription });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

module.exports = router;
