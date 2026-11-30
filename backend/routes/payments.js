const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const Order = require('../models/Order');
const { auth, adminAuth } = require('../middleware/auth');

const clean = value => typeof value === 'string' ? value.trim() : '';

/**
 * Manual Mobile Money: no payment gateway is called and no payment is
 * automatically marked completed. Merchant numbers and carrier-specific
 * USSD dial strings must be configured by the shop owner.
 */
router.get('/manual/config', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    currency: 'RWF',
    providers: {
      momo: {
        name: 'MTN Mobile Money',
        merchantNumber: clean(process.env.MTN_MERCHANT_NUMBER),
        ussdDial: clean(process.env.MTN_USSD_DIAL)
      },
      airtel: {
        name: 'Airtel Money',
        merchantNumber: clean(process.env.AIRTEL_MERCHANT_NUMBER),
        ussdDial: clean(process.env.AIRTEL_USSD_DIAL)
      }
    },
    instructions: 'Send the exact order total to the displayed merchant account. A USSD shortcut may be offered only when the shop configures a valid carrier-supported dial string. Customer must confirm the USSD prompt and enter their own PIN.'
  });
});

// Customer reports a transfer. This is NOT proof of payment and never marks it paid.
router.post('/manual/report', async (req, res) => {
  try {
    const orderId = clean(req.body && req.body.orderId);
    const transactionId = clean(req.body && req.body.transactionId);
    const note = clean(req.body && req.body.note);
    if (!orderId || !transactionId || transactionId.length < 4 || transactionId.length > 120) {
      return res.status(400).json({ message: 'Order ID and a valid Mobile Money transaction reference are required.' });
    }
    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    if (!['momo', 'airtel'].includes(order.paymentMethod)) {
      return res.status(400).json({ message: 'This order is not a Mobile Money order.' });
    }
    if (order.paymentStatus === 'completed') {
      return res.status(409).json({ message: 'Payment has already been verified.' });
    }
    order.transactionId = transactionId;
    order.paymentProofNote = note.slice(0, 1000);
    order.paymentReportedAt = new Date();
    order.paymentStatus = 'reported';
    await order.save();
    return res.json({
      message: 'Payment reference submitted. Your order remains pending until the shop verifies the transfer.',
      orderId: order._id,
      paymentStatus: order.paymentStatus
    });
  } catch (error) {
    return res.status(500).json({ message: 'Could not submit payment reference.' });
  }
});

// Only a signed-in administrator can verify and mark a reported transfer paid.
router.post('/manual/:orderId/verify', adminAuth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    if (!['momo', 'airtel'].includes(order.paymentMethod)) {
      return res.status(400).json({ message: 'Only Mobile Money orders can be verified here.' });
    }
    if (order.paymentStatus === 'completed') {
      return res.json({ message: 'Payment is already verified.', order });
    }
    if (order.paymentStatus !== 'reported' || !order.transactionId) {
      return res.status(409).json({ message: 'Customer has not submitted a transaction reference yet.' });
    }
    order.paymentStatus = 'completed';
    order.paymentVerifiedAt = new Date();
    order.status = order.status === 'pending' ? 'confirmed' : order.status;
    await order.save();
    return res.json({ message: 'Payment marked verified by administrator.', order });
  } catch (error) {
    return res.status(500).json({ message: 'Could not verify payment.' });
  }
});

module.exports = router;
