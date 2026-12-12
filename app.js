/* RSM4U — catalogue app.

   The catalogue is 100,000 books, so nothing is downloaded up front. The
   manifest lists the shelves and their counts; a shelf page fetches the shard
   it needs (2,000 records), a search fetches the index file for the letters it
   is looking for, and a book page resolves the identifier through a small
   id index. Data layout lives in catalog.js, which the importer shares. */
(function () {
  'use strict';

  var I = window.RSMi18n;
  var C = window.RSMcat;
  var L = window.RSM4Ulib;
  var gate = window.RSMrights;
  var t = function (k, v) { return I.t(k, v); };
  var OL = 'https://openlibrary.org';
  var WIKI = 'https://en.wikipedia.org/w/api.php';

  var state = {
    manifest: null,
    library: [],
    overrides: {},
    ready: false,
    shards: {},
    shardReq: {},
    idx: {},
    idxReq: {},
    books: {},
    searchSeq: 0
  };

  var descCache = {};

  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function pad4(n) { var s = String(n); while (s.length < 4) s = '0' + s; return s; }
  function shardPath(n) { return 'data/s/' + pad4(n) + '.json'; }

  /* ---------- data ---------- */
  function fetchJson(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
      return r.json();
    });
  }

  function applyOverride(b) {
    var o = state.overrides[b.id];
    if (!o) return b;
    if (o.title) b.title = o.title;
    if (o.titleAr) b.titleAr = o.titleAr;
    if (o.desc) b.desc = o.desc;
    if (o.descAr) b.descAr = o.descAr;
    if (o.cover) b.cover = o.cover;
    b.hidden = !!o.hidden;
    return b;
  }

  function loadShard(n) {
    if (state.shards[n]) return Promise.resolve(state.shards[n]);
    if (state.shardReq[n]) return state.shardReq[n];
    var p = fetchJson(shardPath(n)).then(function (rows) {
      rows = rows || [];
      for (var i = 0; i < rows.length; i++) {
        var b = rows[i];
        if (!b || !b.id) continue;
        if (b.title) b.title = cleanTitle(b.title);
        applyOverride(b);
        state.books[b.id] = b;
      }
      state.shards[n] = rows;
      return rows;
    }).catch(function (e) {
      delete state.shardReq[n];
      throw e;
    });
    state.shardReq[n] = p;
    return p;
  }

  function loadIdx(id) {
    var name = C.idxName(id);
    if (state.idx[name]) return Promise.resolve(state.idx[name]);
    if (state.idxReq[name]) return state.idxReq[name];
    var p = fetchJson(name).then(function (m) {
      state.idx[name] = m || {};
      return state.idx[name];
    }).catch(function () {
      state.idx[name] = {};
      return state.idx[name];
    });
    state.idxReq[name] = p;
    return p;
  }

  /* Identifier -> full record, wherever it sits in the catalogue. */
  function resolveBook(id) {
    if (state.books[id]) return Promise.resolve(state.books[id]);
    return loadIdx(id).then(function (map) {
      var abs = map[id];
      if (abs === undefined || abs === null) return null;
      var shard = C.shardIndex(abs);
      return loadShard(shard).then(function (rows) {
        var b = rows[abs - shard * C.SHARD_SIZE];
        return b || null;
      });
    }).catch(function () { return null; });
  }

  function loadAll() {
    return Promise.all([
      fetchJson('data/manifest.json'),
      fetchJson('overrides.json').catch(function () { return { items: [] }; }),
      L ? L.list() : Promise.resolve([])
    ]).then(function (res) {
      state.manifest = res[0];
      (res[1].items || []).forEach(function (o) { state.overrides[o.id] = o; });
      state.library = res[2] || [];
      state.ready = true;
    });
  }

  /* ---------- helpers ---------- */
  function cleanTitle(s) {
    if (!s) return '';
    var t = String(s);
    t = t.replace(/\s*[:|\-–—]\s*Free Download, Borrow, and Streaming.*$/i, '');
    t = t.replace(/\s*[:|\-–—]\s*Internet Archive.*$/i, '');
    t = t.replace(/\bFree Download, Borrow, and Streaming\b/gi, '');
    t = t.replace(/\bInternet Archive\b/gi, '');
    t = t.replace(/\[(?:microform|electronic resource|electronic text|text|sound recording|manuscript|electronic|cd-rom)[^\]]{0,40}\]/gi, '');
    var parts = t.split(/\s+[-–—]\s+/);
    if (parts.length === 2) {
      var a = parts[0].trim(), b = parts[1].trim();
      var al = a.toLowerCase(), bl = b.toLowerCase();
      if (al === bl || al.indexOf(bl) === 0 || bl.indexOf(al) === 0) t = a.length >= b.length ? a : b;
    }
    return t.replace(/\s{2,}/g, ' ').replace(/^[\s:;,.\-–—]+/, '').replace(/[\s:;,.\-–—]+$/, '').trim();
  }

  var GENRE_LABELS = {
    novels: ['Novels', 'روايات'],
    stories: ['Stories', 'قصص'],
    religion: ['Religion', 'كتب دينية'],
    history: ['History', 'تاريخ وحضارة'],
    literature: ['Literature', 'أدب'],
    poetry: ['Poetry', 'شعر'],
    philosophy: ['Philosophy', 'فلسفة وفكر'],
    selfdev: ['Self-development', 'تنمية ذاتية'],
    medicine: ['Medicine & health', 'طب وصحة'],
    science: ['Science', 'علوم'],
    language: ['Language', 'لغة ومعاجم'],
    economy: ['Economy & business', 'اقتصاد وأعمال'],
    politics: ['Politics', 'سياسة'],
    cooking: ['Cooking', 'طبخ'],
    travel: ['Travel & geography', 'رحلات وجغرافيا']
  };
  function genreLabel(g) {
    var row = GENRE_LABELS[g];
    if (!row) return g;
    return I.getLang() === 'ar' ? row[1] : row[0];
  }

  /* Books open in the reader unless the rights gate says otherwise. A search
     hit carries only its readable flag, so it never needs the full record. */
  function isReadable(b) {
    if (!b) return false;
    if (b._lite) return b._rd !== false;
    if (b.src && b.src !== 'ia') return b.src === 'g';
    if (!gate) return !b.comic;
    return gate.allowsReader(b);
  }

  function coverFor(b) {
    if (!b) return '';
    if (b.cover) return b.cover;
    return C.coverUrl(b.ident || b.id);
  }

  /* ---------- cards ---------- */
  var artObserver = null;
  function observeArt(art, b) {
    if (typeof window.IntersectionObserver !== 'function') { paintArt(art, b); return; }
    if (!artObserver) {
      artObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          artObserver.unobserve(en.target);
          paintArt(en.target, en.target.__book);
        });
      }, { rootMargin: '600px 0px' });
    }
    art.__book = b;
    artObserver.observe(art);
  }

  function paintArt(art, b) {
    var cover = coverFor(b);
    var done = false;
    function drawn() {
      if (done) return;
      done = true;
      var old = art.querySelector('img');
      if (old) old.remove();
      if (!art.querySelector('.card-fallback')) art.appendChild(fallbackArt(b));
    }
    if (b.blank) { drawn(); return; }
    if (!cover) { drawn(); return; }
    var img = document.createElement('img');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = '';
    img.addEventListener('load', function () { done = true; });
    img.addEventListener('error', function () { drawn(); });
    img.src = cover;
    art.appendChild(img);
    setTimeout(function () { if (!done && (!img.complete || !img.naturalWidth)) drawn(); }, 9000);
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
      img.src = (L && L.generatedCover) ? L.generatedCover(I.field(b, 'title'), b.author) : '';
      img.alt = '';
      img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover';
      if (img.src) wrap.appendChild(img);
    } catch (e) {}
    wrap.appendChild(el('strong', null, I.field(b, 'title')));
    if (b.author) wrap.appendChild(el('span', null, b.author));
    return wrap;
  }

  function addTile() {
    /* No admin entry point on a public page: adding your own file is done from
       the admin URL directly. */
    var a = el('a', 'card is-add');
    a.href = '#/';
    var art = el('div', 'card-art');
    art.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    art.appendChild(el('p', null, t('mine.add')));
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
    if (opts.more) {
      var more = el('a', 'row-more', opts.moreLabel || t('browse.more'));
      more.href = opts.more;
      head.appendChild(more);
    }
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

  function linkBtn(cls, href, text, iconHtml) {
    var a = el('a', cls);
    a.href = href;
    if (iconHtml) a.innerHTML = iconHtml;
    a.appendChild(document.createTextNode(text));
    return a;
  }
  function iconPlay() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/></svg>';
  }
  function iconInfo() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>';
  }

  /* A shelf sample or a manifest row is a compact triple: title, author, id. */
  function fromTriple(row) {
    return { id: row[2], ident: row[2], src: 'ia', title: row[0], author: row[1] || '' };
  }

  function shelfById(id) {
    var list = (state.manifest && state.manifest.shelves) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function shelfLabel(s) { return !s ? '' : (I.getLang() === 'ar' ? (s.ar || s.en) : (({ 'morocco-law': 'Law', medicine: 'Medicine', literature: 'Literature' })[s.id] || s.en)); }

  /* ---------- home ---------- */
  function renderHome(main) {
    main.innerHTML = '';
    var m = state.manifest;

    var hero = el('section', 'home-hero');
    hero.appendChild(el('div', 'hero-glow'));
    var inner = el('div', 'home-hero-inner');
    inner.appendChild(el('h1', null, t('home.title')));
    inner.appendChild(el('p', 'home-sub', t('home.sub')));

    var form = el('form', 'hero-search');
    form.setAttribute('role', 'search');
    form.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7"></circle><line x1="16.5" y1="16.5" x2="21" y2="21"></line></svg>';
    var input = el('input');
    input.type = 'search';
    input.name = 'q';
    input.id = 'hero-search-input';
    input.placeholder = t('home.searchPlaceholder');
    input.setAttribute('enterkeyhint', 'search');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('aria-label', t('search.label'));
    form.appendChild(input);
    var btn = el('button', 'btn btn-accent', t('home.searchBtn'));
    btn.type = 'submit';
    form.appendChild(btn);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var q = (input.value || '').trim();
      if (q) location.hash = '#/search?q=' + encodeURIComponent(q);
    });
    inner.appendChild(form);

    var stats = el('div', 'hero-stats');
    [
      [t('home.statBooks'), (m.total || 0).toLocaleString(I.getLang() === 'ar' ? 'ar-MA' : 'en-US')],
      [t('home.statShelves'), String((m.shelves || []).length)],
      [t('home.statFree'), t('home.statFreeValue')]
    ].forEach(function (pair) {
      var s = el('div', 'hero-stat');
      s.appendChild(el('strong', null, pair[1]));
      s.appendChild(el('span', null, pair[0]));
      stats.appendChild(s);
    });
    inner.appendChild(stats);
    hero.appendChild(inner);
    main.appendChild(hero);

    var wrap = el('div', 'home-body');

    /* shelf cards with counts and a few covers each */
    var shelfHead = el('div', 'row-head');
    shelfHead.appendChild(el('h2', null, t('home.shelves')));
    var allLink = el('a', 'row-more', t('home.allShelves'));
    allLink.href = '#/browse';
    shelfHead.appendChild(allLink);
    wrap.appendChild(shelfHead);

    var grid = el('div', 'shelf-grid');
    (m.shelves || []).forEach(function (s) {
      var a = el('a', 'shelf-card');
      a.href = '#/shelf/' + encodeURIComponent(s.id);
      var arts = el('div', 'shelf-arts');
      (s.sample || []).slice(0, 3).forEach(function (row) {
        var d = el('div', 'shelf-art');
        var img = document.createElement('img');
        img.loading = 'lazy';
        img.alt = '';
        img.src = C.coverUrl(row[2]);
        img.addEventListener('error', function () { img.remove(); d.classList.add('is-empty'); });
        d.appendChild(img);
        arts.appendChild(d);
      });
      a.appendChild(arts);
      var meta = el('div', 'shelf-meta');
      meta.appendChild(el('strong', null, shelfLabel(s)));
      meta.appendChild(el('span', null, t('home.shelfCount', { n: (s.count || 0).toLocaleString(I.getLang() === 'ar' ? 'ar-MA' : 'en-US') })));
      a.appendChild(meta);
      grid.appendChild(a);
    });
    wrap.appendChild(grid);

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
      wrap.appendChild(mineRow);
    }

    if ((m.newest || []).length) {
      wrap.appendChild(row(t('home.newest'), m.newest.map(fromTriple), { note: t('home.newestNote') }));
    }
    if ((m.popular || []).length) {
      wrap.appendChild(row(t('home.popular'), m.popular.map(fromTriple), { note: t('home.popularNote') }));
    }
    main.appendChild(wrap);
  }

  /* ---------- shelf page ---------- */
  var PAGE = 60;

  /* A line about what each genre actually holds, so its page reads as a
     section of the library rather than a filtered list. */
  var SHELF_LINE = {
    novels: { ar: 'روايات عربية وعالمية كاملة، من كلاسيكيات نجيب محفوظ إلى سلاسل الجيب.', en: 'Full Arabic and world novels, from Naguib Mahfouz to pocket series.' },
    stories: { ar: 'قصص قصيرة ومجموعات تكفي لجلسة قراءة واحدة.', en: 'Short stories and collections that fit one sitting.' },
    literature: { ar: 'أدب عربي وعالمي: مقالات ودراسات ونصوص نقدية.', en: 'Arabic and world literature: essays, studies and criticism.' },
    poetry: { ar: 'دواوين شعرية من الجاهلي إلى الحديث.', en: 'Poetry collections from the classical to the modern.' },
    comics: { ar: 'مانجا وكوميكس وروايات مصورة، تُقرأ عموديًا أو صفحة بصفحة.', en: 'Manga, comics and graphic novels, read vertically or page by page.' },
    kids: { ar: 'كتب أطفال ومقررات مدرسية مصورة.', en: 'Children’s books and illustrated school material.' },
    religion: { ar: 'مصاحف وكتب دينية وعلوم قرآنية، للمطالعة والبحث.', en: 'Qurans, religious works and Qur’anic sciences for reading and reference.' },
    history: { ar: 'تاريخ وحضارة وسير أعلام.', en: 'History, civilisation and biographies.' },
    philosophy: { ar: 'فلسفة وفكر ونصوص أصلية ومترجمة.', en: 'Philosophy, thought, and original and translated texts.' },
    selfdev: { ar: 'تنمية ذاتية وعلم نفس عملي.', en: 'Self-development and practical psychology.' },
    medicine: { ar: 'طب وصحة ومراجع طبية.', en: 'Medicine, health and medical references.' },
    science: { ar: 'علوم ورياضيات وكتب معرفية مبسطة ومتخصصة.', en: 'Science, mathematics and knowledge books.' },
    language: { ar: 'معاجم وكتب لغة ونحو.', en: 'Dictionaries, language and grammar.' },
    economy: { ar: 'اقتصاد وأعمال وإدارة.', en: 'Economics, business and management.' },
    politics: { ar: 'سياسة وفكر سياسي.', en: 'Politics and political thought.' },
    travel: { ar: 'رحلات وجغرافيا ووصف البلدان.', en: 'Travel, geography and descriptions of places.' },
    cooking: { ar: 'كتب طبخ ومطبخ عربي وعالمي.', en: 'Cookbooks, Arabic and international.' },
    general: { ar: 'كتب عامة متنوعة لا تنتمي لقسم واحد.', en: 'General books that fit no single section.' },
    'en-all': { ar: 'كتب بالإنجليزية، من الكلاسيكيات إلى الحديث.', en: 'Books in English, from classics to recent titles.' },
    'morocco-law': { ar: 'نصوص قانونية مغربية رسمية للقراءة والبحث.', en: 'Official Moroccan legal texts for reading and research.' },
    'curated-world': { ar: 'كلاسيكيات عالمية مترجمة، من دوستويفسكي إلى همنغواي.', en: 'Translated world classics, from Dostoevsky to Hemingway.' },
    'curated-arabic': { ar: 'أعمدة الرواية العربية في القرن العشرين.', en: 'The pillars of the twentieth-century Arabic novel.' },
    'curated-nobel': { ar: 'أعمال نال أصحابها جائزة نوبل في الأدب.', en: 'Works by Nobel laureates in literature.' },
    'curated-booker': { ar: 'روايات نالت جائزة بوكر.', en: 'Booker-winning novels.' },
    'curated-film': { ar: 'حكايات قُرئت أولاً ثم شوهدت على الشاشة.', en: 'Stories read first, then seen on screen.' }
  };

  function shelfLine(id) {
    var row = SHELF_LINE[id];
    if (!row) return '';
    return I.getLang() === 'ar' ? row.ar : row.en;
  }

  function renderShelf(main, id) {
    main.innerHTML = '';
    var s = shelfById(id);
    if (!s) {
      main.appendChild(el('p', 'state is-error', t('search.none')));
      return;
    }
    var wrap = el('section', 'page');
    var head = el('div', 'results-head');
    head.appendChild(el('h1', 'results-title', shelfLabel(s)));
    var line = shelfLine(id);
    if (line) head.appendChild(el('p', 'shelf-line', line));
    head.appendChild(el('p', 'results-count', t('search.count', { n: (s.count || 0).toLocaleString(I.getLang() === 'ar' ? 'ar-MA' : 'en-US') })));
    wrap.appendChild(head);
    var grid = el('div', 'grid');
    wrap.appendChild(grid);
    var moreBtn = el('button', 'btn btn-ghost btn-small', t('browse.more'));
    moreBtn.type = 'button';
    moreBtn.style.margin = '22px auto 0';
    moreBtn.hidden = true;
    wrap.appendChild(moreBtn);
    main.appendChild(wrap);

    var shown = 0;
    var loading = false;
    function paint() {
      if (loading || shown >= (s.count || 0)) return;
      loading = true;
      moreBtn.disabled = true;
      loadRange(s, shown, PAGE).then(function (rows) {
        rows.forEach(function (b) { grid.appendChild(card(b)); });
        shown += rows.length;
        loading = false;
        moreBtn.disabled = false;
        moreBtn.hidden = shown >= (s.count || 0);
        if (!rows.length) moreBtn.hidden = true;
        if (!shown && !rows.length) grid.appendChild(el('p', 'state', t('search.none')));
      }).catch(function () {
        loading = false;
        moreBtn.disabled = false;
        grid.appendChild(el('p', 'state is-error', t('common.error')));
      });
    }
    moreBtn.addEventListener('click', paint);
    paint();
    if (typeof window.IntersectionObserver === 'function') {
      var io = new window.IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting && !moreBtn.hidden) paint();
      }, { rootMargin: '600px' });
      io.observe(moreBtn);
    }
  }

  /* A shelf is a list of ranges over the global shards. */
  function loadRange(s, start, count) {
    var jobs = [];
    var seen = 0;
    var ranges = s.ranges || [];
    for (var i = 0; i < ranges.length && seen < start + count; i++) {
      var r = ranges[i];
      if (seen + r[2] <= start) { seen += r[2]; continue; }
      var skip = Math.max(0, start - seen);
      var take = Math.min(r[2] - skip, start + count - seen - skip);
      if (take > 0) {
        (function (r, skip, take) {
          jobs.push(loadShard(r[0]).then(function (rows) {
            return rows.slice(r[1] + skip, r[1] + skip + take);
          }));
        })(r, skip, take);
      }
      seen += r[2];
    }
    return Promise.all(jobs).then(function (parts) {
      var out = [];
      parts.forEach(function (p) { out = out.concat(p); });
      return out.filter(function (b) { return b && !b.hidden; });
    });
  }

  /* ---------- browse: every shelf ---------- */
  function renderBrowse(main) {
    main.innerHTML = '';
    var wrap = el('section', 'page');
    var head = el('div', 'results-head');
    head.appendChild(el('h1', 'results-title', t('nav.browse')));
    head.appendChild(el('p', 'results-count', t('search.count', { n: (state.manifest.total || 0).toLocaleString(I.getLang() === 'ar' ? 'ar-MA' : 'en-US') })));
    wrap.appendChild(head);
    var grid = el('div', 'shelf-grid');
    var browseShelves = (state.manifest.shelves || []).slice();
    var audioAt = browseShelves.findIndex(function (sh) { return sh.id === 'audio'; });
    if (audioAt > 0) browseShelves.unshift(browseShelves.splice(audioAt, 1)[0]);
    browseShelves.forEach(function (s) {
      var a = el('a', 'shelf-card');
      a.href = '#/shelf/' + encodeURIComponent(s.id);
      var arts = el('div', 'shelf-arts');
      (s.sample || []).slice(0, 3).forEach(function (row) {
        var d = el('div', 'shelf-art');
        var img = document.createElement('img');
        img.loading = 'lazy';
        img.alt = '';
        img.src = C.coverUrl(row[2]);
        img.addEventListener('error', function () { img.remove(); d.classList.add('is-empty'); });
        d.appendChild(img);
        arts.appendChild(d);
      });
      a.appendChild(arts);
      var meta = el('div', 'shelf-meta');
      meta.appendChild(el('strong', null, shelfLabel(s)));
      meta.appendChild(el('span', null, t('home.shelfCount', { n: (s.count || 0).toLocaleString(I.getLang() === 'ar' ? 'ar-MA' : 'en-US') })));
      a.appendChild(meta);
      grid.appendChild(a);
    });
    wrap.appendChild(grid);
    main.appendChild(wrap);
  }

  /* ---------- search ---------- */
  function doSearch(q) {
    var buckets = C.bucketsFor(q, 4);
    var files = buckets.map(function (b) { return C.qName(b); });
    files.push('data/q/top.json');
    var authorFiles = buckets.slice(0, 2).map(function (b) { return 'data/qa/' + b + '.json'; });
    var jobs = files.map(function (f) { return fetchJson(f).catch(function () { return []; }); })
      .concat(authorFiles.map(function (f) { return fetchJson(f).catch(function () { return {}; }); }));
    return Promise.all(jobs).then(function (res) {
      var titleFiles = res.slice(0, files.length);
      var authorMaps = res.slice(files.length);
      var hits = C.search(q, titleFiles);
      var needle = C.norm(q);
      var ids = [];
      authorMaps.forEach(function (obj) {
        Object.keys(obj || {}).forEach(function (author) {
          if (C.norm(author).indexOf(needle) < 0) return;
          (obj[author] || []).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
        });
      });
      if (!ids.length) return hits;
      var known = {};
      hits.forEach(function (e) { known[e[2]] = 1; });
      var extra = ids.filter(function (id) { return !known[id]; }).slice(0, 30);
      return Promise.all(extra.map(function (id) {
        return resolveBook(id).then(function (b) {
          return b ? [String(b.title || '').slice(0, 60), String(b.author || '').slice(0, 28), b.id, isReadable(b) ? 1 : 0] : null;
        });
      })).then(function (rows) {
        return rows.filter(Boolean).concat(hits);
      });
    });
  }

  function olBook(doc) {
    return {
      id: 'ol' + String(doc.key || '').replace('/works/', ''),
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
    var count = el('p', 'results-count', q ? t('search.loading') : '');
    head.appendChild(count);
    wrap.appendChild(head);
    var grid = el('div', 'grid');
    wrap.appendChild(grid);
    main.appendChild(wrap);
    if (!q) { grid.appendChild(el('p', 'state', t('search.none'))); return; }

    var seq = ++state.searchSeq;
    doSearch(q).then(function (hits) {
      if (seq !== state.searchSeq) return;
      count.textContent = hits.length === 1 ? t('search.countOne') : t('search.count', { n: hits.length.toLocaleString(I.getLang() === 'ar' ? 'ar-MA' : 'en-US') });
      if (!hits.length) grid.appendChild(el('p', 'state', t('search.none')));
      hits.slice(0, 60).forEach(function (e) {
        grid.appendChild(card({ id: e[2], ident: e[2], title: e[0], author: e[1], _lite: true, _rd: e[3] !== 0 }));
      });
    }).catch(function () {
      if (seq !== state.searchSeq) return;
      count.textContent = '';
      grid.appendChild(el('p', 'state is-error', t('common.error')));
    });

    /* Open Library: a live second opinion, so a book we do not carry yet is
       still findable, with its details and where to read it. */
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
    wrap.appendChild(liveHead);
    wrap.appendChild(liveGrid);
    wrap.appendChild(note);
    liveGrid.appendChild(el('p', 'state', t('search.loading')));
    liveSearch(q).then(function (books) {
      if (seq !== state.searchSeq) return;
      liveGrid.innerHTML = '';
      books.slice(0, 40).forEach(function (b) { liveGrid.appendChild(card(b)); });
      liveCount.textContent = books.length ? t('search.count', { n: books.length }) : '';
      if (!books.length) liveGrid.appendChild(el('p', 'state', t('search.none')));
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
          return typeof d === 'string' ? d : d && d.value ? d.value : '';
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
      var clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 1400);
      descCache[b.id] = clean;
      return clean;
    });
  }

  function renderDetail(main, id) {
    main.innerHTML = '';
    var local = null;
    for (var i = 0; i < state.library.length; i++) if (state.library[i].id === id) local = state.library[i];
    if (local) return renderLocalDetail(main, local);

    main.appendChild(el('div', 'state', t('common.loading')));
    resolveBook(id).then(function (b) {
      main.innerHTML = '';
      if (!b || b.hidden) {
        var miss = el('section', 'page');
        miss.appendChild(el('p', 'state is-error', t('search.none')));
        miss.appendChild(linkBtn('btn btn-ghost', '#/', t('detail.back')));
        main.appendChild(miss);
        return;
      }
      paintDetail(main, b);
    }).catch(function () {
      main.innerHTML = '';
      main.appendChild(el('p', 'state is-error', t('common.error')));
    });
  }

  function paintDetail(main, b) {
    var wrap = el('div', 'detail');
    var sec = el('section', 'detail-hero');
    var bg = el('div', 'hero-bg');
    bg.style.backgroundImage = 'url("' + C.pageZeroUrl(b.ident || b.id) + '")';
    sec.appendChild(bg);

    var inner = el('div', 'detail-inner');
    var art = el('div', 'detail-art');
    var img = document.createElement('img');
    img.className = 'detail-cover';
    img.alt = '';
    img.src = C.pageZeroUrl(b.ident || b.id);
    img.addEventListener('error', function () {
      if (img.dataset.retry) { img.remove(); art.appendChild(fallbackArt(b)); return; }
      img.dataset.retry = '1';
      img.src = C.coverUrl(b.ident || b.id);
    });
    art.appendChild(img);
    inner.appendChild(art);

    var copy = el('div', 'detail-copy');
    var back = linkBtn('btn btn-quiet btn-small', '#/', t('detail.back'));
    back.style.marginBottom = '14px';
    copy.appendChild(back);
    copy.appendChild(el('h1', null, I.field(b, 'title')));
    var sub = el('div', 'detail-sub');
    var bits = [];
    if (b.author) bits.push(b.author);
    if (b.year) bits.push(String(b.year));
    if (b.pages) bits.push(t('detail.pages', { n: b.pages }));
    sub.textContent = bits.join(' · ');
    copy.appendChild(sub);

    var avail = el('div', 'avail');
    if (isReadable(b)) { avail.className = 'avail is-free'; avail.textContent = t('avail.free'); }
    else { avail.className = 'avail'; avail.textContent = t('avail.info'); }
    avail.style.marginTop = '12px';
    copy.appendChild(avail);

    var chips = el('div', 'chips');
    (b.genres || []).forEach(function (g) { chips.appendChild(el('span', 'chip', genreLabel(g))); });
    if (b.kids) chips.appendChild(el('span', 'chip', I.getLang() === 'ar' ? 'أطفال' : 'Children'));
    if (chips.children.length) copy.appendChild(chips);

    var desc = el('p', 'desc');
    var stored = I.field(b, 'desc') || b.first || '';
    var known = stored.length > 160 ? stored : '';
    if (known) desc.textContent = known;
    else { desc.className = 'desc is-loading'; desc.textContent = t('detail.loading'); }
    copy.appendChild(desc);

    var actions = el('div', 'detail-actions');
    if (isReadable(b)) {
      actions.appendChild(linkBtn('btn btn-accent', 'reader.html?id=' + encodeURIComponent(b.id), t('detail.read'), iconPlay()));
    } else if (b.comic) copy.appendChild(el('p', 'desc meta-only', t('detail.metaOnly')));
    copy.appendChild(actions);
    var source = linkBtn('nf-source', b.details || ('https://archive.org/details/' + encodeURIComponent(b.ident || b.id)), t('reader.iaPage'));
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    copy.appendChild(source);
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

  /* ---------- router ---------- */
  function parseHash() {
    var h = location.hash.replace(/^#/, '');
    if (!h || h === '/') return { view: 'home' };
    if (h.indexOf('/book/') === 0) return { view: 'book', id: decodeURIComponent(h.slice(6)) };
    if (h.indexOf('/shelf/') === 0) return { view: 'shelf', id: decodeURIComponent(h.slice(7)) };
    if (h.indexOf('/search') === 0) {
      var q = '';
      var idx = h.indexOf('?');
      if (idx >= 0) q = new URLSearchParams(h.slice(idx + 1)).get('q') || '';
      return { view: 'search', q: q };
    }
    if (h.indexOf('/browse') === 0) return { view: 'browse' };
    if (h.indexOf('/english') === 0) return { view: 'shelf', id: 'en-all' };
    if (h.indexOf('/comics') === 0) return { view: 'shelf', id: 'comics' };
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
      var target = a.getAttribute('href');
      var on = target === '#/' + (route.view === 'home' ? '' : route.view);
      if (route.view === 'shelf' && (target === '#/' + route.id || target === '#/shelf/' + route.id)) on = true;
      a.classList.toggle('is-active', on);
    });
    window.scrollTo({ top: 0 });
    /* The Netflix-style layer takes the home, title and search views when it
       is loaded. If it throws, take() returns false and this file paints the
       view exactly as it did before. */
    if (window.RSMnf && window.RSMnf.take && window.RSMnf.take(route, main)) {
      I.apply(main);
      return;
    }
    if (route.view === 'book') renderDetail(main, route.id);
    else if (route.view === 'search') renderSearch(main, route.q);
    else if (route.view === 'shelf') renderShelf(main, route.id);
    else if (route.view === 'browse') renderBrowse(main);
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
      input.addEventListener('input', function () { if (clear) clear.hidden = !input.value; });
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
  }

  function boot() {
    I.setLang(I.getLang(), { apply: true });
    wire();
    loadAll().then(render).catch(function (err) {
      console.error(err);
      var main = $('#main');
      if (main) main.innerHTML = '<div class="state is-error">' + t('home.noData') + '</div>';
    });
  }

  /* Shared with nf.js: the shard loader, the search index, the card and the
     description fetcher live here so both layers read the catalogue the same
     way and nothing is downloaded twice. */
  window.RSMapp = {
    state: state,
    loadShard: loadShard,
    loadRange: loadRange,
    resolveBook: resolveBook,
    card: card,
    row: row,
    fromTriple: fromTriple,
    isReadable: isReadable,
    coverFor: coverFor,
    shelfById: shelfById,
    shelfLabel: shelfLabel,
    genreLabel: genreLabel,
    fetchDescription: fetchDescription,
    doSearch: doSearch,
    cleanTitle: cleanTitle,
    fallbackArt: fallbackArt,
    render: render
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
