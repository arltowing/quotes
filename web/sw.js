/* TCS Quote - service worker: lets the app open without signal. API calls are never cached here. */
var V = 'tcsq-shell-v3';
var SHELL = ['./', 'index.html', 'q.html', 'styles.css', 'brand.css', 'config.js', 'calc.js', 'util.js', 'doc.js', 'logo.js', 'brand.js', 'mapview.js', 'app.js', 'qpub.js', 'manifest.webmanifest', 'vendor/pdf-lib.min.js', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(V).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(fetch(r).then(function (res) {
    if (res && res.ok) { var copy = res.clone(); caches.open(V).then(function (c) { c.put(r, copy); }); }
    return res;
  }).catch(function () { return caches.match(r, { ignoreSearch: true }).then(function (m) { return m || caches.match('index.html'); }); }));
});
