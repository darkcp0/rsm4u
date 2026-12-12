/* RSM4U — the Netflix-style layer.

   Loaded after app.js. app.js keeps the router, the shard loader, the search
   index and the shelf pages; this file adds the new homepage (hero + rows),
   the title page, the filtered search, cover previews, the local profile with
   My List and reading history, reading stats, sharing and the PWA install.

   Everything is wrapped so a failure here never takes the site down: if a
   render throws, `take()` returns false and app.js paints its own view. */
(function () {
  'use strict';

  var I = window.RSMi18n, C = window.RSMcat, L = window.RSM4Ulib, A = window.RSMapp;
  var root = document.documentElement;

  /* ---------- text ---------- */
  var STR = {
    ar: {
      featured: 'مختار اليوم', read: 'اقرأ الآن', resume: 'كمل القراءة', mylist: 'أضف لقائمتي',
      inlist: 'فالقائمة', details: 'تفاصيل', more: 'عرض الكل', continueRow: 'كمل القراءة',
      newest: 'أضيف حديثاً', popular: 'الأكثر قراءة', trending: 'رائج عندك', picks: 'اختيارات المحرر',
      yourList: 'قائمتي', searchTitle: 'بحث', searchPlaceholder: 'قلب على كتاب، رواية، مانجا…',
      all: 'الكل', cat: 'القسم', lang: 'اللغة', status: 'الحالة', author: 'المؤلف',
      arabic: 'عربي', english: 'إنجليزي', free: 'متاح للقراءة', metaOnly: 'بطاقة فقط',
      results: 'نتيجة', noResults: 'ما لقينا والو. جرب كلمة أخرى.', searching: 'كنقلب…',
      pages: 'صفحة', pagesUnknown: 'عدد الصفحات غير معروف', noRating: 'بلا تقييم', rating: 'تقييم',
      started: 'بديتي', continueFrom: 'واصل من صفحة', fromStart: 'من البداية',
      volumes: 'المجلدات والفصول', singleVolume: 'نسخة واحدة', series: 'سلسلة', volume: 'مجلد', issue: 'عدد',
      chaptersNote: 'هاد الكتاب ما فيهش فصول مسجلة فالأرشيف، كنعرضو النسخة كاملة.',
      sameAuthor: 'كتب أخرى للمؤلف', similar: 'كتب مشابهة', archive: 'صفحة الأرشيف',
      share: 'شارك', copied: 'تنسخ الرابط', profile: 'الحساب', name: 'الاسم',
      save: 'حفظ', list: 'قائمتي', history: 'سجل القراءة', stats: 'إحصائياتك',
      noList: 'قائمتي خاوية. زيد كتب من الغلاف أو من صفحة الكتاب.', noHistory: 'مازال ما قريتي حتى كتاب.',
      pagesRead: 'صفحة مقروءة', booksStarted: 'كتاب بديتيه', booksDone: 'كتاب كملتيه', streak: 'أيام متتالية',
      remove: 'حذف', open: 'حل', offline: 'الموقع كيخدم حتى بلا إنترنت للكتب المحفوظة',
      install: 'ثبّت التطبيق', localOnly: 'الحساب محلي فهاد الجهاز. التزامن بين الأجهزة غادي يتزاد من بعد.',
      progress: 'تقدم', of: 'من', newBadge: 'جديد', readBadge: 'متاح'
    },
    en: {
      featured: 'Picked today', read: 'Read now', resume: 'Continue', mylist: 'Add to My List',
      inlist: 'In My List', details: 'Details', more: 'See all', continueRow: 'Continue reading',
      newest: 'Newly added', popular: 'Most read', trending: 'Trending for you', picks: "Editor's picks",
      yourList: 'My List', searchTitle: 'Search', searchPlaceholder: 'Search a book, a novel, manga…',
      all: 'All', cat: 'Category', lang: 'Language', status: 'Status', author: 'Author',
      arabic: 'Arabic', english: 'English', free: 'Free to read', metaOnly: 'Metadata only',
      results: 'results', noResults: 'Nothing found. Try another word.', searching: 'Searching…',
      pages: 'pages', pagesUnknown: 'Page count unknown', noRating: 'No rating', rating: 'Rating',
      started: 'Started', continueFrom: 'Resume at page', fromStart: 'From the start',
      volumes: 'Volumes and chapters', singleVolume: 'Single volume', series: 'Series', volume: 'Vol.',
      issue: 'Issue', chaptersNote: 'This item has no recorded chapters in the archive; the whole copy is shown.',
      sameAuthor: 'More by this author', similar: 'Similar books', archive: 'Archive page',
      share: 'Share', copied: 'Link copied', profile: 'Profile', name: 'Name',
      save: 'Save', list: 'My List', history: 'Reading history', stats: 'Your stats',
      noList: 'My List is empty. Add books from a cover or a title page.', noHistory: 'No book opened yet.',
      pagesRead: 'pages read', booksStarted: 'books started', booksDone: 'books finished', streak: 'day streak',
      remove: 'Remove', open: 'Open', offline: 'Works offline for the books you saved',
      install: 'Install app', localOnly: 'This profile lives on this device. Cross-device sync comes later.',
      progress: 'Progress', of: 'of', newBadge: 'New', readBadge: 'Free'
    }
  };
  function s(k) {
    var lang = (I && I.getLang && I.getLang() === 'ar') ? 'ar' : 'en';
    return (STR[lang] && STR[lang][k]) || STR.en[k] || k;
  }
  function isAr() { return !!(I && I.getLang && I.getLang() === 'ar'); }
  function num(n) { try { return Number(n || 0).toLocaleString(isAr() ? 'ar-MA' : 'en-US'); } catch (e) { return String(n || 0); } }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  function $(sel, r) { return (r || document).querySelector(sel); }

  /* ---------- storage ---------- */
  function readJson(key, dflt) {
    try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? dflt : v; } catch (e) { return dflt; }
  }
  function writeJson(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }

  var PKEY = 'rsm4u.profile.v1';
  function profile() {
    var p = readJson(PKEY, null);
    if (!p || typeof p !== 'object') p = { name: '', list: [], since: Date.now() };
    if (!Array.isArray(p.list)) p.list = [];
    return p;
  }
  function saveProfile(p) { writeJson(PKEY, p); }

  /* Reading positions, shared with reader.html through one key. */
  var GKEY = 'rsm4u.progress.v1';
  function progressAll() { return readJson(GKEY, {}) || {}; }
  function progressOf(id) { return progressAll()[id] || null; }
  function saveProgress(id, rec) { var all = progressAll(); all[id] = rec; writeJson(GKEY, all); }
  function clearProgress(id) { var all = progressAll(); delete all[id]; writeJson(GKEY, all); }

  /* What actually gets opened here, for the "trending for you" row. */
  var RKEY = 'rsm4u.reads.v1';
  function readsAll() { return readJson(RKEY, {}) || {}; }
  function noteOpen(id) {
    var all = readsAll();
    all[id] = (all[id] || 0) + 1;
    var keys = Object.keys(all);
    if (keys.length > 400) {
      keys.sort(function (a, b) { return all[a] - all[b]; }).slice(0, 100).forEach(function (k) { delete all[k]; });
    }
    writeJson(RKEY, all);
  }

  function inList(id) {
    var p = profile();
    for (var i = 0; i < p.list.length; i++) if (p.list[i].id === id) return true;
    return false;
  }
  function toggleList(book) {
    var p = profile(), hit = -1;
    for (var i = 0; i < p.list.length; i++) if (p.list[i].id === book.id) hit = i;
    if (hit >= 0) p.list.splice(hit, 1);
    else p.list.unshift({ id: book.id, title: book.title || '', author: book.author || '', cover: coverOf(book), ts: Date.now() });
    saveProfile(p);
    document.dispatchEvent(new CustomEvent('rsm4u:list', { detail: { id: book.id, added: hit < 0 } }));
    return hit < 0;
  }
  function coverOf(b) {
    if (!b) return '';
    if (b.cover) return b.cover;
    var id = b.ident || b.id || '';
    if (b.src && b.src !== 'ia') return '';
    return C ? C.coverUrl(id) : '';
  }
  function pageZero(id) { return C ? C.pageZeroUrl(id) : ''; }

  /* ---------- toast ---------- */
  var toastTimer = null;
  function toast(msg) {
    var wrap = $('.nf-toast');
    if (!wrap) { wrap = el('div', 'nf-toast'); document.body.appendChild(wrap); }
    wrap.innerHTML = '';
    wrap.appendChild(el('span', null, msg));
    wrap.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { wrap.hidden = true; }, 2600);
  }

  /* ---------- archive metadata (pages, series, rating) ---------- */
  var metaCache = {};
  function iaMeta(id) {
    if (!id) return Promise.resolve(null);
    if (metaCache[id]) return metaCache[id];
    var p = fetch('https://archive.org/metadata/' + encodeURIComponent(id), { cache: 'force-cache' })
      .then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); })
      .then(function (m) {
        var md = (m && m.metadata) || {};
        var files = (m && m.files) || [];
        var out = {
          pages: parseInt(md.imagecount, 10) || 0,
          rating: parseFloat(md.avg_rating || md.rating) || 0,
          reviews: parseInt(md.num_reviews, 10) || 0,
          lang: String(md.language || ''),
          series: String(md.series || ''),
          volume: String(md.volume || md.issue || ''),
          desc: String(md.description || ''),
          creator: String(md.creator || ''),
          date: String(md.date || md.publicdate || ''),
          pdf: '', epub: '', cbz: '', txt: ''
        };
        for (var i = 0; i < files.length; i++) {
          var f = files[i], n = String(f.name || '');
          if (!out.pdf && /\.pdf$/i.test(n)) out.pdf = n;
          if (!out.epub && /\.epub$/i.test(n)) out.epub = n;
          if (!out.cbz && /\.(cbz|cbr)$/i.test(n)) out.cbz = n;
          if (!out.txt && /\.txt$/i.test(n) && !/_meta\.txt$/i.test(n)) out.txt = n;
        }
        return out;
      })
      .catch(function () { return null; });
    metaCache[id] = p;
    return p;
  }

  /* ---------- images ---------- */
  function art(book, cls) {
    var box = el('div', cls || 'nf-card-art');
    var id = book.ident || book.id;
    var cover = coverOf(book);
    var done = false;
    function fallback() {
      if (done) return;
      done = true;
      var img = box.querySelector('img');
      if (img) img.remove();
      if (box.querySelector('.nf-card-fallback')) return;
      var f = el('div', 'nf-card-fallback');
      f.appendChild(el('strong', null, I.field ? I.field(book, 'title') : (book.title || '')));
      if (book.author) f.appendChild(el('span', null, book.author));
      box.appendChild(f);
    }
    if (!cover) { fallback(); return box; }
    var img = document.createElement('img');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = '';
    img.addEventListener('load', function () { done = true; });
    img.addEventListener('error', fallback);
    img.src = cover;
    box.appendChild(img);
    return box;
  }

  /* ---------- card ---------- */
  function nfCard(book, opts) {
    opts = opts || {};
    var a = el('a', 'nf-card');
    a.href = '#/book/' + encodeURIComponent(book.id);
    a.setAttribute('data-id', book.id);
    var artBox = art(book, 'nf-card-art');
    var badge = el('span', 'nf-card-tag');
    var readable = A && A.isReadable ? A.isReadable(book) : true;
    badge.textContent = readable ? s('readBadge') : 'IA';
    if (!readable) badge.style.color = 'var(--muted)';
    artBox.appendChild(badge);
    var info = el('button', 'nf-card-info', 'i');
    info.type = 'button';
    info.setAttribute('aria-label', s('details'));
    info.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); openPreview(book, a); });
    artBox.appendChild(info);
    var prog = progressOf(book.id);
    if (prog && prog.total > 1) {
      var bar = el('div', 'nf-card-progress');
      var fill = el('i');
      fill.style.width = Math.max(2, Math.min(100, Math.round((prog.page / prog.total) * 100))) + '%';
      bar.appendChild(fill);
      artBox.appendChild(bar);
    }
    a.appendChild(artBox);
    a.appendChild(el('div', 'nf-card-title', (I.field ? I.field(book, 'title') : book.title) || ''));
    if (book.author) a.appendChild(el('div', 'nf-card-sub', book.author));
    return a;
  }

  /* ---------- rows ---------- */
  function rowShell(title, opts) {
    opts = opts || {};
    var sec = el('section', 'nf-row');
    var head = el('div', 'nf-row-head');
    head.appendChild(el('h2', null, title));
    if (opts.more) {
      var more = el('a', null, opts.moreLabel || s('more'));
      more.href = opts.more;
      head.appendChild(more);
    }
    sec.appendChild(head);
    var sc = el('div', 'nf-scroller');
    sec.appendChild(sc);
    ['prev', 'next'].forEach(function (dir) {
      var b = el('button', 'nf-arrow');
      b.type = 'button';
      b.setAttribute('data-dir', dir);
      b.setAttribute('aria-label', dir === 'next' ? 'Next' : 'Previous');
      b.innerHTML = dir === 'next'
        ? '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>'
        : '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>';
      b.addEventListener('click', function () {
        var rtl = root.getAttribute('dir') === 'rtl';
        var sign = dir === 'next' ? 1 : -1;
        sc.scrollBy({ left: (rtl ? -sign : sign) * sc.clientWidth * 0.85, behavior: 'smooth' });
      });
      sec.appendChild(b);
    });
    return { sec: sec, scroller: sc };
  }

  function skeletonRow(count) {
    var frag = document.createDocumentFragment();
    for (var i = 0; i < (count || 8); i++) {
      var d = el('div', 'nf-card is-skeleton');
      var a = el('div', 'nf-card-art');
      a.style.background = 'linear-gradient(100deg, #171a21 30%, #22262f 50%, #171a21 70%)';
      a.style.backgroundSize = '220% 100%';
      a.style.animation = 'nf-shimmer 1.2s linear infinite';
      d.appendChild(a);
      d.appendChild(el('div', 'nf-card-title', ' '));
      frag.appendChild(d);
    }
    return frag;
  }

  /* Fill a row's scroller once its items are known. */
  function fillRow(scroller, books) {
    scroller.innerHTML = '';
    if (!books || !books.length) { scroller.appendChild(el('p', 'nf-note', s('noResults'))); return; }
    var frag = document.createDocumentFragment();
    books.forEach(function (b) { if (b && b.id) frag.appendChild(nfCard(b)); });
    scroller.appendChild(frag);
  }

  window.RSMnf = window.RSMnf || {};
  window.RSMnf._util = { el: el, s: s, num: num, toast: toast, coverOf: coverOf, iaMeta: iaMeta, nfCard: nfCard, rowShell: rowShell, fillRow: fillRow, skeletonRow: skeletonRow, progressOf: progressOf, saveProgress: saveProgress, profile: profile, saveProfile: saveProfile, inList: inList, toggleList: toggleList, noteOpen: noteOpen };
})();

