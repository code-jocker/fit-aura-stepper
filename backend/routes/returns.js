const express = require('express');
const router = express.Router();
const { auth, adminAuth } = require('../middleware/auth');
const ReturnRequest = require('../models/ReturnRequest');
const Order = require('../models/Order');

router.post('/', auth, async (req, res) => {
  try {
    const { orderId, items, reason, evidenceUrls } = req.body || {};
    if (!orderId || !Array.isArray(items) || !items.length || items.length > 30 || !reason || String(reason).trim().length < 5) return res.status(400).json({ message: 'Order, return items and a reason of at least 5 characters are required' });
    const order = await Order.findOne({ _id: orderId, userId: req.user.id });
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (order.status !== 'delivered' || order.paymentStatus !== 'completed') return res.status(409).json({ message: 'Only delivered and paid orders can be returned' });
    const deliveredAt = order.deliveredAt || order.updatedAt || order.createdAt;
    if (Date.now() - new Date(deliveredAt).getTime() > 30 * 86400000) return res.status(409).json({ message: 'Return window is 30 days from delivery' });
    const requested = [];
    for (const requestItem of items) {
      const productId = String(requestItem.productId || '');
      const quantity = Number(requestItem.quantity);
      if (!/^[a-f\d]{24}$/i.test(productId) || !Number.isInteger(quantity) || quantity < 1) return res.status(400).json({ message: 'Invalid return item or quantity' });
      const purchased = order.items.filter(item => String(item.productId) === productId).reduce((sum,item)=>sum+Number(item.quantity||0),0);
      if (!purchased) return res.status(400).json({ message: 'Product was not purchased in this order' });
      const prior = await ReturnRequest.find({ orderId, status: { $nin: ['rejected','closed'] }, 'items.productId': productId });
      const alreadyRequested = prior.reduce((sum,entry)=>sum+entry.items.filter(item=>String(item.productId)===productId).reduce((n,item)=>n+Number(item.quantity||0),0),0);
      if (alreadyRequested + quantity > purchased) return res.status(409).json({ message: 'Return quantity exceeds the remaining purchased quantity' });
      const matches = order.items.filter(item => String(item.productId) === productId);
      let remaining = quantity;
      for (const match of matches) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, Number(match.quantity||0));
        requested.push({ productId: match.productId, sellerId: match.sellerId, shopId: match.shopId, name: match.name, quantity: take, unitPriceRwf: match.price, refundAmountRwf: match.price * take });
        remaining -= take;
      }
    }
    const request = await ReturnRequest.create({ orderId, userId: req.user.id, reason: String(reason).trim(), items: requested, evidenceUrls: Array.isArray(evidenceUrls) ? evidenceUrls.slice(0,8).filter(url=>typeof url==='string'&&/^https:\/\//i.test(url)) : [] });
    res.status(201).json({ message: 'Return request submitted for review', request });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

router.get('/my', auth, async (req, res) => {
  const requests = await ReturnRequest.find({ userId: req.user.id }).sort('-requestedAt').populate('orderId', 'orderNumber createdAt');
  res.json(requests);
});

router.get('/admin', adminAuth, async (req, res) => {
  const filter = req.query.status ? { status: req.query.status } : {};
  const requests = await ReturnRequest.find(filter).populate('orderId', 'orderNumber customerName phone').populate('userId', 'name email').sort('-requestedAt').limit(300);
  res.json(requests);
});

router.put('/:id/decision', adminAuth, async (req, res) => {
  const { decision, note } = req.body || {};
  if (!['approved','rejected'].includes(decision)) return res.status(400).json({ message: 'Decision must be approved or rejected' });
  const request = await ReturnRequest.findById(req.params.id);
  if (!request) return res.status(404).json({ message: 'Return request not found' });
  if (request.status !== 'requested') return res.status(409).json({ message: 'Return request has already been reviewed' });
  request.status = decision;
  request.refundStatus = decision === 'approved' ? 'pending' : 'not_applicable';
  request.adminNote = String(note || '').slice(0,1000);
  request.decidedAt = new Date(); request.updatedAt = new Date();
  await request.save();
  res.json({ message: `Return ${decision}`, request });
});

router.put('/:id/mark-refunded', adminAuth, async (req, res) => {
  const request = await ReturnRequest.findById(req.params.id);
  if (!request) return res.status(404).json({ message: 'Return request not found' });
  if (request.status !== 'approved' || request.refundStatus !== 'pending') return res.status(409).json({ message: 'Only approved return requests awaiting refund can be marked refunded' });
  const reference = String(req.body.reference || '').trim();
  if (reference.length < 4) return res.status(400).json({ message: 'Enter the actual refund transaction reference' });
  request.status = 'refunded'; request.refundStatus = 'refunded'; request.refundReference = reference; request.refundedAt = new Date(); request.updatedAt = new Date();
  await request.save();
  res.json({ message: 'Manual refund recorded. This endpoint does not transfer funds.', request });
});

module.exports = router;
