import axios from 'axios';

// Get the base API URL - check multiple sources for flexibility
const getApiUrl = () => {
  // In production, use relative /api path (served by reverse proxy)
  if (process.env.NODE_ENV === 'production') {
    return '/api';
  }
  // In development, check for custom API URL first, then fallback to localhost
  if (process.env.REACT_APP_API_URL) {
    return process.env.REACT_APP_API_URL;
  }
  // Also check for any other env variables that might be set
  if (process.env.API_URL) {
    return process.env.API_URL;
  }
  // Default to localhost
  return 'http://localhost:5000/api';
};

const API_URL = getApiUrl();

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json'
  },
  timeout: 15000, // Increased timeout for slower connections
  withCredentials: false // Allow credentials
});

// Add token to requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Handle errors with detailed logging
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response) {
      // Server responded with error status
      console.error('API Error:', error.response.status, error.response.data);
    } else if (error.request) {
      // Request made but no response received
      console.error('Network Error: No response from server. API URL:', API_URL);
      console.error('This might be a CORS issue or server is not running');
      
      // Try to provide helpful message based on error code
      if (error.code === 'ECONNABORTED') {
        console.error('Request timed out - the server took too long to respond');
      } else if (error.code === 'ERR_NETWORK') {
        console.error('Network error - check if the server is running');
      }
    } else {
      console.error('API Error:', error.message);
    }
    return Promise.reject(error);
  }
);

export const authService = {
  register: (email, password, name) => 
    api.post('/auth/register', { email, password, name }),
  login: (email, password) => 
    api.post('/auth/login', { email, password }),
};

export const productService = {
  getAll: (params) => 
    api.get('/products', { params }),
  getById: (id) => 
    api.get(`/products/${id}`),
  getCategories: () => 
    api.get('/products/categories'),
};

export const userService = {
  getProfile: () => 
    api.get('/user/profile'),
  getCart: () => 
    api.get('/user/cart'),
  addToCart: (item) => 
    api.post('/user/cart', item),
  removeFromCart: (itemId) => 
    api.delete(`/user/cart/${itemId}`),
};

export const returnService = {
  create: (data) => api.post('/returns', data),
  mine: () => api.get('/returns/my'),
  adminAll: () => api.get('/returns/admin'),
  decide: (id, decision, note) => api.put(`/returns/${id}/decision`, { decision, note }),
  markRefunded: (id, reference) => api.put(`/returns/${id}/mark-refunded`, { reference })
};

export const orderService = {
  create: (orderData) => api.post('/orders', orderData),
  getAll: () => api.get('/orders'),
  getById: (id, params) => api.get(`/orders/${id}`, { params }),
  cancel: (id, trackingToken) => api.post(`/orders/${id}/cancel`, { trackingToken }),
};

export const paymentService = {
  getManualConfig: () => api.get('/payments/manual/config'),
  reportManual: (data) => api.post('/payments/manual/report', data),
  verifyManual: (orderId) => api.post(`/payments/manual/${orderId}/verify`),
};

export const subscriptionService = {
  subscribe: (email) => 
    api.post('/subscribe', { email }),
};

export const testimonialService = {
  getAll: () => 
    api.get('/testimonials'),
};

export const promotionService = {
  getAll: (params) => api.get('/promotions', { params }),
  validate: (code, items) => 
    api.post('/promotions/validate', { code, items }),
};

export default api;


export const sellerService = {
  plans: () => api.get('/sellers/plans'),
  publicShop: (slug) => api.get(`/sellers/public/${slug}`),
  adminSettings: () => api.get('/sellers/admin/settings'),
  updateAdminSettings: (data) => api.put('/sellers/admin/settings', data),
  apply: (data) => api.post('/sellers/apply', data),
  me: () => api.get('/sellers/me'),
  updateShop: (data) => api.put('/sellers/me', data),
  dashboard: () => api.get('/sellers/dashboard'),
  products: () => api.get('/sellers/products'),
  uploadImages: (files) => { const data = new FormData(); files.forEach(file => data.append('images', file)); return api.post('/sellers/upload', data, { headers: { 'Content-Type': 'multipart/form-data' } }); },
  createProduct: (data) => api.post('/sellers/products', data),
  updateProduct: (id, data) => api.put(`/sellers/products/${id}`, data),
  deleteProduct: (id) => api.delete(`/sellers/products/${id}`),
  submitProduct: (id) => api.post(`/sellers/products/${id}/submit-review`),
  orders: () => api.get('/sellers/orders'),
  updateOrder: (id, status, trackingNumber) => api.put(`/sellers/orders/${id}/status`, { status, trackingNumber }),
  reportSubscriptionPayment: (data) => api.post('/sellers/subscription/report-payment', data),
  adminApplications: () => api.get('/sellers/admin/applications'),
  approveShop: (id, note) => api.put(`/sellers/admin/${id}/approve`, { note }),
  rejectShop: (id, note) => api.put(`/sellers/admin/${id}/reject`, { note }),
  pendingSubscriptionPayments: () => api.get('/sellers/admin/subscriptions/pending'),
  pendingPayouts: () => api.get('/sellers/admin/payouts/pending'),
  recordPayout: (orderId, shopId, reference) => api.put(`/sellers/admin/orders/${orderId}/shops/${shopId}/payout`, { reference }),
  verifySubscription: (id) => api.put(`/sellers/admin/subscriptions/${id}/verify`),
  pendingProducts: () => api.get('/sellers/admin/products/review'),
  approveProduct: (id) => api.put(`/sellers/admin/products/${id}/approve`),
  rejectProduct: (id) => api.put(`/sellers/admin/products/${id}/reject`)
};