/* ---------- homepage: hero + rows ---------- */
(function () {
  'use strict';
  var I = window.RSMi18n, C = window.RSMcat, A = window.RSMapp;
  var U = window.RSMnf._util;
  var el = U.el, s = U.s, num = U.num;

  var ROWS = [
    { id: 'novels', ar: 'روايات لا تُنسى', en: 'Novels' },
    { id: 'comics', ar: 'مانجا وكوميكس', en: 'Manga & comics' },
    { id: 'stories', ar: 'قصص قصيرة', en: 'Short stories' },
    { id: 'science', ar: 'علوم ومعرفة', en: 'Science' },
    { id: 'kids', ar: 'كتب الأطفال', en: 'For kids' },
    { id: 'history', ar: 'تاريخ وحضارة', en: 'History' },
    { id: 'religion', ar: 'كتب دينية', en: 'Religion' },
    { id: 'poetry', ar: 'شعر ودواوين', en: 'Poetry' },
    { id: 'literature', ar: 'أدب', en: 'Literature' },
    { id: 'philosophy', ar: 'فلسفة وفكر', en: 'Philosophy' },
    { id: 'medicine', ar: 'طب وصحة', en: 'Medicine' },
    { id: 'language', ar: 'لغة ومعاجم', en: 'Language' },
    { id: 'en-all', ar: 'كتب بالإنجليزية', en: 'English books' }
  ];

  var homeJson = null, homeReq = null;
  function loadHome() {
    if (homeJson) return Promise.resolve(homeJson);
    if (homeReq) return homeReq;
    homeReq = fetch('data/home.json', { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); })
      .then(function (j) { homeJson = j || { rows: [] }; return homeJson; })
      .catch(function () { homeJson = { rows: [] }; return homeJson; });
    return homeReq;
  }

  function triples(list) {
    return (list || []).map(function (r) {
      if (Array.isArray(r)) return { id: r[2], ident: r[2], src: 'ia', title: r[0], author: r[1] || '' };
      return r;
    }).filter(function (b) { return b && b.id; });
  }

  /* A shelf row: the pipeline's own 18 picks when data/home.json exists,
     otherwise the first 18 records of the shelf's first shard. */
  var shelfCache = {};
  function shelfBooks(id, n) {
    if (shelfCache[id]) return Promise.resolve(shelfCache[id]);
    return loadHome().then(function (hj) {
      var row = (hj.rows || []).filter(function (r) { return r.id === id; })[0];
      if (row && (row.items || []).length) {
        shelfCache[id] = triples(row.items);
        return shelfCache[id];
      }
      var shelf = A.shelfById ? A.shelfById(id) : null;
      if (!shelf) return [];
      return A.loadRange(shelf, 0, n || 18).then(function (rows) {
        shelfCache[id] = (rows || []).filter(function (b) { return b && b.id; });
        return shelfCache[id];
      });
    }).catch(function () { return []; });
  }

  function shelfLabel(id) {
    for (var i = 0; i < ROWS.length; i++) if (ROWS[i].id === id) return I.getLang() === 'ar' ? ROWS[i].ar : ROWS[i].en;
    return id;
  }

  /* ---------- hero ---------- */
  function heroCandidates(manifest) {
    var out = [];
    if (manifest.featured && manifest.featured.id) {
      out.push({ id: manifest.featured.id, ident: manifest.featured.id, src: 'ia', title: manifest.featured.t, author: manifest.featured.a || '' });
    }
    triples(manifest.popular).forEach(function (b) { if (out.length < 5 && !out.some(function (o) { return o.id === b.id; })) out.push(b); });
    return out;
  }

  function renderHero(manifest, mount) {
    var cands = heroCandidates(manifest);
    if (!cands.length) return;
    var hero = el('section', 'nf-hero');
    var bg = el('div', 'nf-hero-bg');
    var bgImg = document.createElement('img');
    bgImg.alt = '';
    bgImg.decoding = 'async';
    bg.appendChild(bgImg);
    hero.appendChild(bg);

    var inner = el('div', 'nf-hero-inner');
    var copy = el('div', 'nf-hero-copy');
    var kicker = el('span', 'nf-kicker', s('featured'));
    var h1 = el('h1');
    var sub = el('p', 'nf-hero-sub');
    var meta = el('div', 'nf-hero-meta');
    var actions = el('div', 'nf-hero-actions');
    copy.appendChild(kicker); copy.appendChild(h1); copy.appendChild(sub); copy.appendChild(meta); copy.appendChild(actions);
    inner.appendChild(copy);

    var poster = el('div', 'nf-hero-poster');
    var pImg = document.createElement('img');
    pImg.alt = '';
    pImg.decoding = 'async';
    poster.appendChild(pImg);
    inner.appendChild(poster);
    hero.appendChild(inner);

    var dots = el('div', 'nf-dots');
    cands.forEach(function (_, i) {
      var b = el('button');
      b.type = 'button';
      b.setAttribute('aria-label', String(i + 1));
      b.addEventListener('click', function () { stop(); show(i); });
      dots.appendChild(b);
    });
    hero.appendChild(dots);
    mount.appendChild(hero);

    var index = 0, timer = null, reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function paintActions(book) {
      actions.innerHTML = '';
      var prog = U.progressOf(book.id);
      var read = el('a', 'nf-btn is-primary');
      read.href = 'reader.html?id=' + encodeURIComponent(book.id);
      read.innerHTML = '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/></svg>';
      read.appendChild(document.createTextNode(prog ? s('resume') : s('read')));
      read.addEventListener('click', function () { U.noteOpen(book.id); });
      actions.appendChild(read);

      var listBtn = el('button', 'nf-btn is-ghost' + (U.inList(book.id) ? ' is-on' : ''));
      listBtn.type = 'button';
      listBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
      listBtn.appendChild(document.createTextNode(U.inList(book.id) ? s('inlist') : s('mylist')));
      listBtn.addEventListener('click', function () {
        var added = U.toggleList(book);
        listBtn.classList.toggle('is-on', added);
        listBtn.lastChild.textContent = added ? s('inlist') : s('mylist');
        U.toast(added ? s('inlist') : s('mylist'));
      });
      actions.appendChild(listBtn);

      var det = el('a', 'nf-btn is-ghost');
      det.href = '#/book/' + encodeURIComponent(book.id);
      det.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>';
      det.appendChild(document.createTextNode(s('details')));
      actions.appendChild(det);
    }

    function show(i) {
      index = (i + cands.length) % cands.length;
      var b = cands[index];
      Array.prototype.forEach.call(dots.children, function (d, k) { d.classList.toggle('is-on', k === index); });
      h1.textContent = (I.field ? I.field(b, 'title') : b.title) || '';
      sub.textContent = '';
      meta.innerHTML = '';
      paintActions(b);
      var cover = U.coverOf(b);
      pImg.src = cover;
      pImg.onerror = function () { poster.style.display = 'none'; };
      pImg.onload = function () { poster.style.display = ''; };
      bgImg.onerror = function () { if (cover && bgImg.src !== cover) bgImg.src = cover; };
      bgImg.src = C.pageZeroUrl(b.ident || b.id);

      /* The blurb and the numbers come from the archive, once per slide. */
      var seq = index;
      Promise.all([U.iaMeta(b.ident || b.id), A.fetchDescription ? A.fetchDescription(b) : Promise.resolve('')]).then(function (res) {
        if (seq !== index) return;
        var m = res[0], desc = res[1];
        var text = (desc || (m && m.desc) || '').replace(/\s+/g, ' ').trim();
        sub.textContent = text.length > 240 ? text.slice(0, 238) + '…' : text;
        var bits = [];
        if (b.author) bits.push(b.author);
        if (m && m.pages > 1) bits.push(num(m.pages) + ' ' + s('pages'));
        if (m && m.rating > 0) bits.push('★ ' + m.rating.toFixed(1));
        if (m && m.lang) bits.push(m.lang.toUpperCase());
        meta.innerHTML = '';
        bits.forEach(function (t, k) {
          if (k) meta.appendChild(el('span', 'dot'));
          meta.appendChild(el('span', null, t));
        });
        var st = el('span', 'nf-pill ' + (A.isReadable && A.isReadable(b) ? 'is-ok' : 'is-off'), A.isReadable && A.isReadable(b) ? s('free') : s('metaOnly'));
        meta.appendChild(st);
      });
    }

    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    function start() {
      if (reduce) return;
      stop();
      timer = setInterval(function () { show(index + 1); }, 9000);
    }
    hero.addEventListener('pointerenter', stop);
    hero.addEventListener('pointerleave', start);
    hero.addEventListener('focusin', stop);

    show(0);
    start();
  }

  /* ---------- the home page ---------- */
  function renderHome(main) {
    var manifest = A.state.manifest || {};
    main.innerHTML = '';
    renderHero(manifest, main);

    var rows = el('div', 'nf-rows');
    main.appendChild(rows);

    var plan = [];
    var prog = U.progressOf ? null : null;
    var progress = window.RSMnf._util.progressOf;
    var all = (function () {
      try { return JSON.parse(localStorage.getItem('rsm4u.progress.v1') || '{}') || {}; } catch (e) { return {}; }
    })();
    var cont = Object.keys(all).map(function (k) { return all[k]; })
      .filter(function (r) { return r && r.total > 1 && r.page < r.total - 1; })
      .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); })
      .slice(0, 18)
      .map(function (r) { return { id: r.id, ident: r.id, src: 'ia', title: r.title || '', author: r.author || '', cover: r.cover || '' }; });
    if (cont.length) plan.push({ key: 'continue', title: s('continueRow'), books: cont, eager: true });

    var p = U.profile();
    if (p.list && p.list.length) {
      plan.push({ key: 'list', title: s('yourList'), books: p.list.map(function (x) { return { id: x.id, ident: x.id, src: 'ia', title: x.title, author: x.author, cover: x.cover }; }).slice(0, 18), eager: true });
    }

    var reads = (function () { try { return JSON.parse(localStorage.getItem('rsm4u.reads.v1') || '{}') || {}; } catch (e) { return {}; } })();
    var trendIds = Object.keys(reads).sort(function (a, b) { return reads[b] - reads[a]; }).slice(0, 18);
    if (trendIds.length >= 3) {
      plan.push({
        key: 'trending', title: s('trending'), eager: true,
        books: trendIds.map(function (id) {
          var r = all[id] || {};
          return { id: id, ident: id, src: 'ia', title: r.title || '', author: r.author || '', cover: r.cover || '' };
        })
      });
    }

    plan.push({ key: 'popular', title: s('popular'), books: triples(manifest.popular), eager: true, more: '#/search' });
    plan.push({ key: 'newest', title: s('newest'), books: triples(manifest.newest), eager: true, more: '#/browse' });
    plan.push({ key: 'picks', title: s('picks'), lazy: loadPicks });

    ROWS.forEach(function (r) {
      if (A.shelfById && !A.shelfById(r.id)) return;
      plan.push({ key: r.id, title: shelfLabel(r.id), lazy: function () { return shelfBooks(r.id, 18); }, more: '#/shelf/' + encodeURIComponent(r.id) });
    });

    plan.forEach(function (item) {
      var shell = U.rowShell(item.title, { more: item.more });
      rows.appendChild(shell.sec);
      if (item.books && item.books.length) { U.fillRow(shell.scroller, item.books); return; }
      shell.scroller.appendChild(U.skeletonRow(8));
      var load = item.lazy || function () { return Promise.resolve([]); };
      var io = null;
      function run() {
        if (shell.scroller.getAttribute('data-loaded')) return;
        shell.scroller.setAttribute('data-loaded', '1');
        load().then(function (books) {
          if (!books || !books.length) { shell.sec.remove(); return; }
          U.fillRow(shell.scroller, books.slice(0, 18));
        }).catch(function () { shell.sec.remove(); });
      }
      if (typeof window.IntersectionObserver === 'function') {
        io = new window.IntersectionObserver(function (en) {
          if (en[0].isIntersecting) { io.disconnect(); run(); }
        }, { rootMargin: '400px' });
        io.observe(shell.sec);
      } else run();
    });
  }

  /* Editor's picks: hand-picked identifiers in overrides.json. */
  function loadPicks() {
    return fetch('overrides.json', { cache: 'no-cache' })
      .then(function (r) { return r.json(); })
      .then(function (o) {
        var ids = (o && (o.picks || o.editorsPicks)) || [];
        return Promise.all(ids.slice(0, 18).map(function (id) {
          return A.resolveBook ? A.resolveBook(id).then(function (b) { return b || { id: id, ident: id, src: 'ia', title: id }; }) : null;
        })).then(function (list) { return list.filter(Boolean); });
      })
      .catch(function () { return []; });
  }

  window.RSMnf.renderHome = renderHome;
})();

