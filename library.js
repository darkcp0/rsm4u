/* RSM4U — "My library": books kept in this browser only (IndexedDB).
   Nothing here is ever uploaded: no fetch, no GitHub, no server.
   Shared by the site (index/app), the reader and the admin page. */
(function () {
  'use strict';

  var DB_NAME = 'rsm4u';
  var DB_VERSION = 1;
  var STORE = 'books';
  var PDFJS_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
  var PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  var EPUBJS_URL = 'https://cdn.jsdelivr.net/npm/epubjs@0.3.93/dist/epub.min.js';

  var dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error('no-indexeddb'));
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          var s = db.createObjectStore(STORE, { keyPath: 'id' });
          s.createIndex('added', 'added');
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbPromise;
  }

  function tx(mode, fn) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, mode);
        var store = t.objectStore(STORE);
        var out = fn(store);
        t.oncomplete = function () { resolve(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error || new Error('aborted')); };
      });
    });
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var found = document.querySelector('script[data-src="' + src + '"]');
      if (found) { if (found.dataset.loaded === '1') return resolve(); found.addEventListener('load', resolve); found.addEventListener('error', reject); return; }
      var s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.dataset.src = src;
      s.onload = function () { s.dataset.loaded = '1'; resolve(); };
      s.onerror = function () { reject(new Error('script-failed:' + src)); };
      document.head.appendChild(s);
    });
  }

  function fmtSize(bytes) {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function cleanName(name) {
    return String(name || '')
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .replace(/[_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);
  }

  function formatOf(file) {
    var name = (file.name || '').toLowerCase();
    var type = (file.type || '').toLowerCase();
    if (name.endsWith('.pdf') || type === 'application/pdf') return 'pdf';
    if (name.endsWith('.epub') || type === 'application/epub+zip') return 'epub';
    return '';
  }

  /* A readable cover when the file has none: gradient + title. */
  function generatedCover(title, author) {
    var w = 400, h = 600;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, w, h);
    var hues = [['#2b2f3d', '#12141a'], ['#3a2b3f', '#151019'], ['#23313a', '#0f1418'], ['#3b3222', '#16120b']];
    var pair = hues[Math.abs(hash(title || 'x')) % hues.length];
    grad.addColorStop(0, pair[0]);
    grad.addColorStop(1, pair[1]);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(242,178,63,0.35)';
    g.lineWidth = 3;
    g.strokeRect(18, 18, w - 36, h - 36);
    g.fillStyle = '#f2b23f';
    g.fillRect(40, 66, 46, 4);
    g.fillStyle = '#f4f4f7';
    g.textAlign = 'center';
    g.font = '700 30px Georgia, serif';
    wrapText(g, String(title || '').slice(0, 90), w / 2, 200, w - 80, 40, 6);
    if (author) {
      g.fillStyle = '#a3a8b4';
      g.font = '400 19px Georgia, serif';
      wrapText(g, String(author).slice(0, 60), w / 2, 470, w - 80, 26, 3);
    }
    return c.toDataURL('image/jpeg', 0.82);
  }

  function hash(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; }
    return h;
  }

  function wrapText(g, text, x, y, maxW, lineH, maxLines) {
    var words = text.split(/\s+/);
    var line = '';
    var lines = [];
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (g.measureText(test).width > maxW && line) { lines.push(line); line = words[i]; }
      else line = test;
    }
    if (line) lines.push(line);
    lines = lines.slice(0, maxLines);
    lines.forEach(function (l, i) { g.fillText(l, x, y + i * lineH); });
  }

  async function pdfCoverAndMeta(file) {
    await loadScript(PDFJS_URL);
    var pdfjs = window.pdfjsLib;
    if (!pdfjs) throw new Error('pdfjs-missing');
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    var buf = await file.arrayBuffer();
    var doc = await pdfjs.getDocument({ data: buf }).promise;
    var meta = {};
    try {
      var info = await doc.getMetadata();
      meta = (info && info.info) || {};
    } catch (e) {}
    var page = await doc.getPage(1);
    var base = page.getViewport({ scale: 1 });
    var scale = Math.min(400 / base.width, 600 / base.height) * 1.15;
    var viewport = page.getViewport({ scale: scale });
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: viewport }).promise;
    var cover = canvas.toDataURL('image/jpeg', 0.82);
    return {
      cover: cover,
      title: (meta.Title || '').trim(),
      author: (meta.Author || '').trim(),
      pages: doc.numPages || 0
    };
  }

  async function epubCoverAndMeta(file) {
    await loadScript(EPUBJS_URL);
    if (!window.ePub) throw new Error('epubjs-missing');
    var buf = await file.arrayBuffer();
    var book = window.ePub(buf);
    var meta = {};
    try {
      var m = await book.loaded.metadata;
      meta = m || {};
    } catch (e) {}
    var cover = '';
    try {
      var url = await book.coverUrl();
      if (url) cover = await toCoverDataUrl(url);
    } catch (e) {}
    try { book.destroy(); } catch (e) {}
    return { cover: cover, title: (meta.title || '').trim(), author: (meta.creator || '').trim() };
  }

  function toCoverDataUrl(url) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        try {
          var w = 400, h = 600;
          var c = document.createElement('canvas');
          c.width = w; c.height = h;
          var g = c.getContext('2d');
          g.fillStyle = '#14161c';
          g.fillRect(0, 0, w, h);
          var r = Math.min(w / img.width, h / img.height);
          var dw = img.width * r, dh = img.height * r;
          g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
          resolve(c.toDataURL('image/jpeg', 0.82));
        } catch (e) { resolve(''); }
      };
      img.onerror = function () { resolve(''); };
      img.src = url;
    });
  }

  async function addFile(file) {
    var format = formatOf(file);
    if (!format) throw new Error('bad-format');
    var id = 'my-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
    var fallbackTitle = cleanName(file.name);
    var cover = '', title = '', author = '';
    try {
      var res = format === 'pdf' ? await pdfCoverAndMeta(file) : await epubCoverAndMeta(file);
      cover = res.cover || '';
      title = res.title || '';
      author = res.author || '';
    } catch (e) {
      /* no cover/metadata available: fall back to the file name */
    }
    if (!title) title = fallbackTitle;
    if (!cover) cover = generatedCover(title, author);
    var rec = {
      id: id,
      title: title,
      author: author,
      format: format,
      size: file.size || 0,
      added: new Date().toISOString(),
      cover: cover,
      file: file
    };
    await tx('readwrite', function (store) { store.put(rec); });
    return { id: id, title: title, format: format };
  }

  async function addFiles(fileList, onProgress) {
    var files = Array.prototype.slice.call(fileList || []);
    var out = { added: [], skipped: [] };
    for (var i = 0; i < files.length; i++) {
      if (typeof onProgress === 'function') onProgress(i, files.length, files[i].name);
      try {
        out.added.push(await addFile(files[i]));
      } catch (e) {
        out.skipped.push({ name: files[i].name, reason: e.message || 'error' });
      }
      if (typeof onProgress === 'function') onProgress(i + 1, files.length, files[i].name);
    }
    return out;
  }

  function list() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, 'readonly');
        var req = t.objectStore(STORE).getAll();
        req.onsuccess = function () {
          var rows = (req.result || []).map(function (r) {
            return { id: r.id, title: r.title, author: r.author, format: r.format, size: r.size, added: r.added, cover: r.cover };
          });
          rows.sort(function (a, b) { return a.added < b.added ? 1 : -1; });
          resolve(rows);
        };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function () { return []; });
  }

  function get(id) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, 'readonly');
        var req = t.objectStore(STORE).get(id);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function remove(id) {
    return tx('readwrite', function (store) { store.delete(id); });
  }

  function urlFor(id) {
    return get(id).then(function (rec) {
      if (!rec || !rec.file) return null;
      return URL.createObjectURL(rec.file);
    });
  }

  window.RSM4Ulib = {
    list: list,
    get: get,
    addFiles: addFiles,
    remove: remove,
    urlFor: urlFor,
    fmtSize: fmtSize,
    generatedCover: generatedCover,
    formatOf: formatOf,
    supported: !!window.indexedDB
  };
})();
