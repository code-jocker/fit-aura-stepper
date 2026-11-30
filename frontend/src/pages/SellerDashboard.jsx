import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { sellerService } from '../api';

const inputClass = "w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-amber-500";
const initialApplication = { name: '', slug: '', description: '', contactEmail: '', phone: '', address: '' };
const initialProduct = { name: '', brand: '', category: 'Fashion', price: '', salePrice: '', stock: '1', description: '', images: '' };

export default function SellerDashboard() {
  const [loading, setLoading] = useState(true);
  const [shopData, setShopData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [application, setApplication] = useState(initialApplication);
  const [product, setProduct] = useState(initialProduct);
  const [editingProductId, setEditingProductId] = useState(null);
  const [imageFiles, setImageFiles] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [plans, setPlans] = useState([]);
  const [paymentConfig, setPaymentConfig] = useState({ provider: 'Both', merchantNumber: '', instructions: '' });
  const [tab, setTab] = useState('overview');
  const [payment, setPayment] = useState({ plan: 'starter', reference: '' });

  const load = async () => {
    setLoading(true); setError('');
    try {
      const [me, planRes] = await Promise.allSettled([sellerService.me(), sellerService.plans()]);
      if (me.status === 'fulfilled') {
        setShopData(me.value.data);
        if (me.value.data.shop?.status === 'approved') {
          const [dash, prod, ord] = await Promise.all([sellerService.dashboard(), sellerService.products(), sellerService.orders()]);
          setShopData(prev => ({ ...prev, dashboard: dash.data }));
          setProducts(prod.data); setOrders(ord.data);
        }
      } else if (me.reason?.response?.status !== 404) {
        throw me.reason;
      }
      if (planRes.status === 'fulfilled') { setPlans(planRes.value.data.plans || []); setPaymentConfig(planRes.value.data.payment || { provider: 'Both', merchantNumber: '', instructions: '' }); }
    } catch (e) { setError(e.response?.data?.message || e.message || 'Unable to load seller dashboard'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const submitApplication = async (e) => {
    e.preventDefault(); setError(''); setNotice('');
    try { await sellerService.apply(application); setNotice('Seller application submitted. Marketplace staff will review it.'); await load(); }
    catch (e) { setError(e.response?.data?.message || 'Could not submit application'); }
  };
  const createProduct = async (e) => {
    e.preventDefault(); setError(''); setNotice('');
    try {
      const payload = { ...product, price: Number(product.price), salePrice: product.salePrice ? Number(product.salePrice) : undefined, stock: Number(product.stock), images: product.images.split(',').map(s => s.trim()).filter(Boolean) };
      const result = editingProductId ? await sellerService.updateProduct(editingProductId, payload) : await sellerService.createProduct(payload);
      setProducts(prev => editingProductId ? prev.map(item => item._id === editingProductId ? result.data : item) : [result.data, ...prev]); setProduct(initialProduct); setEditingProductId(null); setNotice('Product saved as draft. Submit it for marketplace review before it appears publicly.');
    } catch (e) { setError(e.response?.data?.message || 'Could not create product'); }
  };
  const uploadImages = async () => {
    if (!imageFiles.length) return;
    try { const response = await sellerService.uploadImages(imageFiles); setProduct(p => ({ ...p, images: [p.images, ...(response.data.urls || [])].filter(Boolean).join(', ') })); setImageFiles([]); setNotice('Images uploaded. Save the product draft to use them.'); }
    catch (e) { setError(e.response?.data?.message || 'Image upload failed'); }
  };
  const editProduct = (item) => {
    setEditingProductId(item._id);
    setProduct({ name:item.name||'', brand:item.brand||'', category:item.category||'Fashion', price:String(item.price||''), salePrice:item.salePrice?String(item.salePrice):'', stock:String(item.stock||0), description:item.description||'', images:(item.images||[]).join(', ') });
  };
  const deleteProduct = async (id) => {
    if (!window.confirm('Delete this product from your shop?')) return;
    try { await sellerService.deleteProduct(id); setProducts(prev=>prev.filter(item=>item._id!==id)); setNotice('Product deleted.'); }
    catch(e) { setError(e.response?.data?.message||'Could not delete product'); }
  };
  const submitReview = async (id) => {
    try { await sellerService.submitProduct(id); setNotice('Product submitted for marketplace review.'); await load(); }
    catch (e) { setError(e.response?.data?.message || 'Could not submit product'); }
  };
  const reportPayment = async (e) => {
    e.preventDefault();
    try { await sellerService.reportSubscriptionPayment(payment); setNotice('Subscription transaction reference sent for verification.'); setPayment(p => ({ ...p, reference: '' })); await load(); }
    catch (e) { setError(e.response?.data?.message || 'Could not submit payment reference'); }
  };
  const updateOrder = async (id, status, trackingNumber) => {
    try { await sellerService.updateOrder(id, status, trackingNumber); setNotice('Shop fulfillment updated.'); await load(); }
    catch (e) { setError(e.response?.data?.message || 'Could not update order'); }
  };

  if (loading) return <div className="container py-24 text-center">Loading seller workspace…</div>;
  const shop = shopData?.shop;
  const subscription = shopData?.subscription;
  const approved = shop?.status === 'approved';
  const trialDays = subscription?.trialEnd ? Math.max(0, Math.ceil((new Date(subscription.trialEnd) - Date.now()) / 86400000)) : 0;

  return <div className="min-h-screen bg-gray-50 py-8 md:py-12">
    <div className="container max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div><p className="text-xs font-black uppercase tracking-widest text-amber-600">Marketplace seller center</p><h1 className="text-3xl md:text-4xl font-black mt-2">Seller workspace</h1><p className="text-gray-500 mt-2">Manage your shop, products, fulfillment and subscription.</p></div>
        <Link to="/products" className="rounded-full bg-black text-white px-5 py-3 text-sm font-bold">View marketplace</Link>
      </div>
      {error && <div className="mb-4 rounded-xl bg-red-50 border border-red-200 p-4 text-red-700">{error}</div>}
      {notice && <div className="mb-4 rounded-xl bg-green-50 border border-green-200 p-4 text-green-700">{notice}</div>}
      {!shop ? <section className="bg-white rounded-3xl shadow-sm p-6 md:p-10">
        <h2 className="text-2xl font-black mb-2">Open your seller shop</h2><p className="text-gray-500 mb-6">Submit your details for approval. Once approved, your shop starts a 30-day free trial.</p>
        <form onSubmit={submitApplication} className="grid md:grid-cols-2 gap-4">
          {['name','slug','contactEmail','phone','address'].map(key => <label key={key} className="text-xs font-bold text-gray-500 capitalize">{key.replace(/([A-Z])/g,' $1')}<input className={inputClass+' mt-2'} required value={application[key]} onChange={e=>setApplication({...application,[key]:e.target.value})} placeholder={key==='slug'?'your-shop-name':''}/></label>)}
          <label className="md:col-span-2 text-xs font-bold text-gray-500">Shop description<textarea className={inputClass+' mt-2'} rows="4" value={application.description} onChange={e=>setApplication({...application,description:e.target.value})}/></label>
          <button className="md:col-span-2 rounded-xl bg-amber-500 px-6 py-4 font-black uppercase tracking-wide">Submit seller application</button>
        </form>
      </section> : <div className="space-y-6">
        <section className="bg-white rounded-3xl p-6 md:p-8 shadow-sm">
          <div className="flex flex-wrap justify-between gap-4"><div><h2 className="text-2xl font-black">{shop.name}</h2><p className="text-gray-500">/{shop.slug}</p><Link to={`/shop/${shop.slug}`} className="inline-block text-amber-700 font-bold text-sm mt-2">View public shop ↗</Link></div><span className={'rounded-full px-4 py-2 text-xs font-black uppercase '+(shop.status==='approved'?'bg-green-100 text-green-700':'bg-amber-100 text-amber-700')}>{shop.status}</span></div>
          {shop.status==='pending' && <p className="mt-5 text-amber-700 bg-amber-50 rounded-xl p-4">Your application is awaiting marketplace approval. Your 30-day free trial begins after approval.</p>}
          {shop.status==='rejected' && <p className="mt-5 text-red-700 bg-red-50 rounded-xl p-4">Application rejected: {shop.reviewNote || 'Please contact marketplace support.'}</p>}
          {approved && <div className="mt-6 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">{[['Products',shopData.dashboard?.products||0],['Published',shopData.dashboard?.liveProducts||0],['Orders',shopData.dashboard?.orders||0],['Gross sales',Number(shopData.dashboard?.grossRwf||0).toLocaleString()+' RWF'],['Marketplace fee',Number(shopData.dashboard?.commissionRwf||0).toLocaleString()+' RWF'],['Seller net',Number(shopData.dashboard?.sellerNetRwf||0).toLocaleString()+' RWF'],['Pending payout',Number(shopData.dashboard?.pendingPayoutRwf||0).toLocaleString()+' RWF']].map(([label,value])=><div key={label} className="rounded-2xl bg-gray-50 p-4"><p className="text-xs uppercase font-bold text-gray-500">{label}</p><p className="text-xl font-black mt-2">{value}</p></div>)}</div>}
        </section>
        {approved && <><section className="bg-white rounded-3xl p-5 shadow-sm">
          <div className="flex flex-wrap gap-2">{['overview','products','orders','subscription'].map(t=><button key={t} onClick={()=>setTab(t)} className={'rounded-full px-5 py-3 text-xs font-black uppercase '+(tab===t?'bg-black text-white':'bg-gray-100 text-gray-600')}>{t}</button>)}</div>
        </section>
        {tab==='overview' && <section className="grid md:grid-cols-2 gap-5"><div className="bg-white rounded-3xl p-6"><h3 className="text-xl font-black">Trial & plan</h3><p className="text-gray-500 mt-2">{subscription?.status==='trialing'?trialDays+' days left in your free trial':subscription?.status||'No active subscription'}</p><button onClick={()=>setTab('subscription')} className="mt-5 rounded-xl bg-amber-500 px-5 py-3 font-bold">Manage subscription</button></div><div className="bg-white rounded-3xl p-6"><h3 className="text-xl font-black">Product review</h3><p className="text-gray-500 mt-2">New products stay hidden until marketplace review and approval.</p><button onClick={()=>setTab('products')} className="mt-5 rounded-xl bg-black text-white px-5 py-3 font-bold">Manage products</button></div></section>}
        {tab==='products' && <section className="grid lg:grid-cols-2 gap-6"><form onSubmit={createProduct} className="bg-white rounded-3xl p-6 space-y-3"><h3 className="text-xl font-black mb-2">{editingProductId?'Edit product':'Add product'}</h3>{['name','brand','category','price','salePrice','stock','images'].map(key=><label key={key} className="block text-xs font-bold text-gray-500 capitalize">{key==='images'?'Image URLs (comma separated)':key}<input className={inputClass+' mt-1'} required={['name','brand','category','price','images'].includes(key)} value={product[key]} onChange={e=>setProduct({...product,[key]:e.target.value})} placeholder={key==='images'?'https://... , https://...':''}/></label>)}<label className="block text-xs font-bold text-gray-500">Upload product images<input type="file" accept="image/*" multiple className={inputClass+' mt-1'} onChange={e=>setImageFiles(Array.from(e.target.files||[]))}/></label><button type="button" disabled={!imageFiles.length} onClick={uploadImages} className="w-full rounded-xl bg-gray-100 py-3 font-bold disabled:opacity-40">Upload selected images</button><label className="block text-xs font-bold text-gray-500">Description<textarea required className={inputClass+' mt-1'} rows="4" value={product.description} onChange={e=>setProduct({...product,description:e.target.value})}/></label><div className="flex gap-2"><button className="flex-1 rounded-xl bg-amber-500 py-4 font-black">{editingProductId?'Save changes':'Save draft product'}</button>{editingProductId&&<button type="button" onClick={()=>{setEditingProductId(null);setProduct(initialProduct);}} className="rounded-xl bg-gray-100 px-4 font-bold">Cancel</button>}</div></form><div className="bg-white rounded-3xl p-6"><h3 className="text-xl font-black mb-4">Your products ({products.length})</h3><div className="space-y-3">{products.map(p=><div key={p._id} className="border rounded-xl p-4"><div className="flex justify-between gap-3"><div><p className="font-bold">{p.name}</p><p className="text-xs text-gray-500">{p.price?.toLocaleString()} RWF · {p.stock} stock</p><p className="text-xs mt-1">Review: {p.marketplaceReviewStatus||'draft'}</p><div className="flex gap-3 mt-2"><button onClick={()=>editProduct(p)} className="text-xs font-black text-gray-700">Edit</button><button onClick={()=>deleteProduct(p._id)} className="text-xs font-black text-red-600">Delete</button></div></div>{p.marketplaceReviewStatus!=='pending'&&p.marketplaceReviewStatus!=='approved'&&<button onClick={()=>submitReview(p._id)} className="text-xs font-black text-amber-700">Submit review</button>}</div></div>)}</div></div></section>}
        {tab==='orders' && <section className="bg-white rounded-3xl p-6"><h3 className="text-xl font-black mb-4">Shop orders</h3><div className="space-y-4">{orders.map(o=><div key={o._id} className="border rounded-2xl p-4"><div className="flex flex-wrap justify-between gap-3"><div><p className="font-black">Order {o.orderNumber||o._id.slice(-8)}</p><p className="text-sm text-gray-500">{o.customerName} · {o.phone}</p><p className="text-xs text-gray-500 mt-1">{o.items.map(i=>i.name+' × '+i.quantity).join(', ')}</p></div><div className="flex gap-2 items-start">{o.sellerOrders?.[0]?.status||'pending'}{['confirmed','shipped','delivered'].includes(o.sellerOrders?.[0]?.status||'pending')?null:<button onClick={()=>updateOrder(o._id,'confirmed')} className="rounded-lg bg-black text-white px-3 py-2 text-xs font-bold">Confirm</button>}{o.sellerOrders?.[0]?.status==='confirmed'&&<button onClick={()=>updateOrder(o._id,'shipped',window.prompt('Optional carrier tracking number:')||'')} className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold">Ship</button>}{['pending','confirmed'].includes(o.sellerOrders?.[0]?.status||'pending')&&o.paymentStatus==='pending'&&<button onClick={()=>updateOrder(o._id,'cancelled')} className="rounded-lg bg-red-50 text-red-700 px-3 py-2 text-xs font-bold">Cancel</button>}{o.sellerOrders?.[0]?.status==='shipped'&&<button onClick={()=>updateOrder(o._id,'delivered')} className="rounded-lg bg-green-600 text-white px-3 py-2 text-xs font-bold">Delivered</button>}</div></div><p className="text-xs text-gray-500 mt-2">Fulfillment: {o.sellerOrders?.[0]?.status||'pending'} {o.sellerOrders?.[0]?.trackingNumber&&'· Tracking: '+o.sellerOrders[0].trackingNumber}</p><p className="text-xs text-gray-500 mt-3">{o.deliveryAddress}</p></div>)}</div></section>}
        {tab==='subscription' && <section className="bg-white rounded-3xl p-6 md:p-8"><h3 className="text-2xl font-black">Seller subscription</h3><p className="text-gray-500 mt-2">30-day free trial; after trial choose a plan and pay by Mobile Money. Payment is manually verified.</p><div className="grid md:grid-cols-2 gap-4 mt-6">{plans.map(p=><div key={p.id} className="border rounded-2xl p-5"><h4 className="font-black text-xl">{p.name}</h4><p className="text-2xl font-black mt-2">{p.monthlyRwf.toLocaleString()} <span className="text-sm">RWF/month</span></p><p className="text-sm text-gray-500 mt-2">{p.description}</p><p className="text-xs mt-3">Up to {p.productLimit} products</p><button onClick={()=>setPayment({...payment,plan:p.id})} className={'mt-4 rounded-xl px-4 py-3 font-bold '+(payment.plan===p.id?'bg-amber-500':'bg-gray-100')}>{payment.plan===p.id?'Selected':'Choose plan'}</button></div>)}</div><form onSubmit={reportPayment} className="mt-6 max-w-xl space-y-3"><label className="block text-xs font-bold text-gray-500">Mobile Money transaction reference<input required minLength="5" className={inputClass+' mt-2'} value={payment.reference} onChange={e=>setPayment({...payment,reference:e.target.value})} placeholder="Enter transfer reference"/></label><div className="rounded-xl bg-amber-50 p-4 text-sm"><p className="font-black">Pay to: {paymentConfig.provider} {paymentConfig.merchantNumber || '(account not configured yet)'}</p><p className="mt-1 text-gray-600">{paymentConfig.instructions}</p><p className="text-xs text-gray-500 mt-2">Do not submit until you have made the transfer.</p></div><button className="rounded-xl bg-black text-white px-6 py-4 font-black">Submit payment for verification</button></form></section>}
        </>}
      </div>}
    </div>
  </div>;
}