/* ---------- cover preview (hover on desktop, tap on touch) ---------- */
(function () {
  'use strict';
  var I = window.RSMi18n, C = window.RSMcat, A = window.RSMapp;
  var U = window.RSMnf._util;
  var el = U.el, s = U.s, num = U.num;
  var pop = null, hideTimer = null, current = null;

  function close() {
    if (pop) { pop.remove(); pop = null; current = null; }
  }
  function scheduleClose() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(close, 220);
  }

  function place(popEl, anchor) {
    var r = anchor.getBoundingClientRect();
    var w = popEl.offsetWidth || 320, h = popEl.offsetHeight || 260;
    var vw = window.innerWidth, vh = window.innerHeight;
    var top = r.top + window.scrollY - 10;
    if (r.top + h > vh - 8) top = Math.max(8 + window.scrollY, r.bottom + window.scrollY - h);
    var left;
    if (document.documentElement.getAttribute('dir') === 'rtl') {
      left = r.right - w;
      if (left < 8) left = 8;
    } else {
      left = r.left;
      if (left + w > vw - 8) left = vw - w - 8;
      if (left < 8) left = 8;
    }
    popEl.style.top = top + 'px';
    popEl.style.left = left + 'px';
    popEl.style.right = 'auto';
    popEl.style.bottom = 'auto';
  }

  function openPreview(book, anchor) {
    clearTimeout(hideTimer);
    if (current === book.id && pop) return;
    close();
    current = book.id;
    var p = el('div', 'nf-pop');
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-label', book.title || '');

    var top = el('div', 'nf-pop-top');
    var artBox = el('div', 'nf-pop-art');
    var img = document.createElement('img');
    img.alt = '';
    img.src = U.coverOf(book);
    img.addEventListener('error', function () { artBox.remove(); });
    artBox.appendChild(img);
    top.appendChild(artBox);

    var copy = el('div', 'nf-pop-copy');
    copy.appendChild(el('h3', null, (I.field ? I.field(book, 'title') : book.title) || ''));
    if (book.author) copy.appendChild(el('div', 'nf-card-sub', book.author));
    var meta = el('div', 'nf-pop-meta');
    meta.appendChild(el('span', 'nf-pill', s('searching')));
    copy.appendChild(meta);
    top.appendChild(copy);
    p.appendChild(top);

    var desc = el('p', 'nf-pop-desc');
    desc.textContent = '';
    p.appendChild(desc);

    var actions = el('div', 'nf-pop-actions');
    var prog = U.progressOf(book.id);
    var read = el('a', 'nf-btn is-primary');
    read.href = 'reader.html?id=' + encodeURIComponent(book.id);
    read.appendChild(document.createTextNode(prog ? s('resume') : s('read')));
    read.addEventListener('click', function () { U.noteOpen(book.id); });
    actions.appendChild(read);

    var listBtn = el('button', 'nf-btn is-ghost is-icon' + (U.inList(book.id) ? ' is-on' : ''));
    listBtn.type = 'button';
    listBtn.title = s('mylist');
    listBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
    listBtn.addEventListener('click', function () {
      var added = U.toggleList(book);
      listBtn.classList.toggle('is-on', added);
      U.toast(added ? s('inlist') : s('mylist'));
    });
    actions.appendChild(listBtn);

    var det = el('a', 'nf-btn is-ghost');
    det.href = '#/book/' + encodeURIComponent(book.id);
    det.textContent = s('details');
    det.addEventListener('click', close);
    actions.appendChild(det);
    p.appendChild(actions);

    p.addEventListener('pointerenter', function () { clearTimeout(hideTimer); });
    p.addEventListener('pointerleave', scheduleClose);
    document.body.appendChild(p);
    place(p, anchor);

    Promise.all([U.iaMeta(book.ident || book.id), A.fetchDescription ? A.fetchDescription(book) : Promise.resolve('')]).then(function (res) {
      if (current !== book.id) return;
      var m = res[0], text = res[1] || (m && m.desc) || '';
      meta.innerHTML = '';
      if (m && m.pages > 1) meta.appendChild(el('span', 'nf-pill', num(m.pages) + ' ' + s('pages')));
      if (m && m.rating > 0) meta.appendChild(el('span', 'nf-pill', '★ ' + m.rating.toFixed(1) + (m.reviews ? ' (' + num(m.reviews) + ')' : '')));
      if (m && m.lang) meta.appendChild(el('span', 'nf-pill', m.lang.toUpperCase()));
      var ok = A.isReadable ? A.isReadable(book) : true;
      meta.appendChild(el('span', 'nf-pill ' + (ok ? 'is-ok' : 'is-off'), ok ? s('free') : s('metaOnly')));
      desc.textContent = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 220);
      place(p, anchor);
    });
  }

  /* Desktop: hover. Touch: a long press, and the (i) button on our cards. */
  function wirePreview(main) {
    if (main.__nfPreview) return;
    main.__nfPreview = true;
    var hoverOK = window.matchMedia && window.matchMedia('(hover: hover)').matches;
    main.addEventListener('pointerover', function (e) {
      if (!hoverOK || e.pointerType === 'touch') return;
      var card = e.target.closest && e.target.closest('.card, .nf-card');
      if (!card || card.classList.contains('is-add') || card.classList.contains('is-skeleton')) return;
      var href = card.getAttribute('href') || '';
      var id = card.getAttribute('data-id') || (href.indexOf('#/book/') >= 0 ? decodeURIComponent(href.split('#/book/')[1]) : '');
      if (!id) return;
      var known = A.state.books && A.state.books[id];
      if (known) { openPreview(known, card); return; }
      A.resolveBook(id).then(function (b) { if (b) openPreview(b, card); });
    });
    main.addEventListener('pointerout', function (e) {
      if (!hoverOK || e.pointerType === 'touch') return;
      var card = e.target.closest && e.target.closest('.card, .nf-card');
      if (card) scheduleClose();
    });
    var pressTimer = null;
    main.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'touch') return;
      var card = e.target.closest && e.target.closest('.card, .nf-card');
      if (!card) return;
      clearTimeout(pressTimer);
      pressTimer = setTimeout(function () {
        var href = card.getAttribute('href') || '';
        var id = card.getAttribute('data-id') || (href.indexOf('#/book/') >= 0 ? decodeURIComponent(href.split('#/book/')[1]) : '');
        if (!id) return;
        var known = A.state.books && A.state.books[id];
        if (known) openPreview(known, card);
        else A.resolveBook(id).then(function (b) { if (b) openPreview(b, card); });
      }, 420);
    }, { passive: true });
    ['pointerup', 'pointercancel', 'scroll'].forEach(function (ev) {
      main.addEventListener(ev, function () { clearTimeout(pressTimer); }, { passive: true });
    });
    document.addEventListener('scroll', function () { if (pop) close(); }, true);
    document.addEventListener('click', function (e) {
      if (pop && !pop.contains(e.target) && !(e.target.closest && e.target.closest('.nf-card-info'))) close();
    });
  }

  window.RSMnf.openPreview = openPreview;
  window.RSMnf.wirePreview = wirePreview;
})();

