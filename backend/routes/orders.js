const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { auth, optionalAuth, adminAuth } = require('../middleware/auth');
const { validateOrderUpdate } = require('../middleware/validation');
const Order = require('../models/Order');
const User = require('../models/User');

async function releaseInventory(reservations) {
  const Product = require('../models/Product');
  for (const item of [...reservations].reverse()) {
    if (item.hasVariants) {
      await Product.updateOne({ _id: item.productId, variants: { $elemMatch: { size: item.size, color: item.color } } }, { $inc: { 'variants.$.stock': item.quantity } }).catch(() => {});
    } else {
      await Product.updateOne({ _id: item.productId }, { $inc: { stock: item.quantity } }).catch(() => {});
    }
  }
}


    // Create order
router.post('/', optionalAuth, async (req, res) => {
  const inventoryReservations = [];
  try {
    const { items, deliveryAddress, phone, paymentMethod, notes, customerName, email, location, couponCode } = req.body || {};
    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
      return res.status(400).json({ message: 'Cart must contain between 1 and 50 items' });
    }
    if (!customerName || !email || !phone || !deliveryAddress || !paymentMethod) {
      return res.status(400).json({ message: 'Customer and delivery details are required' });
    }
    if (!['momo', 'airtel', 'cash'].includes(paymentMethod)) {
      return res.status(400).json({ message: 'Unsupported payment method. Choose MTN MoMo, Airtel Money, or cash on delivery.' });
    }
    const Product = require('../models/Product');
    const MarketplaceSettings = require('../models/MarketplaceSettings');
    const marketplaceSettings = await MarketplaceSettings.findOne({ key: 'default' }).lean();
    const formattedItems = [];
    const inventoryRequests = [];
    let subtotal = 0;
    for (const item of items) {
      const productId = String(item.productId || '');
      const quantity = Number(item.quantity);
      if (!/^[a-f\\d]{24}$/i.test(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
        return res.status(400).json({ message: 'Invalid product or quantity' });
      }
      const product = await Product.findOne({ _id: productId, isPublished: true, status: 'published' });
      if (!product) return res.status(400).json({ message: 'A product in your cart is unavailable' });
      const size = String(item.size || 'N/A');
      const color = String(item.color || 'N/A');
      let variant = null;
      if (Array.isArray(product.variants) && product.variants.length) {
        variant = product.variants.find(v => String(v.size || 'N/A') === size && String(v.color || 'N/A') === color);
        if (!variant) return res.status(400).json({ message: product.name + ' is not available in the selected size/color' });
        if (Number(variant.stock) < quantity) return res.status(409).json({ message: 'Insufficient stock for ' + product.name + ' (' + size + ')' });
      } else if (Number(product.stock || 0) < quantity) {
        return res.status(409).json({ message: 'Insufficient stock for ' + product.name });
      }
      const price = Number(variant && variant.price > 0 ? variant.price : (product.salePrice > 0 && product.salePrice < product.price ? product.salePrice : product.price));
      if (!Number.isFinite(price) || price < 0) return res.status(400).json({ message: 'Invalid catalog price' });
      subtotal += price * quantity;
      inventoryRequests.push({ productId: product._id, quantity, size, color, hasVariants: Boolean(product.variants && product.variants.length) });
      formattedItems.push({
        productId: product._id,
        sellerId: product.sellerId || undefined,
        shopId: product.shopId || undefined,
        name: product.name,
        category: product.category,
        image: product.images && product.images[0],
        quantity,
        price,
        size,
        color
      });
    }
    const address = String(deliveryAddress);
    const freeAreas = Array.isArray(marketplaceSettings?.freeDeliveryAreas) ? marketplaceSettings.freeDeliveryAreas : ['Kigali'];
    const deliveryFeeBase = Math.max(0, Number(marketplaceSettings?.deliveryFeeRwf ?? 5000));
    const freeThreshold = Math.max(0, Number(marketplaceSettings?.freeDeliveryThresholdRwf ?? 50000));
    const qualifiesFreeDelivery = freeAreas.some(area => area && address.toLowerCase().includes(String(area).toLowerCase())) || (freeThreshold > 0 && subtotal >= freeThreshold);
    const deliveryFee = qualifiesFreeDelivery ? 0 : deliveryFeeBase;
    let discount = 0;
    let promotion = null;
    const normalizedCoupon = couponCode ? String(couponCode).trim().toUpperCase() : '';
    if (normalizedCoupon) {
      const Promotion = require('../models/Promotion');
      promotion = await Promotion.findOne({
        code: normalizedCoupon,
        isActive: true,
        startDate: { $lte: new Date() },
        endDate: { $gte: new Date() }
      });
      if (!promotion) return res.status(400).json({ message: 'Invalid or expired coupon code' });
      if (promotion.usageLimit !== null && promotion.usageCount >= promotion.usageLimit) {
        return res.status(409).json({ message: 'Coupon usage limit reached' });
      }
      if (subtotal < Number(promotion.minPurchaseAmount || 0)) {
        return res.status(400).json({ message: 'Minimum purchase amount for this coupon has not been reached' });
      }
      const applicable = formattedItems.filter(item => {
        if (promotion.applicableTo === 'all') return true;
        if (promotion.applicableTo === 'categories') return (promotion.categories || []).includes(item.category);
        if (promotion.applicableTo === 'products') return (promotion.products || []).some(id => String(id) === String(item.productId));
        return false;
      });
      if (!applicable.length) return res.status(400).json({ message: 'Coupon does not apply to products in this order' });
      const applicableSubtotal = applicable.reduce((sum, item) => sum + item.price * item.quantity, 0);
      if (promotion.type === 'percentage') {
        discount = Math.round(applicableSubtotal * Math.max(0, Math.min(100, Number(promotion.value) || 0)) / 100);
      } else if (promotion.type === 'fixed_amount') {
        discount = Math.min(applicableSubtotal, Math.max(0, Number(promotion.value) || 0));
      } else if (promotion.type === 'free_shipping') {
        discount = deliveryFee;
      } else {
        return res.status(400).json({ message: 'This coupon type is not supported in checkout yet' });
      }
    }
    const total = Math.max(0, subtotal + deliveryFee - discount);
    for (const request of inventoryRequests) {
      let result;
      if (request.hasVariants) {
        result = await Product.updateOne({
          _id: request.productId,
          variants: { $elemMatch: { size: request.size, color: request.color, stock: { $gte: request.quantity } } }
        }, { $inc: { 'variants.$.stock': -request.quantity } });
      } else {
        result = await Product.updateOne({ _id: request.productId, stock: { $gte: request.quantity } }, { $inc: { stock: -request.quantity } });
      }
      if (!result || result.modifiedCount !== 1) {
        await releaseInventory(inventoryReservations);
        inventoryReservations.length = 0;
        return res.status(409).json({ message: 'Stock changed while checking out. Refresh your cart and try again.' });
      }
      inventoryReservations.push(request);
    }
    const guestTrackingToken = req.user ? null : crypto.randomBytes(32).toString('hex');
    const sellerOrderMap = formattedItems.reduce((groups, item, index) => {
      if (item.shopId) {
        const key = String(item.shopId);
        if (!groups.has(key)) groups.set(key, { shopId: item.shopId, sellerId: item.sellerId, itemIndexes: [], status: 'pending', updatedAt: new Date() });
        groups.get(key).itemIndexes.push(index);
      }
      return groups;
    }, new Map());
    const commissionRate = Math.max(0, Math.min(50, Number(marketplaceSettings?.commissionPercent ?? 10)));
    const sellerOrders = Array.from(sellerOrderMap.values());
    for (const group of sellerOrders) {
      const groupGross = group.itemIndexes.reduce((sum, index) => sum + formattedItems[index].price * formattedItems[index].quantity, 0);
      const sellerDiscountTotal = promotion?.type === 'free_shipping' ? 0 : discount;
      const allocatedDiscount = subtotal > 0 ? Math.round(sellerDiscountTotal * groupGross / subtotal) : 0;
      const sellerSubtotal = Math.max(0, groupGross - allocatedDiscount);
      const commissionRwf = Math.round(sellerSubtotal * commissionRate / 100);
      group.units = group.itemIndexes.reduce((sum, index) => sum + formattedItems[index].quantity, 0);
      group.grossRwf = groupGross;
      group.discountRwf = allocatedDiscount;
      group.subtotalRwf = sellerSubtotal;
      group.commissionPercent = commissionRate;
      group.commissionRwf = commissionRwf;
      group.sellerNetRwf = Math.max(0, sellerSubtotal - commissionRwf);
      group.payoutStatus = 'pending';
    }
    const order = new Order({
      orderNumber: `MC-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      userId: req.user ? req.user.id : undefined,
      trackingTokenHash: guestTrackingToken ? crypto.createHash('sha256').update(guestTrackingToken).digest('hex') : undefined,
      customerName: String(customerName).trim(),
      email: String(email).trim().toLowerCase(),
      items: formattedItems,
      sellerOrders,
      subtotal,
      deliveryFee,
      discount,
      couponCode: normalizedCoupon || undefined,
      total,
      deliveryAddress: address,
      phone: String(phone).trim(),
      paymentMethod,
      paymentStatus: 'pending',
      location: location && Number.isFinite(Number(location.lat)) && Number.isFinite(Number(location.lng))
        ? { lat: Number(location.lat), lng: Number(location.lng) } : undefined,
      notes: notes ? String(notes).slice(0, 1000) : undefined,
      status: 'pending'
    });
    await order.save();
    if (promotion) {
      const Promotion = require('../models/Promotion');
      const usageFilter = { _id: promotion._id, isActive: true };
      if (promotion.usageLimit !== null) usageFilter.$expr = { $lt: ['$usageCount', '$usageLimit'] };
      const counted = await Promotion.findOneAndUpdate(usageFilter, { $inc: { usageCount: 1 } }, { new: true });
      if (!counted) {
        await Order.deleteOne({ _id: order._id });
        await releaseInventory(inventoryReservations);
        inventoryReservations.length = 0;
        return res.status(409).json({ message: 'Coupon usage limit was reached. Please remove the coupon and try again.' });
      }
    }
    // Only clear the authenticated user's cart after the order is safely saved.
    if (req.user) {
      await User.findByIdAndUpdate(req.user.id, { $set: { cart: [] } }).catch(err => {
        console.error('Could not clear customer cart after order creation:', err.message);
      });
    }
    const responseOrder = order.toObject();
    delete responseOrder.trackingTokenHash;
    if (guestTrackingToken) responseOrder.trackingToken = guestTrackingToken;
    return res.status(201).json(responseOrder);
  } catch (error) {
    await releaseInventory(inventoryReservations);
    console.error('Order creation failed:', error.message);
    return res.status(500).json({ message: 'Could not create order. Please try again.' });
  }
});

// Get orders (User's own orders or ALL for Admin)
router.get('/', auth, async (req, res) => {
  try {
    let query = { userId: req.user.id };
    
    // If admin, get all orders
    if (req.user.role === 'admin') {
      query = {};
    }
    
    const orders = await Order.find(query).sort({ createdAt: -1 });
    res.json(orders);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get orders assigned to worker (DELIVERY)
router.get('/assigned', auth, async (req, res) => {
  try {
    if (req.user.role !== 'delivery') {
      return res.status(401).json({ message: 'Not authorized - Delivery only' });
    }
    
    const orders = await Order.find({ 
      deliveryPerson: req.user.id,
      status: { $in: ['shipped', 'delivered'] } 
    }).sort({ updatedAt: -1 });
    
    res.json(orders);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get single order
router.post('/:orderId/cancel', optionalAuth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId).select('+trackingTokenHash');
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (order.userId) {
      if (!req.user || String(order.userId) !== String(req.user.id)) return res.status(403).json({ message: 'Not authorized to cancel this order' });
    } else {
      const token = String(req.body.trackingToken || req.query.trackingToken || req.headers['x-order-tracking-token'] || '');
      const hash = crypto.createHash('sha256').update(token).digest('hex');
      if (!token || !order.trackingTokenHash || hash !== order.trackingTokenHash) return res.status(403).json({ message: 'Private tracking token required' });
    }
    if (order.status !== 'pending') return res.status(409).json({ message: 'Only pending orders can be cancelled. Contact support for other order statuses.' });
    if (order.paymentStatus !== 'pending') return res.status(409).json({ message: 'A payment was reported or completed. Contact support to safely cancel and arrange any refund.' });
    const cancelled = await Order.findOneAndUpdate(
      { _id: order._id, status: 'pending', paymentStatus: 'pending' },
      { $set: { status: 'cancelled', updatedAt: new Date(), 'sellerOrders.$[].status': 'cancelled', 'sellerOrders.$[].updatedAt': new Date() } },
      { new: true }
    );
    if (!cancelled) return res.status(409).json({ message: 'Order was updated by another request. Refresh and try again.' });
    const Product = require('../models/Product');
    for (const item of cancelled.items) {
      if (!item.productId) continue;
      const variantResult = await Product.updateOne({ _id: item.productId, variants: { $elemMatch: { size: item.size || 'N/A', color: item.color || 'N/A' } } }, { $inc: { 'variants.$.stock': item.quantity } });
      if (!variantResult.modifiedCount) {
        await Product.updateOne({ _id: item.productId, $or: [{ variants: { $exists: false } }, { variants: { $size: 0 } }] }, { $inc: { stock: item.quantity } });
      }
    }
    const result = cancelled.toObject(); delete result.trackingTokenHash;
    res.json({ message: 'Order cancelled and inventory restored', order: result });
  } catch (error) { res.status(500).json({ message: error.message }); }
});

router.get('/:orderId', optionalAuth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId).select('+trackingTokenHash');
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (req.user && req.user.role === 'admin') return res.json(order);
    if (order.userId) {
      if (!req.user || order.userId.toString() !== req.user.id) {
        return res.status(401).json({ message: 'Not authorized' });
      }
    } else {
      const suppliedToken = String(req.query.trackingToken || req.headers['x-order-tracking-token'] || '');
      const suppliedHash = crypto.createHash('sha256').update(suppliedToken).digest('hex');
      if (!order.trackingTokenHash || !suppliedToken || suppliedHash !== order.trackingTokenHash) {
        return res.status(401).json({ message: 'A valid private tracking token is required for guest orders' });
      }
    }
    const safeOrder = order.toObject();
    delete safeOrder.trackingTokenHash;
    res.json(safeOrder);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Admin cancellation atomically closes only pending unpaid orders before restoring stock.
router.post('/:orderId/cancel', adminAuth, async (req, res) => {
  try {
    const order = await Order.findOneAndUpdate(
      { _id: req.params.orderId, status: 'pending', paymentStatus: 'pending' },
      { $set: { status: 'cancelled', updatedAt: new Date(), adminNote: String(req.body.note || '').slice(0, 1000), 'sellerOrders.$[].status': 'cancelled', 'sellerOrders.$[].updatedAt': new Date() } },
      { new: true }
    );
    if (!order) return res.status(409).json({ message: 'Only pending, unpaid orders can be cancelled. Reported/completed payments require manual refund handling.' });
    const Product = require('../models/Product');
    for (const item of order.items) {
      if (!item.productId) continue;
      const variantResult = await Product.updateOne({ _id: item.productId, variants: { $elemMatch: { size: item.size || 'N/A', color: item.color || 'N/A' } } }, { $inc: { 'variants.$.stock': item.quantity } });
      if (!variantResult.modifiedCount) {
        await Product.updateOne({ _id: item.productId, $or: [{ variants: { $exists: false } }, { variants: { $size: 0 } }] }, { $inc: { stock: item.quantity } });
      }
    }
    const safeOrder = order.toObject(); delete safeOrder.trackingTokenHash;
    return res.json({ message: 'Order cancelled and inventory restored.', order: safeOrder });
  } catch (error) {
    console.error('Admin order cancellation failed:', error.message);
    return res.status(500).json({ message: 'Could not cancel order safely.' });
  }
});

// Update order (ADMIN)
router.put('/:orderId', adminAuth, validateOrderUpdate, async (req, res) => {
  try {
    const { status, paymentStatus, deliveryAddress, phone, notes, deliveryPerson, assignedAt, adminNote } = req.body;
    
    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (paymentStatus === 'completed') return res.status(400).json({ message: 'Use the dedicated Mobile Money verification workflow to mark a payment completed.' });
    if (status === 'cancelled') return res.status(400).json({ message: 'Use the cancellation action so inventory is restored safely.' });
    if (status && ['shipped', 'delivered'].includes(status) && ['momo', 'airtel'].includes(order.paymentMethod) && order.paymentStatus !== 'completed') return res.status(409).json({ message: 'Verify Mobile Money payment before shipping or delivering this order.' });
    if (status) order.status = status;
    if (paymentStatus) order.paymentStatus = paymentStatus;
    if (deliveryAddress) order.deliveryAddress = deliveryAddress;
    if (phone) order.phone = phone;
    if (notes) order.notes = notes;
    if (deliveryPerson) order.deliveryPerson = deliveryPerson;
    if (assignedAt) order.assignedAt = assignedAt;
    if (adminNote) order.adminNote = adminNote;
    
    order.updatedAt = Date.now();
    await order.save();
    
    res.json(order);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Mark order as delivered (DELIVERY PERSON)
router.put('/:orderId/delivered', auth, async (req, res) => {
  try {
    const { deliveryNote } = req.body;
    if (req.user.role !== 'delivery' && req.user.role !== 'admin') {
      return res.status(401).json({ message: 'Not authorized' });
    }

    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // If it's a delivery person, check if it's assigned to them
    if (req.user.role === 'delivery' && order.deliveryPerson?.toString() !== req.user.id) {
      return res.status(401).json({ message: 'Order not assigned to you' });
    }

    order.status = 'delivered';
    if (order.paymentMethod === 'cash') {
      order.paymentStatus = 'completed';
      order.paymentVerifiedAt = new Date();
    }
    order.deliveredAt = Date.now();
    order.updatedAt = Date.now();
    if (deliveryNote) order.deliveryNote = deliveryNote;
    
    await order.save();

    // Send automated motivation message to delivery person
    if (order.status === 'delivered' && order.deliveryPerson) {
      try {
        const Message = require('../models/Message');
        const motivations = [
          "Amazing job! Order delivered successfully! 🚀",
          "You're on fire! Another delivery completed! ✨",
          "Excellent work! Keep making our customers happy! 💪",
          "Great speed! You're a vital part of the team! 🏁",
          "Thank you for your dedication and hard work! 🌟"
        ];
        const randomMotivation = motivations[Math.floor(Math.random() * motivations.length)];
        
        const autoMsg = new Message({
          senderId: req.user.id, // Admin or whoever marked it delivered
          receiverId: order.deliveryPerson,
          content: randomMotivation,
          type: 'motivation'
        });
        await autoMsg.save();
        console.log('✅ Auto-motivation sent to:', order.deliveryPerson);
      } catch (msgErr) {
        console.error('Failed to send auto-motivation:', msgErr);
      }
    }

    // Trigger notifications using email service
    try {
      const { sendOrderConfirmation } = require('../config/email');
      if (order.email) {
        await sendOrderConfirmation(order.email, order._id, {
          total: order.total,
          deliveryFee: order.deliveryFee
        });
      }
    } catch (emailErr) {
      console.error('Email notification failed:', emailErr);
    }

    res.json(order);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get admin statistics (ADMIN)
router.get('/stats/summary', adminAuth, async (req, res) => {
  try {
    // Get total revenue (only from completed/delivered orders)
    const revenueStats = await Order.aggregate([
      { $match: { status: 'delivered' } },
      { $group: { _id: null, total: { $sum: '$total' } } }
    ]);

    const totalRevenue = revenueStats.length > 0 ? revenueStats[0].total : 0;

    // Get order counts by status
    const statusStats = await Order.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);

    // Get sales by category
    const salesByCategory = await Order.aggregate([
      { $match: { status: 'delivered' } },
      { $unwind: '$items' },
      {
        $lookup: {
          from: 'products',
          localField: 'items.productId',
          foreignField: '_id',
          as: 'product'
        }
      },
      { $unwind: '$product' },
      {
        $group: {
          _id: '$product.category',
          revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } },
          count: { $sum: '$items.quantity' }
        }
      }
    ]);

    // Get daily revenue for last 7 days
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const dailyRevenue = await Order.aggregate([
      {
        $match: {
          status: 'delivered',
          createdAt: { $gte: sevenDaysAgo }
        }
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          revenue: { $sum: '$total' }
        }
      },
      { $sort: { _id: 1 } }
    ]);

    res.json({
      totalRevenue,
      statusStats,
      salesByCategory,
      dailyRevenue
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Update delivery note (DELIVERY PERSON)
router.put('/:orderId/note', auth, async (req, res) => {
  try {
    const { deliveryNote } = req.body;
    
    if (req.user.role !== 'delivery' && req.user.role !== 'admin') {
      return res.status(401).json({ message: 'Not authorized' });
    }

    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // If it's a delivery person, check if it's assigned to them
    if (req.user.role === 'delivery' && order.deliveryPerson?.toString() !== req.user.id) {
      return res.status(401).json({ message: 'Order not assigned to you' });
    }

    order.deliveryNote = deliveryNote;
    order.updatedAt = Date.now();
    await order.save();

    res.json({ message: 'Delivery note updated successfully', order });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Start delivery (DELIVERY PERSON)
router.put('/:orderId/start', auth, async (req, res) => {
  try {
    if (req.user.role !== 'delivery' && req.user.role !== 'admin') {
      return res.status(401).json({ message: 'Not authorized' });
    }

    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (req.user.role === 'delivery' && order.deliveryPerson?.toString() !== req.user.id) {
      return res.status(401).json({ message: 'Order not assigned to you' });
    }

    order.status = 'shipped';
    order.updatedAt = Date.now();
    await order.save();

    res.json({ message: 'Delivery started', order });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
