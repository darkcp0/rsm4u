/* RSM4U service worker: the shell and the books you opened work offline.

   Strategy per request:
     navigations      network first, cache fallback  (fresh HTML when online)
     data/*.json      network first, cache fallback  (fresh catalogue, offline copy)
     covers / images  cache first, then network      (archive.org covers, page scans)
     other same-origin cache first, refreshed behind the scenes
   Only GET requests from this origin plus archive.org images are touched. */
var V = 'rsm4u-v3';
var SHELL = [
  'index.html', 'styles.css', 'nf.css', 'app.js', 'nf.js', 'catalog.js', 'i18n.js',
  'library.js', 'rights.js', 'reader.html', 'manifest.webmanifest'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) {
    return Promise.all(SHELL.map(function (f) { return c.add(f).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function isImage(url) {
  return /archive\.org\/(services\/img|download|iiif)/.test(url.href) || /\.(png|jpe?g|webp|svg)$/i.test(url.pathname);
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || req.headers.has('range') || req.destination === 'audio' || req.destination === 'video') return;
  var url = new URL(req.url);
  var same = url.origin === location.origin;
  if (!same && !/(^|\.)archive\.org$/.test(url.hostname)) return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (r) {
      var copy = r.clone();
      caches.open(V).then(function (c) { c.put(req, copy); });
      return r;
    }).catch(function () { return caches.match(req).then(function (m) { return m || caches.match('index.html'); }); }));
    return;
  }

  if (same && url.pathname.indexOf('/data/') >= 0) {
    /* Catalogue data is always read from the network: a stale or cached 404
       must never win over the file that is actually deployed. */
    e.respondWith(fetch(new Request(req.url, { cache: 'no-store', credentials: 'same-origin' })).then(function (r) {
      if (r && r.ok) {
        var copy = r.clone();
        caches.open(V).then(function (c) { c.put(req, copy); });
      }
      return r;
    }).catch(function () { return caches.match(req); }));
    return;
  }

  if (isImage(url)) {
    e.respondWith(caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (r) {
        if (r && (r.ok || r.type === 'opaque')) {
          var copy = r.clone();
          caches.open(V).then(function (c) { c.put(req, copy); });
        }
        return r;
      }).catch(function () { return hit; });
    }));
    return;
  }

  /* Scripts, styles and the shell: network first, so a deploy is never one
     reload behind. Cached copy answers instantly when the network is down. */
  var fresh = /\.(js|css|html|webmanifest)$/i.test(url.pathname) || url.pathname === '/' || same === false;
  if (fresh) {
    e.respondWith(fetch(req).then(function (r) {
      if (r && r.ok) { var copy = r.clone(); caches.open(V).then(function (c) { c.put(req, copy); }); }
      return r;
    }).catch(function () { return caches.match(req); }));
    return;
  }
  e.respondWith(caches.match(req).then(function (hit) {
    var net = fetch(req).then(function (r) {
      if (r && r.ok) { var copy = r.clone(); caches.open(V).then(function (c) { c.put(req, copy); }); }
      return r;
    }).catch(function () { return hit; });
    return hit || net;
  }));
});