/* ---------- title page ---------- */
(function () {
  'use strict';
  var I = window.RSMi18n, C = window.RSMcat, A = window.RSMapp;
  var U = window.RSMnf._util;
  var el = U.el, s = U.s, num = U.num;

  function share(book) {
    var url = location.origin + location.pathname.replace(/index\.html$/, '') + 'index.html#/book/' + encodeURIComponent(book.id);
    var title = (I.field ? I.field(book, 'title') : book.title) || 'RSM4U';
    if (navigator.share) {
      navigator.share({ title: title, text: title + ' — RSM4U', url: url }).catch(function () {});
      return;
    }
    var done = function () { U.toast(s('copied')); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { window.prompt('URL', url); });
    else window.prompt('URL', url);
  }

  function pill(text, cls) { return el('span', 'nf-pill' + (cls ? ' ' + cls : ''), text); }

  function volumesSection(m, book) {
    var sec = el('div', 'nf-sec');
    sec.appendChild(el('h2', null, s('volumes')));
    var list = el('div', 'nf-volumes');
    var found = 0;

    if (m && m.series) {
      found++;
      var v = el('div', 'nf-vol');
      v.appendChild(el('div', 'nf-vol-n', m.volume ? String(m.volume).slice(0, 3) : '1'));
      var c = el('div');
      c.appendChild(el('b', null, m.series.slice(0, 60)));
      c.appendChild(el('span', null, s('series') + (m.volume ? ' · ' + s('volume') + ' ' + m.volume : '')));
      v.appendChild(c);
      list.appendChild(v);
    }

    /* Formats that really exist in the item: each one opens in the reader. */
    var formats = [];
    if (m && m.pdf) formats.push(['PDF', 'pdf']);
    if (m && m.epub) formats.push(['EPUB', 'epub']);
    if (m && m.cbz) formats.push(['CBZ', 'cbz']);
    if (m && m.txt) formats.push(['نص', 'text']);
    if (formats.length) {
      found++;
      var f = el('div', 'nf-vol');
      f.appendChild(el('div', 'nf-vol-n', '⇩'));
      var fc = el('div');
      fc.appendChild(el('b', null, isAr() ? 'صيغ متاحة داخل الموقع' : 'Formats inside the site'));
      var chips = el('div', 'nf-title-meta');
      formats.forEach(function (pair) {
        var a = el('a', 'nf-pill', pair[0]);
        a.href = 'reader.html?id=' + encodeURIComponent(book.id) + '&mode=' + pair[1];
        chips.appendChild(a);
      });
      fc.appendChild(chips);
      f.appendChild(fc);
      list.appendChild(f);
    }
    function isAr() { return I.getLang() === 'ar'; }

    if (!found) {
      var one = el('div', 'nf-vol');
      one.appendChild(el('div', 'nf-vol-n', '1'));
      var oc = el('div');
      oc.appendChild(el('b', null, s('singleVolume')));
      oc.appendChild(el('span', null, m && m.pages > 1 ? num(m.pages) + ' ' + s('pages') : s('pagesUnknown')));
      one.appendChild(oc);
      list.appendChild(one);
    }
    sec.appendChild(list);
    sec.appendChild(el('p', 'nf-note', s('chaptersNote')));
    return sec;
  }

  function renderTitle(main, id) {
    main.innerHTML = '';
    var page = el('div', 'nf-title-page');
    var loading = el('div', 'nf-sec');
    loading.appendChild(el('p', 'nf-note', s('searching')));
    page.appendChild(loading);
    main.appendChild(page);

    A.resolveBook(id).then(function (book) {
      if (!book) {
        page.innerHTML = '';
        var miss = el('div', 'nf-sec');
        miss.appendChild(el('p', 'nf-note', s('noResults')));
        var back = el('a', 'nf-btn is-ghost', 'RSM4U');
        back.href = '#/';
        miss.appendChild(back);
        page.appendChild(miss);
        return;
      }
      paint(page, book);
    }).catch(function () {
      page.innerHTML = '';
      page.appendChild(el('p', 'nf-note', s('noResults')));
    });
  }

  function paint(page, book) {
    page.innerHTML = '';
    var readable = A.isReadable ? A.isReadable(book) : true;
    var prog = U.progressOf(book.id);

    var hero = el('section', 'nf-title-hero');
    var bg = el('div', 'nf-hero-bg');
    var bgImg = document.createElement('img');
    bgImg.alt = '';
    bgImg.src = C.pageZeroUrl(book.ident || book.id);
    bgImg.addEventListener('error', function () {
      var cover = U.coverOf(book);
      if (cover && bgImg.src !== cover) bgImg.src = cover;
    });
    bg.appendChild(bgImg);
    hero.appendChild(bg);

    var inner = el('div', 'nf-title-inner');
    var artBox = el('div', 'nf-title-art');
    var artImg = document.createElement('img');
    artImg.alt = '';
    artImg.src = C.pageZeroUrl(book.ident || book.id);
    artImg.addEventListener('error', function () {
      if (artImg.dataset.retry) { artBox.innerHTML = ''; artBox.appendChild(U.el('div', 'nf-card-fallback')); return; }
      artImg.dataset.retry = '1';
      artImg.src = U.coverOf(book);
    });
    artBox.appendChild(artImg);
    inner.appendChild(artBox);

    var copy = el('div', 'nf-title-copy');
    var back = el('a', 'nf-btn is-ghost');
    back.href = '#/';
    back.style.marginBottom = '16px';
    back.textContent = '→ RSM4U';
    copy.appendChild(back);
    copy.appendChild(el('h1', null, (I.field ? I.field(book, 'title') : book.title) || ''));
    var subBits = [];
    if (book.author) subBits.push(book.author);
    if (book.year) subBits.push(String(book.year));
    copy.appendChild(el('div', 'nf-title-sub', subBits.join(' · ')));

    var meta = el('div', 'nf-title-meta');
    meta.appendChild(pill(readable ? s('free') : s('metaOnly'), readable ? 'is-ok' : 'is-off'));
    meta.appendChild(pill(s('searching')));
    copy.appendChild(meta);

    if (prog && prog.total > 1) {
      var line = el('div', 'nf-progress-line');
      var bar = el('div', 'nf-progress-bar');
      var fill = el('i');
      fill.style.width = Math.max(2, Math.min(100, Math.round((prog.page / prog.total) * 100))) + '%';
      bar.appendChild(fill);
      line.appendChild(bar);
      line.appendChild(el('span', null, s('progress') + ' ' + num(Math.round((prog.page / prog.total) * 100)) + '% · ' + num(prog.page + 1) + ' / ' + num(prog.total)));
      copy.appendChild(line);
    }

    var actions = el('div', 'nf-title-actions');
    var read = el('a', 'nf-btn is-primary');
    read.href = 'reader.html?id=' + encodeURIComponent(book.id);
    read.innerHTML = '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/></svg>';
    read.appendChild(document.createTextNode(prog ? s('resume') : s('read')));
    read.addEventListener('click', function () { U.noteOpen(book.id); });
    actions.appendChild(read);

    var listBtn = el('button', 'nf-btn is-ghost' + (U.inList(book.id) ? ' is-on' : ''));
    listBtn.type = 'button';
    listBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
    listBtn.appendChild(document.createTextNode(U.inList(book.id) ? s('inlist') : s('mylist')));
    listBtn.addEventListener('click', function () {
      var added = U.toggleList(book);
      listBtn.classList.toggle('is-on', added);
      listBtn.lastChild.textContent = added ? s('inlist') : s('mylist');
      U.toast(added ? s('inlist') : s('mylist'));
    });
    actions.appendChild(listBtn);

    var shareBtn = el('button', 'nf-btn is-ghost');
    shareBtn.type = 'button';
    shareBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 16V4M8 8l4-4 4 4M5 14v5h14v-5"/></svg>';
    shareBtn.appendChild(document.createTextNode(s('share')));
    shareBtn.addEventListener('click', function () { share(book); });
    actions.appendChild(shareBtn);

    var archive = el('a', 'nf-btn is-ghost', s('archive'));
    archive.href = book.details || ('https://archive.org/details/' + encodeURIComponent(book.ident || book.id));
    archive.target = '_blank';
    archive.rel = 'noopener';
    actions.appendChild(archive);
    copy.appendChild(actions);

    var desc = el('p', 'nf-title-desc is-loading', s('searching'));
    copy.appendChild(desc);
    inner.appendChild(copy);
    hero.appendChild(inner);
    page.appendChild(hero);

    document.title = ((I.field ? I.field(book, 'title') : book.title) || 'RSM4U') + ' — RSM4U';
    try {
      var ogT = document.querySelector('meta[property="og:title"]');
      if (ogT) ogT.setAttribute('content', (I.field ? I.field(book, 'title') : book.title) || 'RSM4U');
      var ogI = document.querySelector('meta[property="og:image"]');
      if (ogI) ogI.setAttribute('content', U.coverOf(book));
    } catch (e) {}

    Promise.all([U.iaMeta(book.ident || book.id), A.fetchDescription ? A.fetchDescription(book) : Promise.resolve('')]).then(function (res) {
      var m = res[0], text = res[1] || (m && m.desc) || '';
      desc.classList.remove('is-loading');
      desc.textContent = String(text || '').replace(/\s+/g, ' ').trim() || (isAr() ? 'ما كاينش وصف مسجل لهاد الكتاب.' : 'No description recorded for this book.');
      meta.innerHTML = '';
      meta.appendChild(pill(readable ? s('free') : s('metaOnly'), readable ? 'is-ok' : 'is-off'));
      if (m && m.pages > 1) meta.appendChild(pill(num(m.pages) + ' ' + s('pages')));
      if (m && m.rating > 0) meta.appendChild(pill('★ ' + m.rating.toFixed(1) + (m.reviews ? ' (' + num(m.reviews) + ')' : '')));
      if (m && m.lang) meta.appendChild(pill(m.lang.toUpperCase()));
      if (book.year) meta.appendChild(pill(String(book.year)));
      (book.genres || []).slice(0, 3).forEach(function (g) {
        meta.appendChild(pill(A.genreLabel ? A.genreLabel(g) : g));
      });
      if (m && m.series) meta.appendChild(pill(s('series') + ': ' + m.series.slice(0, 40)));
      page.appendChild(volumesSection(m, book));
      addAuthorRow(page, book);
      addSimilarRow(page, book);
    });
    function isAr() { return I.getLang() === 'ar'; }
  }

  /* Other books by the same author, straight out of the author index. */
  function addAuthorRow(page, book) {
    var name = String(book.author || '').trim();
    if (name.length < 3 || !C || !A.state.manifest) return;
    var bucket = C.bucket(C.norm(name));
    fetch('data/qa/' + bucket + '.json', { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (map) {
        var ids = [];
        Object.keys(map || {}).forEach(function (k) {
          if (C.norm(k).indexOf(C.norm(name)) < 0) return;
          (map[k] || []).forEach(function (id) { if (id !== book.id && ids.indexOf(id) < 0) ids.push(id); });
        });
        if (ids.length < 3) return;
        return Promise.all(ids.slice(0, 14).map(function (id) { return A.resolveBook(id); })).then(function (list) {
          var books = list.filter(function (b) { return b && !b.hidden; });
          if (!books.length) return;
          var shell = U.rowShell(s('sameAuthor'), {});
          U.fillRow(shell.scroller, books);
          page.appendChild(shell.sec);
        });
      })
      .catch(function () {});
  }

  /* The rest of the same shelf. */
  function addSimilarRow(page, book) {
    var shelf = (book.genres && book.genres[0]) || (book.comic ? 'comics' : (book.lang === 'en' ? 'en-all' : 'general'));
    var sh = A.shelfById ? A.shelfById(shelf) : null;
    if (!sh) return;
    A.loadRange(sh, 0, 24).then(function (rows) {
      var books = (rows || []).filter(function (b) { return b && b.id !== book.id && !b.hidden; }).slice(0, 16);
      if (books.length < 4) return;
      var shell = U.rowShell(s('similar'), { more: '#/shelf/' + encodeURIComponent(shelf) });
      U.fillRow(shell.scroller, books);
      page.appendChild(shell.sec);
    }).catch(function () {});
  }

  window.RSMnf.renderTitle = renderTitle;
})();

/* ---------- search page ---------- */
(function () {
  'use strict';
  var I = window.RSMi18n, C = window.RSMcat, A = window.RSMapp;
  var U = window.RSMnf._util;
  var el = U.el, s = U.s, num = U.num;

  var state = { q: '', cat: '', lang: '', status: '', author: '', seq: 0 };

  function langOf(entry) {
    if (entry[4] === 'en' || entry[4] === 'ar') return entry[4];
    return /[\u0600-\u06FF]/.test(String(entry[0] || '')) ? 'ar' : 'en';
  }
  function shelfOf(entry) { return entry[5] || ''; }

  function matches(entry) {
    if (state.status === 'free' && entry[3] === 0) return false;
    if (state.status === 'meta' && entry[3] !== 0) return false;
    if (state.lang && langOf(entry) !== state.lang) return false;
    if (state.cat && shelfOf(entry) && shelfOf(entry) !== state.cat) return false;
    if (state.author && C.norm(entry[1] || '').indexOf(C.norm(state.author)) < 0) return false;
    return true;
  }

  /* When the index has no shelf column yet, a category filter searches the
     shelf's own records instead of pretending the whole index is tagged. */
  function searchShelf(shelfId, q, limit) {
    var shelf = A.shelfById ? A.shelfById(shelfId) : null;
    if (!shelf) return Promise.resolve([]);
    var needle = C.norm(q);
    var out = [];
    var chunk = 120, tried = 0;
    function step() {
      if (out.length >= limit || tried >= 6) return Promise.resolve(out);
      return A.loadRange(shelf, tried * chunk, chunk).then(function (rows) {
        tried++;
        (rows || []).forEach(function (b) {
          if (!b || b.hidden) return;
          var hay = C.norm((b.title || '') + ' ' + (b.author || ''));
          if (needle && hay.indexOf(needle) < 0) return;
          if (out.length < limit) out.push(b);
        });
        return step();
      }).catch(function () { return out; });
    }
    return step();
  }

  function renderSearch(main, q) {
    main.innerHTML = '';
    state.q = q || '';
    var wrap = el('section', 'nf-search');
    var box = el('div', 'nf-search-box');
    box.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"></circle><line x1="16.5" y1="16.5" x2="21" y2="21"></line></svg>';
    var input = el('input');
    input.type = 'search';
    input.value = state.q;
    input.placeholder = s('searchPlaceholder');
    input.setAttribute('enterkeyhint', 'search');
    input.setAttribute('aria-label', s('searchTitle'));
    box.appendChild(input);
    wrap.appendChild(box);

    var filters = el('div', 'nf-filters');
    var catSel = el('select');
    catSel.setAttribute('aria-label', s('cat'));
    var optAll = el('option', null, s('cat') + ': ' + s('all'));
    optAll.value = '';
    catSel.appendChild(optAll);
    ((A.state.manifest && A.state.manifest.shelves) || []).forEach(function (sh) {
      var o = el('option', null, (I.getLang() === 'ar' ? sh.ar : sh.en) + ' (' + num(sh.count) + ')');
      o.value = sh.id;
      catSel.appendChild(o);
    });
    catSel.value = state.cat;
    filters.appendChild(catSel);

    function chipGroup(key, options) {
      options.forEach(function (pair) {
        var b = el('button', 'nf-chip' + (state[key] === pair[1] ? ' is-on' : ''), pair[0]);
        b.type = 'button';
        b.addEventListener('click', function () {
          state[key] = state[key] === pair[1] ? '' : pair[1];
          Array.prototype.forEach.call(b.parentNode.children, function (c) { c.classList.remove('is-on'); });
          if (state[key]) b.classList.add('is-on');
          run();
        });
        filters.appendChild(b);
      });
    }
    chipGroup('lang', [[s('arabic'), 'ar'], [s('english'), 'en']]);
    chipGroup('status', [[s('free'), 'free'], [s('metaOnly'), 'meta']]);

    var author = el('input');
    author.type = 'search';
    author.placeholder = s('author');
    author.setAttribute('aria-label', s('author'));
    filters.appendChild(author);
    wrap.appendChild(filters);

    var count = el('p', 'nf-search-count', s('searching'));
    wrap.appendChild(count);
    var grid = el('div', 'nf-results');
    wrap.appendChild(grid);
    var more = el('button', 'nf-btn is-ghost', isAr() ? 'المزيد من Open Library' : 'More from Open Library');
    more.type = 'button';
    more.style.marginTop = '22px';
    wrap.appendChild(more);
    var liveGrid = el('div', 'nf-results');
    liveGrid.style.marginTop = '14px';
    wrap.appendChild(liveGrid);
    main.appendChild(wrap);
    function isAr() { return I.getLang() === 'ar'; }

    catSel.addEventListener('change', function () { state.cat = catSel.value; run(); });
    var authorTimer = null;
    author.addEventListener('input', function () {
      clearTimeout(authorTimer);
      authorTimer = setTimeout(function () { state.author = author.value.trim(); run(); }, 220);
    });
    var timer = null;
    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        state.q = input.value.trim();
        try { history.replaceState(null, '', '#/search?q=' + encodeURIComponent(state.q)); } catch (e) {}
        run();
      }, 170);
    });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); state.q = input.value.trim(); run(); } });

    more.addEventListener('click', function () {
      more.disabled = true;
      more.textContent = s('searching');
      fetchLive(state.q, liveGrid).then(function () { more.remove(); }).catch(function () { more.remove(); });
    });

    function paint(books, total) {
      grid.innerHTML = '';
      if (!books.length) { grid.appendChild(el('p', 'nf-note', s('noResults'))); return; }
      var frag = document.createDocumentFragment();
      books.forEach(function (b) { frag.appendChild(U.nfCard(b)); });
      grid.appendChild(frag);
    }

    function run() {
      var seq = ++state.seq;
      if (!state.q && !state.cat) { count.textContent = ''; grid.innerHTML = ''; return; }
      count.textContent = s('searching');
      if (state.cat && state.q) {
        /* Category + text: search that shelf's records, which is exact. */
        searchShelf(state.cat, state.q, 60).then(function (books) {
          if (seq !== state.seq) return;
          count.textContent = num(books.length) + ' ' + s('results');
          paint(books);
        });
        return;
      }
      if (!state.q && state.cat) {
        searchShelf(state.cat, '', 60).then(function (books) {
          if (seq !== state.seq) return;
          count.textContent = num(books.length) + ' ' + s('results');
          paint(books);
        });
        return;
      }
      A.doSearch(state.q).then(function (hits) {
        if (seq !== state.seq) return;
        var kept = hits.filter(matches);
        count.textContent = num(kept.length) + ' ' + s('results') + (kept.length !== hits.length ? ' · ' + num(hits.length) + ' ' + (isAr() ? 'قبل الفلترة' : 'before filters') : '');
        var books = kept.slice(0, 90).map(function (e) {
          return { id: e[2], ident: e[2], src: 'ia', title: e[0], author: e[1], _lite: true, _rd: e[3] !== 0 };
        });
        paint(books);
      }).catch(function () {
        if (seq !== state.seq) return;
        count.textContent = '';
        grid.innerHTML = '';
        grid.appendChild(el('p', 'nf-note', s('noResults')));
      });
    }

    run();
    if (!q) setTimeout(function () { input.focus(); }, 60);
  }

  function fetchLive(q, grid) {
    var url = 'https://openlibrary.org/search.json?limit=24&fields=key,title,author_name,first_publish_year,cover_i,ebook_access&q=' + encodeURIComponent(q);
    return fetch(url, { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (d) {
      grid.innerHTML = '';
      (d.docs || []).forEach(function (doc) {
        var id = 'ol' + String(doc.key || '').replace('/works/', '');
        var book = {
          id: id, src: 'o', title: doc.title || '', author: (doc.author_name && doc.author_name[0]) || '',
          cover: doc.cover_i ? 'https://covers.openlibrary.org/b/id/' + doc.cover_i + '-L.jpg' : ''
        };
        grid.appendChild(U.nfCard(book));
      });
      if (!(d.docs || []).length) grid.appendChild(el('p', 'nf-note', s('noResults')));
    });
  }

  window.RSMnf.renderSearch = renderSearch;
})();

