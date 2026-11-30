import React from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { orderService } from '../api';

export default function OrderConfirmation() {
  const { orderId } = useParams();
  const [searchParams] = useSearchParams();
  const trackingToken = searchParams.get('trackingToken') || '';
  const [order, setOrder] = React.useState(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const fetchOrder = async () => {
      try {
        const res = await orderService.getById(orderId, trackingToken ? { trackingToken } : {});
        setOrder(res.data);
      } catch (err) {
        console.error('Error fetching order:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchOrder();
  }, [orderId, trackingToken]);

  if (loading) {
    return (
      <div className="container py-32 text-center">
        <div className="animate-spin text-4xl mb-4">👟</div>
        <p className="text-gray-500 font-bold uppercase tracking-widest">Loading your order details...</p>
      </div>
    );
  }

  return (
    <div className="container py-16">
      <Helmet>
        <title>Order Confirmation | MBABAZI CLOSET</title>
        <meta name="description" content="Order confirmation details for your purchase at MBABAZI CLOSET." />
      </Helmet>
      <div className="max-w-2xl mx-auto text-center">
        <div className="text-6xl mb-6">✅</div>
        <h1 className="text-4xl font-bold mb-4">Order Received</h1>
        <p className="text-xl text-gray-600 mb-2">Thank you — your order has been placed</p>
        <p className="text-lg text-gray-500 mb-4">Order ID: <span className="font-mono font-bold">{orderId}</span></p>
        {trackingToken && <div className="mb-8 rounded-xl border border-amber-200 bg-amber-50 p-4 text-left"><p className="text-xs font-black uppercase mb-1">Private guest tracking token — save this</p><p className="break-all font-mono text-sm">{trackingToken}</p><p className="mt-2 text-xs text-gray-600">This token protects your order details. Keep it private.</p></div>}
        
        {order?.transactionId && (
          <div className="bg-green-50 border border-green-200 rounded-xl p-4 mb-8 inline-block mx-auto">
            <p className="text-green-800 text-sm font-bold uppercase tracking-widest mb-1">Transaction ID</p>
            <p className="text-green-600 font-mono text-xl">{order.transactionId}</p>
          </div>
        )}

        <div className="card p-8 mb-8 text-left">
          <h3 className="font-black text-xl mb-4 border-b pb-2">Order Details</h3>
          <div className="space-y-2 mb-6">
            <div className="flex justify-between">
              <span className="text-gray-500">Customer</span>
              <span className="font-bold">{order?.customerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Order Total</span>
              <span className="font-bold text-black">{order?.total?.toLocaleString()} RWF</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Method</span>
              <span className="font-bold uppercase">{order?.paymentMethod}</span>
            </div>
          </div>
          
          <p className="text-gray-700 mb-4">
            Your order has been received. Mobile Money payments remain pending until the shop verifies the transaction reference.
          </p>
          <p className="text-gray-700">
            Order status: <b>{order?.status || 'pending'}</b> · Payment: <b>{order?.paymentStatus || 'pending'}</b>. Our team will process it after payment verification or delivery confirmation.
          </p>
        </div>

        <div className="space-y-3">
          <Link to="/products" className="block btn-primary">
            Continue Shopping
          </Link>
          <Link to="/" className="block btn-outline">
            Back to Home
          </Link>
        </div>

        <div className="mt-8 pt-8 border-t">
          <h3 className="font-bold text-lg mb-4">📞 Need Help?</h3>
          <p className="text-gray-600 mb-4">Contact our 24/7 support team</p>
          <div className="space-y-2">
            <p>📧 support@mbabazicloset.rw</p>
            <p>📞 +250 (0) 798 000 000</p>
          </div>
        </div>
      </div>
    </div>
  );
}
