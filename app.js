/* RSM4U — catalogue app: rows, real search, detail pages, my-library shelf.
   Data: books.json (built daily from Project Gutenberg + Open Library),
   overrides.json (admin edits), meta.json (last daily run), and the local
   "My library" books kept in this browser by library.js. */
(function () {
  'use strict';

  var I = window.RSMi18n;
  var t = function (k, v) { return I.t(k, v); };
  var L = window.RSM4Ulib;
  var OL = 'https://openlibrary.org';
  var WIKI = 'https://en.wikipedia.org/w/api.php';

  function cleanTitle(s) {
    if (!s) return '';
    var t = String(s);
    t = t.replace(/\s*[:|\-–—]\s*Free Download, Borrow, and Streaming.*$/i, '');
    t = t.replace(/\s*[:|\-–—]\s*Internet Archive.*$/i, '');
    t = t.replace(/\bFree Download, Borrow, and Streaming\b/gi, '');
    t = t.replace(/\bInternet Archive\b/gi, '');
    t = t.replace(/\s*[:|\-–—]\s*Free Download\b.*$/i, '');
    t = t.replace(/\[(?:microform|electronic resource|electronic text|text|sound recording|manuscript|electronic|cd-rom)[^\]]{0,40}\]/gi, '');
    t = t.replace(/\((?:microform|electronic resource|electronic text)\)/gi, '');
    var parts = t.split(/\s+[-–—]\s+/);
    if (parts.length === 2) {
      var a = parts[0].trim(), b = parts[1].trim();
      var al = a.toLowerCase(), bl = b.toLowerCase();
      if (al === bl || al.indexOf(bl) === 0 || bl.indexOf(al) === 0) t = a.length >= b.length ? a : b;
    }

    var p2 = t.split(/\s+[-–—]\s+/);
    if (p2.length === 2) {
      var ar = /[\u0600-\u06FF]/, x = p2[0].trim(), y = p2[1].trim();
      if (ar.test(x) && !ar.test(y) && y.split(/\s+/).length <= 6) t = x;
      else if (ar.test(y) && !ar.test(x) && x.split(/\s+/).length <= 6) t = y;
    }

    var m = t.match(/^(.*[\u0600-\u06FF].*?)\s+([A-Za-z][A-Za-z0-9.'\- ]{0,30})$/);
    if (m && m[1].length > m[2].length * 2) t = m[1];
    return t.replace(/\s{2,}/g, ' ').replace(/^[\s:;,.\-–—]+/, '').replace(/[\s:;,.\-–—]+$/, '').trim();
  }
  var state = {
    books: {},
    shelves: [],
    meta: {},
    overrides: {},
    library: [],
    ready: false,
    searchSeq: 0
  };

  var GENRE_LABELS = {
    romance: ['Romance', 'رومانسية'],
    mystery: ['Mystery & crime', 'غموض وجريمة'],
    scifi: ['Science fiction', 'خيال علمي'],
    fantasy: ['Fantasy', 'فانتازيا'],
    horror: ['Horror & gothic', 'رعب وقوطي'],
    philosophy: ['Philosophy', 'فلسفة'],
    poetry: ['Poetry', 'شعر'],
    adventure: ['Adventure', 'مغامرة'],
    history: ['History & biography', 'تاريخ وسير'],
    children: ['Children & fairy tales', 'أطفال وحكايات'],
    fiction: ['Fiction', 'رواية'],
    short: ['Short stories', 'قصص قصيرة'],
    arabic: ['Arabic', 'بالعربية']
  };

  var descCache = {};

  function $(sel, root) { return (root || document).querySelector(sel); }
  /* Books we can open in the reader: public-domain texts on the Internet Archive. */
  /* Comics need licence evidence before the reader opens (see rights.js).
     The gate fails closed: a comic with no stored verdict is metadata-only. */
  var rightsGate = window.RSMrights || null;
  function isReadable(b) {
    if (!b || (b.src !== 'ia' && b.src !== 'g')) return false;
    if (rightsGate) return rightsGate.allowsReader(b);
    return !b.comic;
  }

  /* A comic whose stored verdict is missing or negative gets one live check
     against the item's own archive metadata before we stop offering a read. */
  function comicMetaUrl(b) {
    return b.meta || ('https://archive.org/metadata/' + encodeURIComponent(b.ident || b.id));
  }
  function verifyComic(b) {
    if (!rightsGate || !b || !b.comic) return Promise.resolve(false);
    if (rightsGate.allowsReader(b)) return Promise.resolve(true);
    return fetch(comicMetaUrl(b), { cache: 'force-cache' })
      .then(function (r) { return r.json(); })
      .then(function (meta) {
        var v = rightsGate.classify(b, meta);
        b.rights = { status: v.status, evidence: v.evidence || '', reason: v.reason || '', checked: new Date().toISOString().slice(0, 10) };
        b.readable = v.readable === true;
        return rightsGate.allowsReader(b);
      })
      .catch(function () { return false; });
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function genreLabel(g) {
    var row = GENRE_LABELS[g];
    if (!row) return g;
    return I.getLang() === 'ar' ? row[1] : row[0];
  }
  function esc(s) { return String(s == null ? '' : s); }

  /* ---------- data ---------- */
  function fetchJson(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
      return r.json();
    });
  }

  function applyOverrides() {
    var map = {};
    (state.overrides.items || []).forEach(function (o) { map[o.id] = o; });
    Object.keys(state.books).forEach(function (id) {
      var b = state.books[id];
      var o = map[id];
      if (!o) return;
      if (o.title) b.title = o.title;
      if (o.titleAr) b.titleAr = o.titleAr;
      if (o.desc) b.desc = o.desc;
      if (o.descAr) b.descAr = o.descAr;
      if (o.cover) b.cover = o.cover;
      b.hidden = !!o.hidden;
    });
  }

  function loadAll() {
    return Promise.all([
      fetchJson('books.json').catch(function () { return { books: {}, shelves: [] }; }),
      fetchJson('overrides.json').catch(function () { return { items: [] }; }),
      fetchJson('meta.json').catch(function () { return {}; }),
      L ? L.list() : Promise.resolve([])
    ]).then(function (res) {
      state.books = res[0].books || {};
      Object.keys(state.books).forEach(function (k) { var bb = state.books[k]; if (bb && bb.title) bb.title = cleanTitle(bb.title); });
      state.shelves = res[0].shelves || [];
      state.overrides = res[1] || { items: [] };
      state.meta = res[2] || {};
      state.library = res[3] || [];
      applyOverrides();
      state.ready = true;
    });
  }

  function shelfItems(shelfId) {
    var shelf = state.shelves.filter(function (s) { return s.id === shelfId; })[0];
    if (!shelf) return [];
    return shelf.ids.map(function (id) { return state.books[id]; }).filter(function (b) { return b && !b.hidden; });
  }

  function shelfLabel(shelf) {
    if (!shelf) return '';
    return I.getLang() === 'ar' ? (shelf.ar || shelf.en) : shelf.en;
  }

  /* ---------- cards ---------- */
  /* Cards use the Internet Archive's fast thumbnail service; the page image
     is kept for the hero and the reader. */
  function coverFor(b) {
    /* The item's own first page is the real cover. The thumbnail service answers
       with a generic placeholder for items without one, so it is only a fallback. */
    if (b && b.src === 'ia' && b.ident) return 'https://archive.org/download/' + b.ident + '/page/n0.jpg';
    return b.cover || b.olCover || '';
  }
  /* No thumbnail-service fallback: for items without a thumbnail the archive
     answers with a generic placeholder image, which looks like a broken card.
     If the item's own first page is not available we draw the cover instead. */
  function coverFallback(b) {
    return '';
  }

  /* Covers load only when the card is near the viewport: archive.org throttles
     hundreds of parallel image requests, which is what left cards blank. */
  var artObserver = null;
  function observeArt(art, b) {
    if (!('IntersectionObserver' in window)) { paintArt(art, b); return; }
    if (!artObserver) {
      artObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          artObserver.unobserve(en.target);
          paintArt(en.target, en.target.__book);
        });
      }, { rootMargin: '500px 0px' });
    }
    art.__book = b;
    artObserver.observe(art);
  }

  /* Never leave a blank card: if the image has not arrived in time, draw one. */
  function paintArt(art, b) {
    var cover = coverFor(b);
    var alt = coverFallback(b);
    var done = false;
    function drawn() {
      if (done) return;
      done = true;
      var old = art.querySelector('img');
      if (old) old.remove();
      if (!art.querySelector('.card-fallback')) art.appendChild(fallbackArt(b));
    }
    if (!cover) { drawn(); return; }
    var img = document.createElement('img');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = '';
    img.addEventListener('load', function () { done = true; });
    img.addEventListener('error', function () {
      if (alt) { img.src = alt; alt = ''; return; }
      drawn();
    });
    img.src = cover;
    art.appendChild(img);
    setTimeout(function () { if (!done && (!img.complete || !img.naturalWidth)) drawn(); }, 8000);
  }

  function card(b, opts) {
    opts = opts || {};
    var a = el('a', 'card');
    a.href = opts.href || ('#/book/' + encodeURIComponent(b.id));
    var art = el('div', 'card-art');
    var badge = el('span', 'card-badge');
    if (opts.mine) { badge.textContent = t('badge.mine'); badge.classList.add('is-mine'); }
    else if (isReadable(b)) { badge.textContent = t('badge.read'); }
    else { badge.textContent = t('badge.info'); badge.classList.add('is-info'); }
    art.appendChild(badge);
    observeArt(art, b);
    a.appendChild(art);
    a.appendChild(el('div', 'card-title', I.field(b, 'title')));
    a.appendChild(el('div', 'card-sub', b.author || ''));
    return a;
  }

  function fallbackArt(b) {
    var wrap = el('div', 'card-fallback');
    try {
      var img = document.createElement('img');
      img.src = (window.RSM4Ulib && RSM4Ulib.generatedCover)
        ? RSM4Ulib.generatedCover(I.field(b, 'title'), b.author)
        : '';
      img.alt = '';
      img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover';
      if (img.src) wrap.appendChild(img);
    } catch (e) {}
    wrap.appendChild(el('strong', null, I.field(b, 'title')));
    if (b.author) wrap.appendChild(el('span', null, b.author));
    return wrap;
  }

  function addTile() {
    var a = el('a', 'card is-add');
    a.href = 'admin.html#mine';
    var art = el('div', 'card-art');
    art.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    var p = el('p', null, t('mine.add'));
    art.appendChild(p);
    a.appendChild(art);
    a.appendChild(el('div', 'card-title', t('mine.add')));
    a.appendChild(el('div', 'card-sub', t('mine.addHint')));
    return a;
  }

  function row(title, items, opts) {
    opts = opts || {};
    var section = el('section', 'row');
    var head = el('div', 'row-head');
    head.appendChild(el('h2', null, title));
    if (opts.note) head.appendChild(el('span', 'row-note', opts.note));
    section.appendChild(head);
    var scroller = el('div', 'row-scroller');
    items.forEach(function (b) { scroller.appendChild(card(b, opts)); });
    section.appendChild(scroller);
    if (items.length > 3) {
      ['prev', 'next'].forEach(function (dir) {
        var btn = el('button', 'row-arrow');
        btn.type = 'button';
        btn.setAttribute('data-dir', dir);
        btn.setAttribute('aria-label', dir === 'next' ? 'Next' : 'Previous');
        btn.innerHTML = dir === 'next'
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>'
          : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
        btn.addEventListener('click', function () {
          var w = scroller.clientWidth * 0.8;
          var rtl = document.documentElement.getAttribute('dir') === 'rtl';
          var sign = dir === 'next' ? 1 : -1;
          scroller.scrollBy({ left: (rtl ? -sign : sign) * w, behavior: 'smooth' });
        });
        section.appendChild(btn);
      });
    }
    return section;
  }

  /* ---------- home ---------- */
  function renderHome(main) {
    main.innerHTML = '';
    var featured = pickFeatured();
    if (featured) main.appendChild(hero(featured));

    var rowsWrap = el('div', 'rows');

    /* My library first: this device only */
    if (L) {
      var mineRow = el('section', 'row');
      var head = el('div', 'row-head');
      head.appendChild(el('h2', null, t('mine.row')));
      head.appendChild(el('span', 'row-note', t('mine.note')));
      mineRow.appendChild(head);
      var sc = el('div', 'row-scroller');
      state.library.forEach(function (b) {
        sc.appendChild(card({ id: b.id, title: b.title, author: b.author, cover: b.cover }, { mine: true, href: 'reader.html?id=' + encodeURIComponent(b.id) }));
      });
      sc.appendChild(addTile());
      mineRow.appendChild(sc);
      rowsWrap.appendChild(mineRow);
    }

    state.shelves.forEach(function (shelf) {
      var items = shelfItems(shelf.id).slice(0, 26);
      if (items.length < 4) return;
      rowsWrap.appendChild(row(shelfLabel(shelf), items, { note: t('row.count', { n: shelfItems(shelf.id).length }) }));
    });
    main.appendChild(rowsWrap);
  }

  function pickFeatured() {
    var pool = shelfItems('new');
    if (!pool.length) pool = shelfItems('trending');
    var withDesc = pool.filter(function (b) { return b.desc || b.first; });
    var b = (withDesc[0] || pool[0]);
    return b || null;
  }

  function hero(b) {
    var sec = el('section', 'hero');
    var bg = el('div', 'hero-bg');
    var cover = coverFor(b);
    if (cover) bg.style.backgroundImage = 'url("' + cover.replace(/"/g, '%22') + '")';
    sec.appendChild(bg);

    var inner = el('div', 'hero-inner');
    var art = el('div');
    if (cover) {
      var img = document.createElement('img');
      img.className = 'hero-cover';
      img.src = cover;
      img.alt = '';
      art.appendChild(img);
    }
    inner.appendChild(art);

    var copy = el('div', 'hero-copy');
    copy.appendChild(el('div', 'eyebrow', t('hero.featured')));
    copy.appendChild(el('h1', null, I.field(b, 'title')));
    var meta = el('div', 'hero-meta');
    if (b.author) meta.appendChild(el('span', null, b.author));
    if (b.year) meta.appendChild(el('span', null, '· ' + b.year));
    if (isReadable(b)) meta.appendChild(el('span', 'avail is-free', t('avail.free')));
    else meta.appendChild(el('span', 'avail is-borrow', t('avail.info')));
    copy.appendChild(meta);
    var desc = I.field(b, 'desc') || b.first || '';
    if (desc) copy.appendChild(el('p', 'hero-desc', desc));

    var actions = el('div', 'hero-actions');
    if (isReadable(b)) {
      actions.appendChild(linkBtn('btn btn-accent', 'reader.html?id=' + encodeURIComponent(b.id), t('hero.read'), iconPlay()));
    }
    actions.appendChild(linkBtn('btn btn-ghost', '#/book/' + encodeURIComponent(b.id), t('hero.details'), iconInfo()));
    copy.appendChild(actions);
    inner.appendChild(copy);
    sec.appendChild(inner);
    return sec;
  }

  function iconPlay() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/></svg>';
  }
  function iconInfo() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>';
  }
  function linkBtn(cls, href, text, iconHtml) {
    var a = el('a', cls);
    a.href = href;
    if (iconHtml) a.innerHTML = iconHtml;
    a.appendChild(document.createTextNode(text));
    return a;
  }

  /* ---------- browse ---------- */
  function renderBrowse(main, opts) {
    opts = opts || {};
    main.innerHTML = '';
    var wrap = el('section', 'page');
    var head = el('div', 'results-head');
    head.appendChild(el('h1', 'results-title', opts.lang === 'en' ? t('nav.english') : opts.comics ? t('nav.comics') : t('nav.browse')));
    var all = Object.keys(state.books).map(function (id) { return state.books[id]; }).filter(function (b) { return !b.hidden; });
    if (opts.lang === 'en') all = all.filter(function (b) { return b.lang === 'en'; });
    else if (opts.comics) all = all.filter(function (b) { return b.comic; });
    else all = all.filter(function (b) { return b.lang !== 'en' && !b.comic; });
    head.appendChild(el('p', 'results-count', t('search.count', { n: all.length })));
    wrap.appendChild(head);

    var chips = el('div', 'chips');
    chips.style.marginBottom = '18px';
    var current = 'all';
    var chipAll = el('button', 'chip', I.getLang() === 'ar' ? 'الكل' : 'All');
    chipAll.type = 'button';
    chipAll.classList.add('is-active');
    chips.appendChild(chipAll);

    var grid = el('div', 'grid');
    var moreBtn = el('button', 'btn btn-ghost btn-small', I.getLang() === 'ar' ? 'المزيد' : 'More');
    moreBtn.type = 'button';
    moreBtn.style.margin = '22px auto 0';
    moreBtn.hidden = true;
    var currentList = [];
    var shown = 0;
    function paintMore() {
      var next = currentList.slice(shown, shown + 60);
      next.forEach(function (b) { grid.appendChild(card(b)); });
      shown += next.length;
      moreBtn.hidden = shown >= currentList.length;
    }
    moreBtn.addEventListener('click', paintMore);
    function paint(filter) {
      grid.innerHTML = '';
      shown = 0;
      var list = all.filter(function (b) {
        if (filter === 'all') return true;
        if (filter === 'kids') return !!b.kids;
        if (filter === 'adults') return !b.kids;
        return (b.genres || []).indexOf(filter) >= 0;
      }).sort(function (a, b) { return String(a.title).localeCompare(String(b.title)); });
      currentList = list;
      paintMore();
      if (!list.length) grid.appendChild(el('p', 'state', t('search.none')));
    }

    var filters = [
      { id: 'all', label: t('browse.all') },
      { id: 'kids', label: t('browse.kids') },
      { id: 'adults', label: t('browse.adults') }
    ];
    Object.keys(GENRE_LABELS).forEach(function (g) { filters.push({ id: g, label: genreLabel(g) }); });
    chips.innerHTML = '';
    filters.forEach(function (f) {
      var c = el('button', 'chip', f.label);
      c.type = 'button';
      if (f.id === 'all') c.classList.add('is-active');
      c.addEventListener('click', function () {
        current = f.id;
        chips.querySelectorAll('.chip').forEach(function (x) { x.classList.remove('is-active'); });
        c.classList.add('is-active');
        paint(current);
      });
      chips.appendChild(c);
    });
    wrap.appendChild(chips);
    wrap.appendChild(grid);
    wrap.appendChild(moreBtn);
    paint('all');
    main.appendChild(wrap);
  }

  /* ---------- animation ---------- */
  function renderAnimation(main) {
    main.innerHTML = '';
    var wrap = el('section', 'page');
    var head = el('div', 'results-head');
    head.appendChild(el('h1', 'results-title', t('anim.title')));
    var count = el('p', 'results-count');
    head.appendChild(count);
    wrap.appendChild(head);
    wrap.appendChild(el('p', 'section-note', t('anim.note')));
    var grid = el('div', 'grid');
    wrap.appendChild(grid);
    main.appendChild(wrap);
    grid.appendChild(el('p', 'state', t('common.loading')));

    fetch('videos.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (data) {
      var list = Object.keys(data.videos || {}).map(function (k) { return data.videos[k]; });
      count.textContent = t('search.count', { n: list.length });
      grid.innerHTML = '';
      list.forEach(function (v) {
        var a = el('a', 'card');
        a.href = 'video.html?id=' + encodeURIComponent(v.id);
        var art = el('div', 'card-art');
        var badge = el('span', 'card-badge');
        badge.textContent = '▶';
        art.appendChild(badge);
        var img = document.createElement('img');
        img.loading = 'lazy';
        img.alt = '';
        img.src = v.cover;
        img.addEventListener('error', function () { img.remove(); art.appendChild(fallbackArt(v)); });
        art.appendChild(img);
        a.appendChild(art);
        a.appendChild(el('div', 'card-title', v.title));
        a.appendChild(el('div', 'card-sub', v.author || ''));
        grid.appendChild(a);
      });
      if (!list.length) grid.appendChild(el('p', 'state', t('search.none')));
    }).catch(function () {
      grid.innerHTML = '';
      grid.appendChild(el('p', 'state is-error', t('common.error')));
    });
  }

  /* ---------- search ---------- */
  function localSearch(q) {
    var needle = q.toLowerCase().trim();
    if (!needle) return [];
    var words = needle.split(/\s+/);
    var out = [];
    Object.keys(state.books).forEach(function (id) {
      var b = state.books[id];
      if (b.hidden) return;
      var hay = (b.title + ' ' + (b.titleAr || '') + ' ' + (b.author || '') + ' ' + (b.genres || []).join(' ')).toLowerCase();
      var score = 0;
      if (hay.indexOf(needle) === 0) score += 60;
      if (hay.indexOf(needle) > 0) score += 35;
      words.forEach(function (w) { if (hay.indexOf(w) >= 0) score += 12; });
      if (score > 0) out.push({ b: b, s: score + (isReadable(b) ? 6 : 0) });
    });
    out.sort(function (x, y) { return y.s - x.s; });
    return out.map(function (o) { return o.b; });
  }

  function olBook(doc) {
    var id = 'ol' + String(doc.key || '').replace('/works/', '');
    var existing = state.books[id];
    if (existing) return existing;
    return {
      id: id,
      src: 'o',
      key: doc.key,
      title: doc.title || '',
      author: (doc.author_name && doc.author_name[0]) || '',
      year: doc.first_publish_year || null,
      cover: doc.cover_i ? 'https://covers.openlibrary.org/b/id/' + doc.cover_i + '-L.jpg' : '',
      first: (doc.first_sentence && (Array.isArray(doc.first_sentence) ? doc.first_sentence[0] : doc.first_sentence)) || '',
      access: doc.ebook_access || 'unknown',
      ol: OL + (doc.key || '')
    };
  }

  function liveSearch(q) {
    var url = OL + '/search.json?limit=40&fields=key,title,author_name,first_publish_year,cover_i,ebook_access,first_sentence,language&q=' + encodeURIComponent(q);
    return fetch(url, { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (d) {
      return (d.docs || []).map(olBook);
    });
  }

  function renderSearch(main, q) {
    main.innerHTML = '';
    var wrap = el('section', 'results');
    var head = el('div', 'results-head');
    head.appendChild(el('h1', 'results-title', q ? t('search.for', { q: q }) : t('search.title')));
    var count = el('p', 'results-count');
    head.appendChild(count);
    wrap.appendChild(head);

    var grid = el('div', 'grid');
    wrap.appendChild(grid);

    var liveHead = el('div', 'results-head');
    liveHead.style.marginTop = '34px';
    var liveTag = el('span', 'live-tag');
    liveTag.innerHTML = '<i></i>';
    liveTag.appendChild(document.createTextNode(t('search.live')));
    liveHead.appendChild(liveTag);
    var liveCount = el('p', 'results-count');
    liveHead.appendChild(liveCount);
    var liveGrid = el('div', 'grid');
    var note = el('p', 'section-note', t('search.liveNote'));
    main.appendChild(wrap);

    if (!q) {
      grid.appendChild(el('p', 'state', t('search.none')));
      return;
    }

    var local = localSearch(q);
    count.textContent = local.length === 1 ? t('search.countOne') : t('search.count', { n: local.length });
    if (!local.length) grid.appendChild(el('p', 'state', t('search.loading')));
    local.slice(0, 60).forEach(function (b) { grid.appendChild(card(b)); });

    var seq = ++state.searchSeq;
    wrap.appendChild(liveHead);
    wrap.appendChild(liveGrid);
    wrap.appendChild(note);
    liveGrid.appendChild(el('p', 'state', t('search.loading')));

    liveSearch(q).then(function (books) {
      if (seq !== state.searchSeq) return;
      var seen = {};
      local.forEach(function (b) { seen[b.id] = 1; });
      var extra = books.filter(function (b) { if (seen[b.id]) return false; seen[b.id] = 1; return true; });
      liveGrid.innerHTML = '';
      extra.slice(0, 40).forEach(function (b) { liveGrid.appendChild(card(b)); });
      liveCount.textContent = extra.length ? t('search.count', { n: extra.length }) : '';
      if (!extra.length) liveGrid.appendChild(el('p', 'state', t('search.none')));
    }).catch(function () {
      if (seq !== state.searchSeq) return;
      liveGrid.innerHTML = '';
      liveGrid.appendChild(el('p', 'state is-error', t('search.error')));
    });
  }

  /* ---------- detail ---------- */
  function fetchDescription(b) {
    if (descCache[b.id] !== undefined) return Promise.resolve(descCache[b.id]);
    var chain = Promise.resolve('');
    if (b.ol) {
      var key = b.ol.indexOf('/works/') === 0 ? b.ol : String(b.ol).replace(OL, '');
      chain = fetch(OL + key + '.json', { cache: 'force-cache' })
        .then(function (r) { return r.json(); })
        .then(function (w) {
          var d = w && w.description;
          var text = typeof d === 'string' ? d : d && d.value ? d.value : '';
          return text;
        }).catch(function () { return ''; });
    }
    return chain.then(function (text) {
      if (text && text.length > 40) return text;
      var q = encodeURIComponent((b.title || '').replace(/\s*[;:].*$/, '') + ' ' + (b.author || ''));
      var host = /[\u0600-\u06FF]/.test(b.title || '') ? 'https://ar.wikipedia.org/w/api.php' : WIKI;
      return fetch(host + '?action=query&format=json&origin=*&prop=extracts&exintro=1&explaintext=1&redirects=1&generator=search&gsrsearch=' + q + '&gsrlimit=1', { cache: 'force-cache' })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var pages = d && d.query && d.query.pages;
          if (!pages) return '';
          var page = Object.values(pages)[0];
          return (page && page.extract) || '';
        }).catch(function () { return ''; });
    }).then(function (text) {
      var cleanText = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 1400);
      descCache[b.id] = cleanText;
      return cleanText;
    });
  }

  function renderDetail(main, id) {
    main.innerHTML = '';
    var local = null;
    for (var i = 0; i < state.library.length; i++) if (state.library[i].id === id) local = state.library[i];
    if (local) return renderLocalDetail(main, local);

    var b = state.books[id];
    if (!b) {
      var miss = el('section', 'page');
      miss.appendChild(el('p', 'state is-error', t('search.none')));
      miss.appendChild(linkBtn('btn btn-ghost', '#/', t('detail.back')));
      main.appendChild(miss);
      return;
    }

    var wrap = el('div', 'detail');
    var sec = el('section', 'detail-hero');
    var bg = el('div', 'hero-bg');
    var cover = coverFor(b);
    if (cover) bg.style.backgroundImage = 'url("' + cover.replace(/"/g, '%22') + '")';
    sec.appendChild(bg);

    var inner = el('div', 'detail-inner');
    if (cover) {
      var img = document.createElement('img');
      img.className = 'detail-cover';
      img.src = cover;
      img.alt = '';
      inner.appendChild(img);
    }
    var copy = el('div', 'detail-copy');
    var back = linkBtn('btn btn-quiet btn-small', '#/', t('detail.back'));
    back.style.marginBottom = '14px';
    copy.appendChild(back);
    copy.appendChild(el('h1', null, I.field(b, 'title')));
    var sub = el('div', 'detail-sub');
    var bits = [];
    if (b.author) bits.push(b.author);
    if (b.year) bits.push(String(b.year));
    sub.textContent = bits.join(' · ');
    copy.appendChild(sub);

    var avail = el('div', 'avail');
    if (isReadable(b)) { avail.className = 'avail is-free'; avail.textContent = t('avail.free'); }
    else if (b.access === 'borrowable') { avail.className = 'avail is-borrow'; avail.textContent = t('avail.borrow'); }
    else { avail.className = 'avail'; avail.textContent = t('avail.info'); }
    avail.style.marginTop = '12px';
    copy.appendChild(avail);

    var chips = el('div', 'chips');
    (b.genres || []).forEach(function (g) { chips.appendChild(el('span', 'chip', genreLabel(g))); });
    if (chips.children.length) copy.appendChild(chips);

    var desc = el('p', 'desc');
    var stored = I.field(b, 'desc') || b.first || '';
    var known = stored.length > 160 ? stored : '';
    if (known) desc.textContent = known;
    else { desc.className = 'desc is-loading'; desc.textContent = t('detail.loading'); }
    copy.appendChild(desc);

    var actions = el('div', 'detail-actions');
    var archiveUrl = b.details || ('https://archive.org/details/' + (b.ident || b.id));
    if (isReadable(b)) {
      actions.appendChild(linkBtn('btn btn-accent', 'reader.html?id=' + encodeURIComponent(b.id), t('detail.read'), iconPlay()));
      actions.appendChild(linkBtn('btn btn-quiet', archiveUrl, t('detail.ia')));
    } else {
      if (b.ol) actions.appendChild(linkBtn('btn btn-accent', b.ol, b.access === 'borrowable' ? t('detail.borrow') : t('detail.ol')));
      if (b.src === 'ia') actions.appendChild(linkBtn(b.ol ? 'btn btn-quiet' : 'btn btn-accent', archiveUrl, t('detail.ia')));
      /* Metadata-only comic: say why there is no reader on this page. */
      if (b.comic) copy.appendChild(el('p', 'desc meta-only', t('detail.metaOnly')));
    }
    copy.appendChild(actions);
    /* Comics: confirm against the item's own metadata before leaving it at
       metadata-only, so a public-domain item still opens. */
    if (b.comic && !isReadable(b)) {
      verifyComic(b).then(function (ok) {
        if (!ok) return;
        var note = copy.querySelector('.meta-only');
        if (note && note.parentNode) note.parentNode.removeChild(note);
        avail.className = 'avail is-free';
        avail.textContent = t('avail.free');
        actions.insertBefore(linkBtn('btn btn-accent', 'reader.html?id=' + encodeURIComponent(b.id), t('detail.read'), iconPlay()), actions.firstChild);
      });
    }
    inner.appendChild(copy);
    sec.appendChild(inner);
    wrap.appendChild(sec);
    main.appendChild(wrap);

    if (!known) {
      fetchDescription(b).then(function (text) {
        desc.classList.remove('is-loading');
        desc.textContent = text || t('detail.nodesc');
      });
    }
  }

  function renderLocalDetail(main, b) {
    var wrap = el('div', 'detail');
    var sec = el('section', 'detail-hero');
    var bg = el('div', 'hero-bg');
    if (b.cover) bg.style.backgroundImage = 'url("' + b.cover + '")';
    sec.appendChild(bg);
    var inner = el('div', 'detail-inner');
    if (b.cover) {
      var img = document.createElement('img');
      img.className = 'detail-cover';
      img.src = b.cover;
      img.alt = '';
      inner.appendChild(img);
    }
    var copy = el('div', 'detail-copy');
    var back = linkBtn('btn btn-quiet btn-small', '#/', t('detail.back'));
    back.style.marginBottom = '14px';
    copy.appendChild(back);
    copy.appendChild(el('h1', null, b.title));
    copy.appendChild(el('div', 'detail-sub', b.author || ''));
    var avail = el('div', 'avail is-borrow', (b.format || '').toUpperCase() + ' · ' + L.fmtSize(b.size));
    avail.style.marginTop = '12px';
    copy.appendChild(avail);
    copy.appendChild(el('p', 'desc', t('detail.mineNote')));
    var actions = el('div', 'detail-actions');
    actions.appendChild(linkBtn('btn btn-accent', 'reader.html?id=' + encodeURIComponent(b.id), t('detail.read'), iconPlay()));
    var rm = el('button', 'btn btn-danger', t('detail.remove'));
    rm.type = 'button';
    rm.addEventListener('click', function () {
      if (!confirm(t('detail.confirmRemove'))) return;
      L.remove(b.id).then(function () { location.hash = '#/'; location.reload(); });
    });
    actions.appendChild(rm);
    copy.appendChild(actions);
    inner.appendChild(copy);
    sec.appendChild(inner);
    wrap.appendChild(sec);
    main.appendChild(wrap);
  }

  /* ---------- router ---------- */
  function parseHash() {
    var h = location.hash.replace(/^#/, '');
    if (!h || h === '/') return { view: 'home' };
    if (h.indexOf('/book/') === 0) return { view: 'book', id: decodeURIComponent(h.slice(6)) };
    if (h.indexOf('/search') === 0) {
      var q = '';
      var idx = h.indexOf('?');
      if (idx >= 0) q = new URLSearchParams(h.slice(idx + 1)).get('q') || '';
      return { view: 'search', q: q };
    }
    if (h.indexOf('/browse') === 0) return { view: 'browse' };
    if (h.indexOf('/english') === 0) return { view: 'browse', lang: 'en' };
    if (h.indexOf('/comics') === 0) return { view: 'browse', comics: true };
    if (h.indexOf('/animation') === 0) return { view: 'animation' };
    return { view: 'home' };
  }

  function render() {
    var main = $('#main');
    if (!main) return;
    if (!state.ready) { main.innerHTML = '<div class="state">' + t('common.loading') + '</div>'; return; }
    var route = parseHash();
    var input = $('#search-input');
    if (input && route.view === 'search') input.value = route.q || '';
    document.querySelectorAll('.nav a').forEach(function (a) {
      a.classList.toggle('is-active', a.getAttribute('href') === '#/' + (route.view === 'home' ? '' : route.view));
    });
    window.scrollTo({ top: 0 });
    if (route.view === 'book') renderDetail(main, route.id);
    else if (route.view === 'search') renderSearch(main, route.q);
    else if (route.view === 'browse') renderBrowse(main, route);
    else if (route.view === 'animation') renderAnimation(main);
    else renderHome(main);
    I.apply(main);
  }

  /* ---------- wiring ---------- */
  function wire() {
    var form = $('#search-form');
    var input = $('#search-input');
    var clear = $('#search-clear');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var q = (input.value || '').trim();
        if (q) location.hash = '#/search?q=' + encodeURIComponent(q);
        else location.hash = '#/';
      });
    }
    if (input) {
      input.addEventListener('input', function () {
        if (clear) clear.hidden = !input.value;
      });
    }
    if (clear) {
      clear.addEventListener('click', function () {
        input.value = '';
        clear.hidden = true;
        input.focus();
        if (parseHash().view === 'search') location.hash = '#/';
      });
    }
    document.querySelectorAll('.lang-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        I.setLang(b.getAttribute('data-lang'));
        render();
      });
    });
    var themeBtn = $('#theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        var light = document.documentElement.getAttribute('data-theme') === 'light';
        if (light) document.documentElement.removeAttribute('data-theme');
        else document.documentElement.setAttribute('data-theme', 'light');
        try { localStorage.setItem('rsm4u.theme', light ? 'dark' : 'light'); } catch (e) {}
      });
    }
    window.addEventListener('hashchange', render);
    document.addEventListener('rsm4u:lang', function () { /* render() handles it */ });
  }

  function boot() {
    I.setLang(I.getLang(), { apply: true });
    wire();
    loadAll().then(render).catch(function (err) {
      console.error(err);
      var main = $('#main');
      if (main) main.innerHTML = '<div class="state is-error">' + t('common.error') + '</div>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
