/* RSM4U — admin page.
   1. My library: PDF/EPUB files kept in THIS browser (IndexedDB, library.js).
      Nothing is uploaded; no token is needed for it.
   2. Public catalogue fixes: title / description / cover / hide for any
      catalogue entry, committed to overrides.json with a GitHub token that
      lives in memory for this tab only (never storage: every project on
      darkcp0.github.io shares one origin).
   3. Daily additions status, read from meta.json. */
(function () {
  'use strict';

  var I = window.RSMi18n;
  var L = window.RSM4Ulib;
  var t = function (k, v) { return I.t(k, v); };
  var $ = function (id) { return document.getElementById(id); };

  var OWNER = 'darkcp0';
  var REPO = 'rsm4u';
  var BRANCH = 'main';
  var API = 'https://api.github.com';
  var OVERRIDES = 'overrides.json';
  /* Older builds saved tokens under these keys. Purged on every load. */
  var LEGACY_KEYS = ['rsm4u.admin.token', 'rsmflix.admin.token'];

  var state = {
    token: '',
    user: '',
    overrides: { version: 1, items: [] },
    overridesSha: null,
    books: {},
    selected: null,
    search: ''
  };

  function msg(node, text, kind) {
    if (!node) return;
    node.textContent = text || '';
    node.className = 'msg' + (kind ? ' msg--' + kind : '');
  }

  /* ---------- token ---------- */
  function purgeLegacy() {
    LEGACY_KEYS.forEach(function (k) {
      try { localStorage.removeItem(k); } catch (e) {}
      try { sessionStorage.removeItem(k); } catch (e) {}
    });
  }

  function gh(path, opts) {
    opts = opts || {};
    var headers = {
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28'
    };
    if (state.token) headers.authorization = 'Bearer ' + state.token;
    if (opts.body) headers['content-type'] = 'application/json';
    return fetch(API + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store'
    }).then(function (r) {
      return r.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (!r.ok) {
          var err = new Error((data && data.message) || ('HTTP ' + r.status));
          err.status = r.status;
          err.data = data;
          throw err;
        }
        return data;
      });
    });
  }

  function b64encodeText(text) {
    var bytes = new TextEncoder().encode(text);
    var out = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(out);
  }
  function b64decodeText(b64) {
    var bin = atob(String(b64 || '').replace(/\s+/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function setTokenState(connected, label) {
    var dot = $('token-dot');
    var text = $('token-text');
    if (dot) dot.className = 'dot' + (connected ? ' ok' : '');
    if (text) text.textContent = label;
  }

  function connectToken() {
    var input = $('token-input');
    var token = (input.value || '').trim();
    var node = $('token-msg');
    if (!token) { msg(node, t('admin.tokenNeeded'), 'err'); return; }
    state.token = token;
    msg(node, t('common.loading'));
    gh('/user').then(function (u) {
      state.user = (u && u.login) || 'you';
      return gh('/repos/' + OWNER + '/' + REPO);
    }).then(function (repo) {
      setTokenState(true, t('admin.token.ok', { user: state.user }));
      msg(node, t('admin.token.ok', { user: state.user }), 'ok');
      input.value = '';
      return loadOverrides();
    }).catch(function (err) {
      state.token = '';
      setTokenState(false, '—');
      msg(node, t('admin.token.bad'), 'err');
    });
  }

  /* ---------- overrides ---------- */
  function loadOverrides() {
    return fetch(OVERRIDES, { cache: 'no-cache' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        state.overrides = data && data.items ? data : { version: 1, items: [] };
        state.overridesSha = null;
        renderOverrideList();
        if (state.token) {
          return gh('/repos/' + OWNER + '/' + REPO + '/contents/' + OVERRIDES + '?ref=' + BRANCH)
            .then(function (file) {
              state.overridesSha = file.sha;
              var parsed = JSON.parse(b64decodeText(file.content));
              state.overrides = parsed && parsed.items ? parsed : { version: 1, items: [] };
              renderOverrideList();
            }).catch(function () { /* keep the public copy */ });
        }
      })
      .catch(function () { renderOverrideList(); });
  }

  function findOverride(id) {
    for (var i = 0; i < state.overrides.items.length; i++) {
      if (state.overrides.items[i].id === id) return state.overrides.items[i];
    }
    return null;
  }

  function saveOverrides(nextItems, note) {
    var node = $('ov-msg');
    if (!state.token) { msg(node, t('admin.tokenNeeded'), 'err'); return Promise.reject(new Error('no-token')); }
    var body = { version: 1, items: nextItems };
    var payload = {
      message: note || 'Catalogue overrides',
      content: b64encodeText(JSON.stringify(body, null, 1)),
      branch: BRANCH
    };
    if (state.overridesSha) payload.sha = state.overridesSha;
    msg(node, t('admin.saving'));
    return gh('/repos/' + OWNER + '/' + REPO + '/contents/' + OVERRIDES, { method: 'PUT', body: payload })
      .then(function (res) {
        state.overridesSha = (res && res.content && res.content.sha) || state.overridesSha;
        state.overrides = body;
        renderOverrideList();
        return res;
      });
  }

  function renderOverrideList() {
    var list = $('ov-list');
    if (!list) return;
    list.innerHTML = '';
    if (!state.overrides.items.length) {
      list.appendChild(plainItem('—'));
      return;
    }
    state.overrides.items.forEach(function (o) {
      var row = document.createElement('div');
      row.className = 'admin-item';
      var copy = document.createElement('div');
      copy.className = 'ai-copy';
      var strong = document.createElement('strong');
      strong.textContent = o.title || o.id;
      copy.appendChild(strong);
      var span = document.createElement('span');
      span.textContent = o.id + (o.hidden ? ' · ' + t('admin.ov.hidden') : '');
      copy.appendChild(span);
      row.appendChild(copy);
      var edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'btn btn-quiet btn-small';
      edit.textContent = '✎';
      edit.addEventListener('click', function () { selectBook(o.id); });
      row.appendChild(edit);
      list.appendChild(row);
    });
  }

  function plainItem(text) {
    var row = document.createElement('div');
    row.className = 'admin-item';
    var copy = document.createElement('div');
    copy.className = 'ai-copy';
    var span = document.createElement('span');
    span.textContent = text;
    copy.appendChild(span);
    row.appendChild(copy);
    return row;
  }

  /* The catalogue is sharded, so the admin page resolves one book at a time
     through the id index instead of downloading the whole catalogue. */
  function resolveBook(id) {
    if (state.books[id]) return Promise.resolve(state.books[id]);
    var C = window.RSMcat;
    if (!C) return Promise.resolve(null);
    return fetch(C.idxName(id), { cache: 'force-cache' })
      .then(function (r) { return r.json(); })
      .then(function (map) {
        var abs = map[id];
        if (abs === undefined) return null;
        var shard = C.shardIndex(abs);
        return fetch('data/s/' + ('000' + shard).slice(-4) + '.json', { cache: 'force-cache' })
          .then(function (r) { return r.json(); })
          .then(function (rows) {
            var b = rows[abs - shard * C.SHARD_SIZE] || null;
            if (b) state.books[id] = b;
            return b;
          });
      })
      .catch(function () { return null; });
  }

  function searchCatalogue(q) {
    var C = window.RSMcat;
    if (!C) return Promise.resolve([]);
    var files = C.bucketsFor(q, 4).map(function (b) { return C.qName(b); });
    files.push('data/q/_top.json');
    return Promise.all(files.map(function (f) {
      return fetch(f, { cache: 'force-cache' }).then(function (r) { return r.json(); }).catch(function () { return []; });
    })).then(function (res) { return C.search(q, res); });
  }

  function loadCatalogue() {
    fetch('data/manifest.json', { cache: 'no-cache' })
      .then(function (r) { return r.json(); })
      .then(function (m) {
        state.manifest = m;
        var el = document.getElementById('catalogue-count');
        if (el) el.textContent = (m.total || 0).toLocaleString('en-US');
      })
      .catch(function () {});
  }

  function selectBook(id) {
    resolveBook(id).then(function (b) {
      if (!b) return;
      paintSelected(b, id);
    });
  }

  function paintSelected(b, id) {
    state.selected = b;
    var ov = findOverride(id) || {};
    $('ov-selected').innerHTML = '';
    var img = document.createElement('img');
    img.src = b.cover || b.olCover || (window.RSMcat ? window.RSMcat.coverUrl(b.ident || id) : '');
    img.alt = '';
    $('ov-selected').appendChild(img);
    var copy = document.createElement('div');
    copy.className = 'ai-copy';
    var strong = document.createElement('strong');
    strong.textContent = b.title;
    copy.appendChild(strong);
    var span = document.createElement('span');
    span.textContent = (b.author || '') + ' · ' + id;
    copy.appendChild(span);
    $('ov-selected').appendChild(copy);

    $('ov-title').value = ov.title || '';
    $('ov-title-ar').value = ov.titleAr || '';
    $('ov-desc').value = ov.desc || '';
    $('ov-desc-ar').value = ov.descAr || '';
    $('ov-cover').value = ov.cover || '';
    $('ov-hidden').checked = !!ov.hidden;
    $('ov-form').hidden = false;
    $('ov-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* Search runs over the same per-letter index the site uses, so the admin
     page finds any of the catalogue's books without downloading them all.
     A hit is [title, author, identifier, readableFlag?]. */
  function renderResults() {
    var box = $('ov-results');
    if (!box) return;
    box.innerHTML = '';
    var q = state.search.toLowerCase().trim();
    if (!q) { box.appendChild(plainItem(t('admin.ov.empty'))); return; }
    var seq = (state.searchSeq = (state.searchSeq || 0) + 1);
    box.appendChild(plainItem(t('common.loading')));
    searchCatalogue(q).then(function (hits) {
      if (seq !== state.searchSeq) return;
      box.innerHTML = '';
      if (!hits.length) { box.appendChild(plainItem(t('search.none'))); return; }
      hits.slice(0, 12).forEach(function (e) {
        var id = e[2];
        var row = document.createElement('div');
        row.className = 'admin-item';
        var img = document.createElement('img');
        img.src = window.RSMcat ? window.RSMcat.coverUrl(id) : '';
        img.alt = '';
        row.appendChild(img);
        var copy = document.createElement('div');
        copy.className = 'ai-copy';
        var strong = document.createElement('strong');
        strong.textContent = e[0];
        copy.appendChild(strong);
        var span = document.createElement('span');
        var ov = findOverride(id);
        span.textContent = (e[1] || '') + (ov ? ' · ' + t('admin.ov.title') : '');
        copy.appendChild(span);
        row.appendChild(copy);
        var pick = document.createElement('button');
        pick.type = 'button';
        pick.className = 'btn btn-ghost btn-small';
        pick.textContent = '✎';
        pick.addEventListener('click', function () { selectBook(id); });
        row.appendChild(pick);
        box.appendChild(row);
      });
    }).catch(function () {
      box.innerHTML = '';
      box.appendChild(plainItem(t('common.error')));
    });
  }

  /* ---------- my library ---------- */
  function renderMine() {
    var list = $('mine-list');
    var total = $('mine-total');
    if (!list) return;
    L.list().then(function (rows) {
      list.innerHTML = '';
      var bytes = 0;
      rows.forEach(function (b) {
        bytes += b.size || 0;
        var row = document.createElement('div');
        row.className = 'admin-item';
        var img = document.createElement('img');
        img.src = b.cover || '';
        img.alt = '';
        row.appendChild(img);
        var copy = document.createElement('div');
        copy.className = 'ai-copy';
        var strong = document.createElement('strong');
        strong.textContent = b.title;
        copy.appendChild(strong);
        var span = document.createElement('span');
        span.textContent = [(b.format || '').toUpperCase(), L.fmtSize(b.size), (b.author || '')].filter(Boolean).join(' · ');
        copy.appendChild(span);
        row.appendChild(copy);
        var open = document.createElement('a');
        open.className = 'btn btn-ghost btn-small';
        open.href = 'reader.html?id=' + encodeURIComponent(b.id);
        open.textContent = t('admin.mine.open');
        row.appendChild(open);
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn btn-danger btn-small';
        del.textContent = t('admin.mine.remove');
        del.addEventListener('click', function () {
          L.remove(b.id).then(function () {
            msg($('mine-msg'), t('admin.mine.removed'), 'ok');
            renderMine();
          });
        });
        row.appendChild(del);
        list.appendChild(row);
      });
      if (!rows.length) list.appendChild(plainItem(t('admin.mine.empty')));
      if (total) total.textContent = rows.length ? t('admin.mine.stored', { n: rows.length, size: L.fmtSize(bytes) }) : '';
    });
  }

  function handleFiles(files) {
    if (!files || !files.length) return;
    var node = $('mine-msg');
    msg(node, t('common.loading'));
    L.addFiles(files, function (done, total, name) {
      if (done < total) msg(node, t('admin.saving') + ' ' + (done + 1) + ' / ' + total + ' — ' + (name || ''));
    }).then(function (res) {
      var n = res.added.length;
      var bad = res.skipped.length;
      if (n) msg(node, n === 1 ? t('admin.mine.addedOne') : t('admin.mine.added', { n: n }), 'ok');
      else if (bad) msg(node, t('admin.mine.bad'), 'err');
      if (bad && n) msg(node, t('admin.mine.added', { n: n }) + ' · ' + t('admin.mine.bad'), 'warn');
      renderMine();
    }).catch(function () {
      msg(node, t('common.error'), 'err');
    });
  }

  /* ---------- daily ---------- */
  function renderDaily() {
    var box = $('daily-stats');
    if (!box) return;
    fetch('meta.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (m) {
      box.innerHTML = '';
      var rows = [
        [t('admin.daily.last'), m.lastRun ? new Date(m.lastRun).toLocaleString() : t('admin.daily.never')],
        [t('admin.daily.books'), m.books != null ? String(m.books) : '—'],
        [t('admin.daily.added'), m.addedThisRun != null ? String(m.addedThisRun) : '—']
      ];
      rows.forEach(function (pair) {
        var row = document.createElement('div');
        row.className = 'admin-item';
        var copy = document.createElement('div');
        copy.className = 'ai-copy';
        var strong = document.createElement('strong');
        strong.textContent = pair[0];
        copy.appendChild(strong);
        var span = document.createElement('span');
        span.textContent = pair[1];
        copy.appendChild(span);
        row.appendChild(copy);
        box.appendChild(row);
      });
    }).catch(function () {
      box.innerHTML = '';
      box.appendChild(plainItem(t('admin.daily.never')));
    });
  }

  /* ---------- tabs ---------- */
  function showPanel(name) {
    document.querySelectorAll('.panel').forEach(function (p) {
      p.hidden = p.id !== 'panel-' + name;
    });
    document.querySelectorAll('.tab').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-panel') === name);
    });
    if (name === 'mine') renderMine();
    if (name === 'daily') renderDaily();
    if (name === 'overrides') { renderResults(); renderOverrideList(); }
  }

  function wire() {
    purgeLegacy();
    I.setLang(I.getLang());
    setTokenState(false, '—');

    document.querySelectorAll('.tab').forEach(function (b) {
      b.addEventListener('click', function () {
        var name = b.getAttribute('data-panel');
        history.replaceState(null, '', '#' + name);
        showPanel(name);
      });
    });
    document.querySelectorAll('.lang-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        I.setLang(b.getAttribute('data-lang'));
        renderMine(); renderDaily(); renderResults(); renderOverrideList();
      });
    });

    var drop = $('dropzone');
    var input = $('file-input');
    if (drop && input) {
      drop.addEventListener('click', function () { input.click(); });
      drop.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
      });
      input.addEventListener('change', function () { handleFiles(input.files); input.value = ''; });
      ['dragenter', 'dragover'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-over'); });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('is-over'); });
      });
      drop.addEventListener('drop', function (e) {
        if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
      });
    }

    $('token-connect').addEventListener('click', connectToken);
    $('token-forget').addEventListener('click', function () {
      state.token = '';
      state.user = '';
      state.overridesSha = null;
      $('token-input').value = '';
      setTokenState(false, '—');
      msg($('token-msg'), '');
      purgeLegacy();
    });

    var search = $('ov-search');
    if (search) {
      search.addEventListener('input', function () {
        state.search = search.value;
        renderResults();
      });
    }

    $('ov-form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!state.selected) return;
      var id = state.selected.id;
      var patch = {
        id: id,
        title: $('ov-title').value.trim(),
        titleAr: $('ov-title-ar').value.trim(),
        desc: $('ov-desc').value.trim(),
        descAr: $('ov-desc-ar').value.trim(),
        cover: $('ov-cover').value.trim(),
        hidden: $('ov-hidden').checked
      };
      var items = state.overrides.items.filter(function (o) { return o.id !== id; });
      var empty = !patch.title && !patch.titleAr && !patch.desc && !patch.descAr && !patch.cover && !patch.hidden;
      if (!empty) items.push(patch);
      saveOverrides(items, 'Override ' + id).then(function () {
        msg($('ov-msg'), t('admin.ov.saved'), 'ok');
      }).catch(function () {
        msg($('ov-msg'), t('admin.token.bad'), 'err');
      });
    });

    $('ov-clear').addEventListener('click', function () {
      if (!state.selected) return;
      var id = state.selected.id;
      var items = state.overrides.items.filter(function (o) { return o.id !== id; });
      saveOverrides(items, 'Remove override ' + id).then(function () {
        msg($('ov-msg'), t('admin.ov.removed'), 'ok');
        $('ov-form').hidden = true;
      }).catch(function () {
        msg($('ov-msg'), t('admin.token.bad'), 'err');
      });
    });

    var panel = (location.hash || '').replace('#', '') || 'mine';
    if (['mine', 'overrides', 'daily', 'help'].indexOf(panel) < 0) panel = 'mine';
    showPanel(panel);

    loadCatalogue();

    loadOverrides();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