/* ---------- profile sheet, stats, list and history pages ---------- */
(function () {
  'use strict';
  var I = window.RSMi18n, A = window.RSMapp;
  var U = window.RSMnf._util;
  var el = U.el, s = U.s, num = U.num;

  function readJson(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }

  function stats() {
    var st = readJson('rsm4u.stats.v1', { pages: 0, days: {} }) || { pages: 0, days: {} };
    var all = readJson('rsm4u.progress.v1', {}) || {};
    var ids = Object.keys(all);
    var finished = ids.filter(function (id) { return all[id] && all[id].total > 1 && all[id].page >= all[id].total - 1; }).length;
    var streak = 0;
    var d = new Date();
    for (var i = 0; i < 400; i++) {
      var key = d.toISOString().slice(0, 10);
      if ((st.days || {})[key] > 0) { streak++; d.setDate(d.getDate() - 1); }
      else if (i === 0) { d.setDate(d.getDate() - 1); }
      else break;
    }
    return { pages: st.pages || 0, started: ids.length, finished: finished, streak: streak };
  }

  function sheet() {
    var existing = document.querySelector('.nf-sheet-wrap');
    if (existing) existing.remove();
    var wrap = el('div', 'nf-sheet-wrap');
    var box = el('div', 'nf-sheet');
    box.style.position = 'relative';

    var head = el('div', 'nf-sheet-head');
    var av = el('div', 'nf-avatar', (U.profile().name || 'RS').slice(0, 2).toUpperCase());
    head.appendChild(av);
    var h = el('div');
    h.appendChild(el('h2', null, s('profile')));
    head.appendChild(h);
    box.appendChild(head);

    var close = el('button', 'nf-btn is-ghost nf-sheet-close', '✕');
    close.type = 'button';
    close.addEventListener('click', function () { wrap.remove(); });
    box.appendChild(close);

    var f = el('div', 'nf-field');
    f.appendChild(el('label', null, s('name')));
    var nameInput = el('input');
    nameInput.type = 'text';
    nameInput.value = U.profile().name || '';
    nameInput.placeholder = isAr() ? 'سميتك' : 'Your name';
    f.appendChild(nameInput);
    box.appendChild(f);

    var save = el('button', 'nf-btn is-accent', s('save'));
    save.type = 'button';
    save.style.marginTop = '12px';
    save.addEventListener('click', function () {
      var p = U.profile();
      p.name = nameInput.value.trim().slice(0, 40);
      U.saveProfile(p);
      av.textContent = (p.name || 'RS').slice(0, 2).toUpperCase();
      U.toast(s('save'));
    });
    box.appendChild(save);

    var st = stats();
    var grid = el('div', 'nf-title-meta');
    grid.style.marginTop = '18px';
    grid.appendChild(el('span', 'nf-pill is-ok', num(st.pages) + ' ' + s('pagesRead')));
    grid.appendChild(el('span', 'nf-pill', num(st.started) + ' ' + s('booksStarted')));
    grid.appendChild(el('span', 'nf-pill', num(st.finished) + ' ' + s('booksDone')));
    grid.appendChild(el('span', 'nf-pill', num(st.streak) + ' ' + s('streak')));
    box.appendChild(grid);
    box.appendChild(el('p', 'nf-note', s('localOnly')));

    var tabs = el('div', 'nf-tabs');
    var listTab = el('button', 'nf-chip is-on', s('list'));
    var histTab = el('button', 'nf-chip', s('history'));
    [listTab, histTab].forEach(function (b) { b.type = 'button'; tabs.appendChild(b); });
    box.appendChild(tabs);

    var body = el('div', 'nf-list');
    box.appendChild(body);

    function renderList() {
      listTab.classList.add('is-on'); histTab.classList.remove('is-on');
      body.innerHTML = '';
      var p = U.profile();
      if (!p.list.length) { body.appendChild(el('p', 'nf-empty', s('noList'))); return; }
      p.list.forEach(function (item) {
        var row = el('div', 'nf-list-row');
        var img = document.createElement('img');
        img.alt = '';
        img.src = item.cover || '';
        img.addEventListener('error', function () { img.remove(); });
        row.appendChild(img);
        var g = el('div', 'grow');
        g.appendChild(el('b', null, item.title || item.id));
        g.appendChild(el('span', null, item.author || ''));
        row.appendChild(g);
        var open = el('a', 'nf-mini', s('open'));
        open.href = '#/book/' + encodeURIComponent(item.id);
        open.addEventListener('click', function () { wrap.remove(); });
        row.appendChild(open);
        var rm = el('button', 'nf-mini is-danger', s('remove'));
        rm.type = 'button';
        rm.addEventListener('click', function () {
          U.toggleList({ id: item.id, title: item.title });
          renderList();
        });
        row.appendChild(rm);
        body.appendChild(row);
      });
    }

    function renderHistory() {
      histTab.classList.add('is-on'); listTab.classList.remove('is-on');
      body.innerHTML = '';
      var all = readJson('rsm4u.progress.v1', {}) || {};
      var ids = Object.keys(all).sort(function (a, b) { return (all[b].ts || 0) - (all[a].ts || 0); });
      if (!ids.length) { body.appendChild(el('p', 'nf-empty', s('noHistory'))); return; }
      ids.forEach(function (id) {
        var r = all[id];
        var row = el('div', 'nf-list-row');
        var img = document.createElement('img');
        img.alt = '';
        img.src = r.cover || '';
        img.addEventListener('error', function () { img.remove(); });
        row.appendChild(img);
        var g = el('div', 'grow');
        g.appendChild(el('b', null, r.title || id));
        var pct = r.total > 1 ? Math.round((r.page / r.total) * 100) : 0;
        g.appendChild(el('span', null, num(pct) + '% · ' + num(r.page + 1) + ' / ' + num(r.total || 0)));
        row.appendChild(g);
        var open = el('a', 'nf-mini', s('resume'));
        open.href = 'reader.html?id=' + encodeURIComponent(id);
        row.appendChild(open);
        body.appendChild(row);
      });
    }

    listTab.addEventListener('click', renderList);
    histTab.addEventListener('click', renderHistory);
    renderList();

    wrap.appendChild(box);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) wrap.remove(); });
    document.addEventListener('keydown', function esc(e) {
      if (e.key === 'Escape') { wrap.remove(); document.removeEventListener('keydown', esc); }
    });
    document.body.appendChild(wrap);
    function isAr() { return I.getLang() === 'ar'; }
  }

  /* #/mylist and #/history as real pages. */
  function renderCollection(main, kind) {
    main.innerHTML = '';
    var wrap = el('section', 'nf-search');
    wrap.appendChild(el('h1', 'nf-row-head', kind === 'list' ? s('list') : s('history')));
    var grid = el('div', 'nf-results');
    wrap.appendChild(grid);
    main.appendChild(wrap);
    if (kind === 'list') {
      var p = U.profile();
      if (!p.list.length) { grid.appendChild(el('p', 'nf-note', s('noList'))); return; }
      p.list.forEach(function (x) { grid.appendChild(U.nfCard({ id: x.id, ident: x.id, src: 'ia', title: x.title, author: x.author, cover: x.cover })); });
      return;
    }
    var all = readJson('rsm4u.progress.v1', {}) || {};
    var ids = Object.keys(all).sort(function (a, b) { return (all[b].ts || 0) - (all[a].ts || 0); });
    if (!ids.length) { grid.appendChild(el('p', 'nf-note', s('noHistory'))); return; }
    ids.forEach(function (id) {
      var r = all[id];
      grid.appendChild(U.nfCard({ id: id, ident: id, src: 'ia', title: r.title || id, author: r.author || '', cover: r.cover || '' }));
    });
  }

  window.RSMnf.openSheet = sheet;
  window.RSMnf.stats = stats;
  window.RSMnf.renderCollection = renderCollection;
})();

