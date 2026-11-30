const express = require('express');
const crypto = require('crypto');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const Order = require('../models/Order');
const { adminAuth, optionalAuth } = require('../middleware/auth');

const clean = value => typeof value === 'string' ? value.trim() : '';
const paymentReportLimiter = rateLimit({ windowMs: 60 * 1000, max: 8, standardHeaders: true, legacyHeaders: false, message: { message: 'Too many payment report attempts. Please wait a minute and try again.' } });

function guestTokenMatches(order, token) {
  if (!order.trackingTokenHash || !token) return false;
  const supplied = crypto.createHash('sha256').update(String(token)).digest();
  const expected = Buffer.from(order.trackingTokenHash, 'hex');
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

router.get('/manual/config', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    currency: 'RWF',
    providers: {
      momo: { name: 'MTN Mobile Money', merchantNumber: clean(process.env.MTN_MERCHANT_NUMBER), ussdDial: clean(process.env.MTN_USSD_DIAL) },
      airtel: { name: 'Airtel Money', merchantNumber: clean(process.env.AIRTEL_MERCHANT_NUMBER), ussdDial: clean(process.env.AIRTEL_USSD_DIAL) }
    },
    instructions: 'Send the exact order total to the displayed merchant account. The customer must confirm the carrier prompt and enter their own PIN.'
  });
});

// Order IDs are not authorization credentials. Require account ownership or the
// private guest tracking token before accepting a Mobile Money report.
router.post('/manual/report', optionalAuth, paymentReportLimiter, async (req, res) => {
  try {
    const orderId = clean(req.body && req.body.orderId);
    const transactionId = clean(req.body && req.body.transactionId);
    const note = clean(req.body && req.body.note);
    if (!/^[a-f\d]{24}$/i.test(orderId) || transactionId.length < 4 || transactionId.length > 120) {
      return res.status(400).json({ message: 'Order ID and a valid Mobile Money transaction reference are required.' });
    }
    const order = await Order.findById(orderId).select('+trackingTokenHash');
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    if (order.userId) {
      if (!req.user || String(order.userId) !== String(req.user.id)) return res.status(403).json({ message: 'Sign in to the account that placed this order to report payment.' });
    } else if (!guestTokenMatches(order, req.body.trackingToken || req.headers['x-order-tracking-token'])) {
      return res.status(403).json({ message: 'A valid private order tracking token is required to report payment.' });
    }
    if (!['momo', 'airtel'].includes(order.paymentMethod)) return res.status(400).json({ message: 'This order is not a Mobile Money order.' });
    if (order.status === 'cancelled') return res.status(409).json({ message: 'Cancelled orders cannot accept payment reports.' });
    if (order.paymentStatus === 'completed') return res.status(409).json({ message: 'Payment has already been verified.' });
    const duplicate = await Order.findOne({ _id: { $ne: order._id }, transactionId }).select('_id');
    if (duplicate) return res.status(409).json({ message: 'This transaction reference has already been used for another order.' });
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: { $ne: 'cancelled' }, paymentStatus: { $ne: 'completed' } },
      { $set: { transactionId, paymentProofNote: note.slice(0, 1000), paymentReportedAt: new Date(), paymentStatus: 'reported', updatedAt: new Date() } },
      { new: true }
    );
    if (!updated) return res.status(409).json({ message: 'Order state changed. Refresh and try again.' });
    return res.json({ message: 'Payment reference submitted. Your order remains pending until the shop verifies the transfer.', orderId: updated._id, paymentStatus: updated.paymentStatus });
  } catch (error) {
    console.error('Manual payment report failed:', error.message);
    return res.status(500).json({ message: 'Could not submit payment reference.' });
  }
});

router.post('/manual/:orderId/verify', adminAuth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    if (order.userId) {
      if (!req.user || String(order.userId) !== String(req.user.id)) return res.status(403).json({ message: 'Not authorized to report payment for this order.' });
    } else {
      const trackingToken = clean(req.body && req.body.trackingToken);
      const tokenHash = crypto.createHash('sha256').update(trackingToken).digest('hex');
      if (!trackingToken || !order.trackingTokenHash || tokenHash !== order.trackingTokenHash) return res.status(403).json({ message: 'Private guest order tracking token is required.' });
    }
    if (!['momo', 'airtel'].includes(order.paymentMethod)) return res.status(400).json({ message: 'Only Mobile Money orders can be verified here.' });
    if (order.paymentStatus === 'completed') return res.json({ message: 'Payment is already verified.', order });
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: { $ne: 'cancelled' }, paymentStatus: 'reported', transactionId: { $exists: true, $ne: '' } },
      { $set: { paymentStatus: 'completed', paymentVerifiedAt: new Date(), updatedAt: new Date() } },
      { new: true }
    );
    if (!updated) return res.status(409).json({ message: 'Only active orders with a submitted transaction reference can be verified.' });
    if (updated.status === 'pending') {
      updated.status = 'confirmed';
      await updated.save();
    }
    return res.json({ message: 'Payment marked verified by administrator.', order: updated });
  } catch (error) {
    console.error('Manual payment verification failed:', error.message);
    return res.status(500).json({ message: 'Could not verify payment.' });
  }
});

module.exports = router;
