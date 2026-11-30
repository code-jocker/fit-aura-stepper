// Mbabazi Closet service worker: avoid stale HTML/chunk mismatches and never cache private API responses.
const CACHE_VERSION = 'mbabazi-closet-v2';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const DYNAMIC_CACHE = `${CACHE_VERSION}-dynamic`;
const STATIC_ASSETS = ['/', '/index.html', '/manifest.json', '/MBABAZI.JPG', '/favicon.ico'];
self.addEventListener('install', (event) => { event.waitUntil(caches.open(STATIC_CACHE).then(cache => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (event) => { event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => !key.startsWith(CACHE_VERSION)).map(key => caches.delete(key)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (event) => {
  const request = event.request; if (request.method !== 'GET') return;
  const url = new URL(request.url); if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) return;
  if (/^\\/static\\/(js|css|media)\\//.test(url.pathname)) { event.respondWith(cacheHashedAsset(request)); return; }
  event.respondWith(networkFirst(request));
});
async function cacheHashedAsset(request) { const cached = await caches.match(request); if (cached) return cached; try { const response = await fetch(request); if (response.ok && response.type === 'basic') await (await caches.open(DYNAMIC_CACHE)).put(request, response.clone()); return response; } catch (_) { return new Response('Asset unavailable offline', { status: 503 }); } }
async function networkFirst(request) { try { const response = await fetch(request, { cache: 'no-store' }); if (response.ok && response.type === 'basic') await (await caches.open(STATIC_CACHE)).put(request, response.clone()); return response; } catch (_) { const cached = await caches.match(request); return cached || new Response('Offline', { status: 503 }); } }
self.addEventListener('push', (event) => { const options = { body: event.data ? event.data.text() : 'New notification from Mbabazi Closet', icon: '/MBABAZI.JPG', badge: '/MBABAZI.JPG', data: { url: '/' } }; event.waitUntil(self.registration.showNotification('Mbabazi Closet', options)); });
self.addEventListener('notificationclick', (event) => { event.notification.close(); event.waitUntil(clients.openWindow(event.notification.data?.url || '/')); });