/* ---------- wiring: header, router hook, PWA ---------- */
(function () {
  'use strict';
  var U = window.RSMnf._util;
  var el = U.el, s = U.s;

  function mountHeader() {
    var bar = document.querySelector('.header-bar');
    if (!bar || bar.querySelector('.nf-avatar')) return;
    var av = el('button', 'nf-avatar');
    av.type = 'button';
    av.title = s('profile');
    av.setAttribute('aria-label', s('profile'));
    av.textContent = (U.profile().name || 'RS').slice(0, 2).toUpperCase();
    av.addEventListener('click', function () { window.RSMnf.openSheet(); });
    var anchor = bar.querySelector('.lang-switch') || bar.querySelector('.search-form');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(av, anchor);
    else bar.appendChild(av);
    document.addEventListener('rsm4u:list', function () {
      av.textContent = (U.profile().name || 'RS').slice(0, 2).toUpperCase();
    });
  }

  function take(route, main) {
    try {
      window.RSMnf.wirePreview(main);
      var hash = location.hash || '';
      if (hash.indexOf('#/mylist') === 0) { window.RSMnf.renderCollection(main, 'list'); return true; }
      if (hash.indexOf('#/history') === 0) { window.RSMnf.renderCollection(main, 'history'); return true; }
      if (route.view === 'home') { window.RSMnf.renderHome(main); return true; }
      if (route.view === 'search') { window.RSMnf.renderSearch(main, route.q); return true; }
      if (route.view === 'book') {
        var id = String(route.id || '');
        /* Local library items and Open Library books keep app.js's own page. */
        if (id.indexOf('my-') === 0 || id.indexOf('ol') === 0) return false;
        window.RSMnf.renderTitle(main, id);
        return true;
      }
      return false;
    } catch (e) {
      if (window.console) console.error('[rsm4u] nf.take failed', e);
      return false;
    }
  }

  window.RSMnf.take = take;

  function boot() {
    mountHeader();
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      window.__rsm4uInstall = e;
      var btn = document.querySelector('.nf-install');
      if (btn) btn.hidden = false;
    });
    document.addEventListener('rsm4u:rendered', mountHeader);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
