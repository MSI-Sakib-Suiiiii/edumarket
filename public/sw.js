// EduMarket service worker: offline support and push notifications.
//
// Caching rules
//   pages (HTML)        network first, then the saved copy, then /offline.html
//   API GET requests    network first, then the saved copy (cleared on log in and log out)
//   css, js, images     served from the cache at once and refreshed in the background
//   everything else     network only (uploads, socket.io, POST/PUT/DELETE)
const VERSION = 'v1';
const SHELL = `shell-${VERSION}`;
const PAGES = `pages-${VERSION}`;
const API = `api-${VERSION}`;
const ASSETS = `assets-${VERSION}`;

const PRECACHE = [
  '/', '/offline.html', '/catalog.html', '/tutors.html', '/login.html',
  '/css/app.css', '/css/fonts.css', '/js/core.js', '/js/calendar.js',
  '/js/pages/home.js', '/js/pages/catalog.js', '/js/pages/tutors.js', '/js/pages/login.js',
  '/img/favicon.svg', '/img/icons/icon-192.png', '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  const keep = [SHELL, PAGES, API, ASSETS];
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => !keep.includes(n)).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

// The page asks for this on log in and log out, so one user's data is never shown to the next.
self.addEventListener('message', (event) => {
  if (event.data === 'clear-user-data') event.waitUntil(Promise.all([caches.delete(API), caches.delete(PAGES)]));
});

async function networkFirst(request, cacheName, fallback) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch {
    return (await cache.match(request)) || (await caches.match(request, { ignoreSearch: true })) || (fallback && caches.match(fallback))
      || new Response(JSON.stringify({ error: 'You are offline.' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(ASSETS);
  const cached = await caches.match(request);
  const fresh = fetch(request).then((res) => { if (res.ok) cache.put(request, res.clone()); return res; }).catch(() => null);
  return cached || (await fresh) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/socket.io/')) return;
  // Private files (PDF downloads, ID cards, admin file views) are never cached.
  if (/\/(download|file|id-card|invoice|preview)$/.test(url.pathname)) return;

  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, PAGES, '/offline.html'));
  } else if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(req, API));
  } else if (/\.(css|js|svg|png|jpg|jpeg|webp|woff2?|webmanifest)$/.test(url.pathname) || url.pathname.startsWith('/media/') || url.pathname.startsWith('/vendor/')) {
    event.respondWith(staleWhileRevalidate(req));
  }
});

// ------------------------------------------------------------ push
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data?.json() || {}; } catch { data = { body: event.data?.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'EduMarket', {
    body: data.body || '',
    icon: '/img/icons/icon-192.png',
    badge: '/img/icons/icon-192.png',
    tag: data.tag,              // a newer message in the same chat replaces the older one
    renotify: !!data.tag,
    data: { url: data.url || '/' },
  }));
});

// Clicking a notification focuses an open EduMarket tab (or opens one) at the right page.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find((t) => new URL(t.url).origin === self.location.origin);
    if (tab) { await tab.focus(); return tab.navigate(target); }
    return self.clients.openWindow(target);
  })());
});
