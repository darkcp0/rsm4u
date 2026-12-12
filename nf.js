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
      featured: 'مختار اليوم', read: 'اقرأ الآن', resume: 'متابعة القراءة', mylist: 'أضف إلى قائمتي',
      inlist: 'في القائمة', suggested: 'مقترح لك', details: 'تفاصيل', more: 'عرض الكل', continueRow: 'متابعة القراءة', source: 'المصدر',
      newest: 'أضيف حديثاً', popular: 'الأكثر قراءة', trending: 'رائج عندك', picks: 'اختيارات المحرر', legends: 'الأساطير',
      yourList: 'قائمتي', searchTitle: 'بحث', searchPlaceholder: 'ابحث عن كتاب أو رواية أو مانجا…',
      all: 'الكل', cat: 'القسم', lang: 'اللغة', status: 'الحالة', author: 'المؤلف',
      arabic: 'عربي', english: 'إنجليزي', free: 'متاح للقراءة', metaOnly: 'غير متاح للقراءة',
      results: 'نتيجة', noResults: 'لا توجد نتائج. جرّب كلمة أخرى.', searching: 'جارٍ البحث…',
      pages: 'صفحة', pagesUnknown: 'عدد الصفحات غير معروف', noRating: 'بلا تقييم', rating: 'تقييمك', audio: 'روايات مسموعة', listen: 'استمع الآن', personalRating: 'تقييمك على هذا الجهاز', clearRating: 'حذف تقييمك',
      started: 'بديتي', continueFrom: 'متابعة من صفحة', fromStart: 'من البداية',
      volumes: 'المجلدات والفصول', singleVolume: 'نسخة واحدة', series: 'سلسلة', volume: 'مجلد', issue: 'عدد',
      chaptersNote: 'هاد الكتاب ما فيهش فصول مسجلة فالأرشيف، كنعرضو النسخة كاملة.',
      sameAuthor: 'كتب أخرى للمؤلف', similar: 'كتب مشابهة', archive: 'صفحة الأرشيف',
      share: 'شارك', copied: 'نُسخ الرابط', profile: 'الحساب', name: 'الاسم', compare: 'قارن',
      save: 'حفظ', list: 'قائمتي', history: 'سجل القراءة', stats: 'إحصائياتك',
      noList: 'قائمتي خاوية. أضف كتبًا من الغلاف أو من صفحة الكتاب.', noHistory: 'لم تقرأ أي كتاب بعد.',
      pagesRead: 'صفحة مقروءة', booksStarted: 'كتاب بدأته', booksDone: 'كتاب أتممته', streak: 'أيام متتالية',
      remove: 'حذف', open: 'فتح', offline: 'يعمل الموقع دون إنترنت للكتب المحفوظة',
      install: 'ثبّت التطبيق', localOnly: 'الحساب مفتحي فهاد الجهاز. التزامن بين الأجهزة غادي يتزاد من بعد.',
      progress: 'تقدم', of: 'من', newBadge: 'جديد', readBadge: 'متاح'
    },
    en: {
      featured: 'Picked today', read: 'Read now', resume: 'Continue', mylist: 'Add to My List',
      inlist: 'In My List', suggested: 'Suggested', details: 'Details', more: 'See all', continueRow: 'Continue reading', source: 'Source',
      newest: 'Newly added', popular: 'Most read', trending: 'Trending for you', picks: "Editor's picks", legends: 'Legends',
      yourList: 'My List', searchTitle: 'Search', searchPlaceholder: 'Search a book, a novel, manga…',
      all: 'All', cat: 'Category', lang: 'Language', status: 'Status', author: 'Author',
      arabic: 'Arabic', english: 'English', free: 'Free to read', metaOnly: 'Metadata only',
      results: 'results', noResults: 'Nothing found. Try another word.', searching: 'Searching…',
      pages: 'pages', pagesUnknown: 'Page count unknown', noRating: 'No rating', rating: 'Your rating', audio: 'Audiobooks', listen: 'Listen now', personalRating: 'Your rating on this device', clearRating: 'Remove your rating',
      started: 'Started', continueFrom: 'Resume at page', fromStart: 'From the start',
      volumes: 'Volumes and chapters', singleVolume: 'Single volume', series: 'Series', volume: 'Vol.',
      issue: 'Issue', chaptersNote: 'This item has no recorded chapters in the archive; the whole copy is shown.',
      sameAuthor: 'More by this author', similar: 'Similar books', archive: 'Archive page',
      share: 'Share', copied: 'Link copied', profile: 'Profile', name: 'Name', compare: 'Compare',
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

  /* Archive descriptions are HTML fragments; the site shows plain text. */
  function plain(text) {
    var t = String(text || '');
    t = t.replace(/<br\s*\/?>/gi, ' ').replace(/<\/(p|div|li)>/gi, ' ');
    t = t.replace(/<[^>]*>/g, ' ');
    t = t.replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
         .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'");
    return t.replace(/\s+/g, ' ').trim();
  }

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
  var ratingsKey = 'rsm4u.ratings.v1';
  var ratings = readJson(ratingsKey, {}) || {};
  function ratingOf(id) {
    var k = 'id:' + id, n = Number(ratings[k]);
    return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 0;
  }
  function ratingText(id) { var n = ratingOf(id); return n ? s('rating') + ': ★ ' + num(n) + '/5' : ''; }
  function personalStars(id) {
    var group = el('div', 'nf-personal-rating'), label = el('div', 'nf-personal-label', s('personalRating'));
    var stars = el('div', 'nf-personal-stars'), buttons = [];
    stars.setAttribute('role', 'group'); stars.setAttribute('aria-label', s('personalRating'));
    var status = el('span', 'nf-personal-value'); status.setAttribute('aria-live', 'polite');
    var clear = el('button', 'nf-rating-clear', s('clearRating')); clear.type = 'button';
    function paint() {
      var n = ratingOf(id);
      buttons.forEach(function (b, i) { b.textContent = i < n ? '★' : '☆'; b.setAttribute('aria-pressed', String(i + 1 === n)); });
      clear.hidden = !n; status.textContent = n ? num(n) + '/5' : s('noRating');
    }
    function set(n) {
      var k = 'id:' + id;
      if (n) ratings[k] = n; else delete ratings[k];
      writeJson(ratingsKey, ratings); paint();
    }
    for (var n = 1; n <= 5; n++) (function (v) {
      var b = el('button', 'nf-rate-star'); b.type = 'button';
      b.setAttribute('aria-label', isAr() ? num(v) + ' من 5 نجوم' : v + ' of 5 stars');
      b.addEventListener('click', function () { set(v); }); stars.appendChild(b); buttons.push(b);
    })(n);
    clear.addEventListener('click', function () { set(0); buttons[0].focus(); });
    group.append(label, stars, status, clear); paint(); return group;
  }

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

  /* Listing and detail metadata come only from our catalogue. */
  function iaMeta(id) {
    return A.resolveBook(id).then(function (b) {
      if (!b) return null;
      var f = b.files || {};
      return { pages: Number(b.pages || b.imagecount || 0), lang: b.lang || (b.ar ? 'ar' : ''), series: b.series || '', volume: b.volume || '', desc: b.desc || '', date: b.year || '', pdf: f.pdf || '', epub: f.epub || '', txt: f.txt || '' };
    });
  }

  /* ---------- images ---------- */
  /* The cover, in the order that gives the reader the real published cover:
     1. the archive's own cover image for the item,
     2. the item's first scanned page through IIIF (the actual cover of a
        scanned book) when that image is missing or is the "no preview" stub,
     3. the drawn title cover, only when the item has no scan at all. */
  function firstPage(id) {
    /* 500px wide: a card draws the cover at 166 CSS px, which is 332 device
       pixels on a 2x screen, so the source has to be bigger than the box. */
    return 'https://iiif.archive.org/iiif/' + encodeURIComponent(String(id)) + '$0/full/500,/0/default.jpg';
  }
  /* Resolves to a cover URL that really paints, or null. Used to build rows
     that are complete when they land, with no holes. */
  function coverProbe(book) {
    var id = book.ident || book.id;
    var cover = coverOf(book);
    function probe(url) {
      return new Promise(function (res) {
        if (!url) { res(null); return; }
        var im = new Image();
        im.onload = function () { res(im.naturalWidth > 40 ? url : null); };
        im.onerror = function () { res(null); };
        im.src = url;
      });
    }
    /* The archive's own cover is a small file: drawn at 166 CSS px on a 2x
       screen it is upscaled and looks soft. The IIIF page image is the same
       picture at a size that stays sharp, so it is tried first and the small
       thumbnail is the fallback. */
    return probe(cover).then(function (url) {
      return url || (book.src === 'ia' && id ? probe(firstPage(id)) : null);
    });
  }

  /* True when the image at this url is effectively blank: a white page, a
     scanned sheet with one stray mark. Used on every surface, because one
     white rectangle in a row of covers undoes the page. */
  function blankCover(url) {
    return new Promise(function (res) {
      var im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = function () {
        try {
          var w = 32, h = 48, cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          var cx = cv.getContext('2d');
          cx.drawImage(im, 0, 0, w, h);
          var d = cx.getImageData(0, 0, w, h).data, n = w * h, sum = 0, sum2 = 0, flat = 0;
          for (var i = 0; i < d.length; i += 4) {
            var y = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
            sum += y; sum2 += y * y;
            if (y > 238 || y < 18) flat += 1;
          }
          var mean = sum / n, sd = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
          res(!(sd >= 16 && (flat / n) < 0.82));
        } catch (e) { res(false); }
      };
      im.onerror = function () { res(false); };
      im.src = url;
    });
  }

  /* Probe in parallel and keep the ones that have a real cover. */
  function withCovers(books, need) {
    var list = (books || []).slice(0, Math.max(need * 3, need + 12));
    return Promise.all(list.map(function (b) {
      if (b && b.blank) return Promise.resolve({ book: b, url: '' });
      return coverProbe(b).then(function (url) { return url ? { book: b, url: url } : null; }).catch(function () { return null; });
    })).then(function (rows) {
      return rows.filter(Boolean).slice(0, need).map(function (r) {
        r.book.cover = r.url;
        return r.book;
      });
    });
  }

  /* The typographic cover: title and author set on the panel, used whenever a
     cover is known blank or fails to load. */
  function typographic(box, book) {
    var title = titleOf(book), author = String(book.author || '').trim();
    if (!title) return false;
    box.classList.remove('is-loading');
    if (box.querySelector('.nf-card-fallback')) return true;
    var tones = ['crimson','blue','gold','plum','teal'];
    var hash = Array.from(String(book.id || title)).reduce(function (a,c) { return (a*31+c.codePointAt(0))>>>0; },0);
    var f = el('div','nf-card-fallback nf-jacket'); f.dataset.tone = tones[hash % tones.length];
    f.appendChild(el('strong',null,title));
    if (author) f.appendChild(el('span',null,author));
    f.dir='auto'; box.appendChild(f); box.setAttribute('data-cover','drawn'); return true;
  }

  var coverObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      coverObserver.unobserve(entry.target);
      var start = entry.target._loadArt; delete entry.target._loadArt;
      if (start && entry.target.isConnected) start();
    });
  }, { rootMargin: '96px' }) : null;

  function art(book, cls) {
    var box = el('div', cls || 'nf-card-art');
    if (!typographic(box,book)) return box;
    var cover = book.blank ? '' : String(book.cover || '');
    if (!cover) return box;
    function start() {
      var img = new Image(); img.alt=''; img.decoding='async';
      img.onload = function () {
        if (!box.isConnected || img.naturalWidth < 42 || img.naturalHeight <= img.naturalWidth) return;
        var drawn = box.querySelector('.nf-card-fallback');
        if (drawn) drawn.replaceWith(img);
        box.setAttribute('data-cover','source');
      };
      img.src=cover;
    }
    if (coverObserver && cls === 'nf-card-art') { box._loadArt = start; coverObserver.observe(box); }
    else queueMicrotask(start);
    return box;
  }

  /* ---------- card ---------- */
  var U = null;
  function nfCard(book, opts) {
    opts = opts || {};
    if (!U) U = window.RSMnf._util;
    book.__strict = !!opts.strict;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!U) U = window.RSMnf._util;
    var a = el('a', 'nf-card');
    a.href = '#/book/' + encodeURIComponent(book.id);
    a.setAttribute('data-id', book.id);
    a.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      window.__nfPending = book;
      if (!reduce && document.startViewTransition) {
        e.preventDefault();
        document.startViewTransition(function () {
          location.hash = '#/book/' + encodeURIComponent(book.id);
        });
      }
    });
    var artBox = art(book, 'nf-card-art');
    var badge = el('span', 'nf-card-tag');
    var readable = A && A.isReadable ? A.isReadable(book) : true;
    badge.textContent = book.playable ? (I.getLang() === 'ar' ? 'مسموع' : 'Audio') : (book.__suggested ? s('suggested') : (readable ? s('readBadge') : s('metaOnly')));
    if (!readable) badge.style.color = 'var(--muted)';
    if (book.__suggested) { badge.style.color = 'var(--accent)'; badge.style.borderColor = 'rgba(242,178,63,.5)'; }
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
    a.appendChild(el('div', 'nf-card-title', U.titleOf(book)));
    if (book.author) a.appendChild(el('div', 'nf-card-sub', book.author));
    if (book.pages > 1) a.appendChild(el('div','nf-card-sub',num(book.pages)+' '+s('pages')));
    if (ratingText(book.id)) a.appendChild(el('div', 'nf-card-sub nf-card-rating', ratingText(book.id)));
    if (book.playable && book.audio) {
      var len = audioDuration(book.audio.d);
      if (len) a.appendChild(el('div', 'nf-card-sub nf-card-duration', len));
    }
    return a;
  }

  /* ---------- rows ---------- */
  function rowShell(title, opts) {
    opts = opts || {};
    var sec = el('section', 'nf-row');
    var head = el('div', 'nf-row-head');
    var titleWrap = el('div');
    titleWrap.appendChild(el('h2', null, title));
    if (opts.blurb) titleWrap.appendChild(el('p', 'nf-row-blurb', opts.blurb));
    head.appendChild(titleWrap);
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
  /* A row of two or three covers leaves a dead band across the page. A row
     that cannot fill the width either grows its cards (personal rows, where
     every item matters) or is dropped (a catalogue row the reader can reach
     from its own page). */
  var SPARSE_MIN = 5;
  var PERSONAL_ROWS = { 'متابعة القراءة': 1, 'قائمتي': 1, 'Continue': 1, 'My List': 1, 'سجل القراءة': 1, 'Reading history': 1 };
  function markSparse(scroller, n, preserve) {
    var host = scroller.closest ? scroller.closest('.nf-row') : null;
    if (!host) return;
    var personal = false;
    var h = host.querySelector('h2');
    if (h) {
      var t = String(h.textContent || '').trim();
      personal = Object.keys(PERSONAL_ROWS).some(function (k) { return t.indexOf(k) === 0; });
    }
    if (n >= SPARSE_MIN) { host.classList.remove('is-sparse'); return; }
    if (!personal && !preserve) { host.remove(); return; }
    host.classList.add('is-sparse');
    host.style.setProperty('--sparse', String(Math.max(2, n)));
  }

  function fillRow(scroller, books, opts) {
    opts = opts || {};
    var list = (books || []).filter(function (b) { return b && b.id && titleOf(b) && (A.isReadable(b) || b.playable && b.lang === 'ar' && b.humanQualityReviewed === true); });
    if (!list.length) { scroller.innerHTML = ''; scroller.appendChild(el('p', 'nf-note', s('noResults'))); return; }
    scroller.replaceChildren();
    var frag = document.createDocumentFragment();
    list.forEach(function (b) { frag.appendChild(nfCard(b, { strict: false })); });
    scroller.appendChild(frag);
    markSparse(scroller, list.length, opts.preserve);
  }

  window.RSMnf = window.RSMnf || {};
  function titleOf(book) {
    var raw = (I.field ? I.field(book, 'title') : (book && book.title)) || '';
    var clean = A && A.cleanTitle ? A.cleanTitle(raw) : raw;
    return clean || raw;
  }

  function audioDuration(seconds) {
    var n = Math.round(Number(seconds));
    if (!Number.isFinite(n) || n < 1) return '';
    var h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60), sec = n % 60;
    function two(v) { return String(v).padStart(2, '0'); }
    return h ? h + ':' + two(m) + ':' + two(sec) : m + ':' + two(sec);
  }
  window.RSMnf._util = { personalStars: personalStars, ratingText: ratingText, audioDuration: audioDuration, el: el, s: s, num: num, plain: plain, titleOf: titleOf, withCovers: withCovers, coverProbe: coverProbe, blankCover: blankCover, art: art, toast: toast, coverOf: coverOf, iaMeta: iaMeta, nfCard: nfCard, rowShell: rowShell, fillRow: fillRow, skeletonRow: skeletonRow, progressOf: progressOf, saveProgress: saveProgress, profile: profile, saveProfile: saveProfile, inList: inList, toggleList: toggleList, noteOpen: noteOpen };
})();

/* ---------- homepage: hero + rows ---------- */
(function () {
  'use strict';
  var I = window.RSMi18n, C = window.RSMcat, A = window.RSMapp;
  var U = window.RSMnf._util;
  var el = U.el, s = U.s, num = U.num;
  var plain = U.plain || function (x) { return String(x || ''); };

  /* One concrete line per shelf, so a row reads like a collection and not a
     database dump. */
  var SHELF_BLURB = {
    'curated-world': 'كلاسيكيات عالمية مترجمة، من دوستويفسكي إلى همنغواي.',
    'curated-arabic': 'أعمدة الرواية العربية في القرن العشرين.',
    'curated-nobel': 'أعمال نال أصحابها نوبل في الأدب.',
    'curated-booker': 'روايات نالت جائزة بوكر.',
    'curated-film': 'حكايات قُرئت أولاً ثم شوهدت على الشاشة.',
    'morocco-law': 'نصوص قانونية مغربية للقراءة والبحث.',
    novels: 'روايات عربية وعالمية كاملة، من كلاسيكيات نجيب محفوظ إلى سلاسل الجيب.',
    comics: 'مانجا وكوميكس وروايات مصورة، تُقرأ عموديًا أو صفحة بصفحة.',
    stories: 'قصص قصيرة ومجموعات تكفي لجلسة واحدة.',
    science: 'علوم وطب وكتب معرفية، مبسطة ومتخصصة.',
    kids: 'كتب أطفال ومقررات مدرسية مصورة.',
    history: 'تاريخ وحضارة وسير أعلام.',
    religion: 'كتب دينية وتراثية.',
    poetry: 'دواوين شعرية من الجاهلي إلى الحديث.',
    literature: 'أدب ونقد ودراسات لغوية.',
    philosophy: 'فلسفة وفكر ومنطق.',
    medicine: 'طب وصحة ومراجع سريرية.',
    language: 'معاجم وقواعد ولغة.',
    'en-all': 'كتب إنجليزية من مشروع غوتنبرغ، تُقرأ داخل الموقع.'
  };

  var ROWS = [
    /* The pipeline's curated rows lead. Each one is read from data/home.json,
       so the catalogue owns the list and the site only paints it. */
    { id: 'curated-world', ar: 'أشهر الروايات العالمية', en: 'World-famous novels' },
    { id: 'curated-arabic', ar: 'روائع الأدب العربي', en: 'Arabic classics' },
    { id: 'curated-nobel', ar: 'جوائز نوبل', en: 'Nobel laureates' },
    { id: 'curated-booker', ar: 'جوائز بوكر', en: 'Booker winners' },
    { id: 'curated-film', ar: 'روايات تحولت إلى أفلام', en: 'Books on screen' },
    { id: 'morocco-law', ar: 'القانون المغربي', en: 'Moroccan law' },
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

  var audioFrontReq;
  function loadAudioFront() {
    var shelf = A.shelfById && A.shelfById('audio');
    if (!shelf || !shelf.count) return Promise.resolve([]);
    if (audioFrontReq) return audioFrontReq;
    function compact(records) {
      return (Array.isArray(records) ? records : []).slice(0, 24).map(function (r) {
        if (!r || r.humanQualityReviewed !== true || r.lang !== 'ar' || typeof r.id !== 'string' || r.id.indexOf('ia-audio:') !== 0 || !r.title) return null;
        var ident = r.id.slice(9);
        var cover = '';
        try {
          var u = new URL(r.cover);
          if (u.protocol === 'https:' && /(^|\.)archive\.org$/.test(u.hostname) && !u.username && !u.password) cover = u.href;
        } catch (e) {}
        return { id: r.id, ident: ident, src: 'ia-audio', title: r.title, author: r.author || '', cover: cover || C.coverUrl(ident),
          lang: r.lang || '', desc: r.desc || '', audio: { d: r.duration || r.d || 0, tc: r.trackCount || r.tc || 0 }, playable: true, humanQualityReviewed:true, _lite: true, _rd: false };
      }).filter(Boolean).sort(function (a, b) { return Number(b.lang === 'ar') - Number(a.lang === 'ar'); });
    }
    audioFrontReq = fetch('data/audio-front.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('missing'); return r.json();
    }).then(function (j) { return compact(Array.isArray(j) ? j : j.items); }).catch(function () { return []; });
    return audioFrontReq;
  }

  function triples(list) {
    return (list || []).map(function (r) {
      if (Array.isArray(r)) return { id: r[2], ident: r[2], src: r[5] || 'ia', title: r[0], author: r[1] || '', cover: r[3] || '', blank: r[4] === 'b', _lite: true, lang:r[7] || (/[\u0600-\u06FF]/.test(r[0]) ? 'ar' : 'en'), _rd: r[6] === 1, _rightsVerified: r[6] === 1, playable: String(r[2]).indexOf('ia-audio:') === 0 };
      return r;
    }).filter(function (b) { return b && b.id; });
  }

  /* ---------- author diversity ----------
     One author must not take over a row. A row keeps at most AUTHOR_CAP titles
     per author; the pool is walked in rank order, so the titles that give way
     are the repeats, and the next-best distinct matches take their place. A row
     is never left half empty: if there are not enough distinct authors the
     next-best matches fill the gap. PAGE_AUTHOR_CAP is the page-level version -
     once an author has three titles on the page, later rows prefer other
     authors instead of repeating the same name down the whole homepage. */
  var AUTHOR_CAP = 2;
  var PAGE_AUTHOR_CAP = 3;
  function authorKey(b) {
    return String((b && b.author) || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function balanced(books, opts) {
    opts = opts || {};
    var list = (books || []).filter(function (b) { return b && b.id; });
    if (list.length < 4 || opts.personal) return list.slice();
    var want = Math.min(opts.want || 18, list.length);
    var picked = [], spare = [], used = {}, tally = opts.tally;
    list.forEach(function (b) {
      var k = authorKey(b);
      if (!k) { picked.push(b); return; }
      if ((used[k] || 0) >= AUTHOR_CAP) { spare.push(b); return; }
      if (tally && (tally[k] || 0) >= PAGE_AUTHOR_CAP) { spare.push(b); return; }
      used[k] = (used[k] || 0) + 1;
      picked.push(b);
    });
    for (var i = 0; i < spare.length && picked.length < want; i++) {
      var b = spare[i], k = authorKey(b);
      if (k) used[k] = (used[k] || 0) + 1;
      picked.push(b);
    }
    picked = picked.slice(0, want);
    if (tally) picked.forEach(function (b) { var k = authorKey(b); if (k) tally[k] = (tally[k] || 0) + 1; });
    return picked;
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
      return A.loadRange(shelf, 0, Math.max(n || 18, 60)).then(function (rows) {
        shelfCache[id] = (rows || []).filter(function (b) { return b && b.id; });
        return shelfCache[id];
      });
    }).catch(function () { return []; });
  }

  /* A short personal row must not read as an empty shelf, but it must not be
     filled with junk either. Suggestions come from the shelf the row's own
     books belong to and in the row's own language, never repeat an id already
     on screen, and skip records with no real title. If nothing relevant turns
     up the row stays short: a short shelf is honest, an irrelevant one looks
     broken. */
  /* Shelves worth recommending from: reading for pleasure, not scans or
     reference. A row whose own books sit elsewhere stays short. */
  var PLEASURE_SHELVES = { novels: 1, stories: 1, literature: 1, poetry: 1, comics: 1, kids: 1, philosophy: 1, selfdev: 1, travel: 1 };

  function isArabicTitle(t) { return /[\u0600-\u06FF]/.test(String(t || '')); }
  function junkRecord(b) {
    var t = String((b && b.title) || '').trim();
    if (t.length < 3) return true;
    if (/^[\w.-]+\.(com|org|net|pdf|zip|rar|epub)$/i.test(t)) return true;
    if (/https?:\/\//i.test(t) || /www\./i.test(t)) return true;
    if (/^(untitled|بدون عنوان|unknown)$/i.test(t)) return true;
    return false;
  }
  function fillPersonal(rowBooks) {
    var base = (rowBooks || []).filter(function (b) { return b && b.id; });
    if (base.length >= 12) return Promise.resolve(base);
    var have = {}, tally = { ar: 0, en: 0 };
    base.forEach(function (b) { have[b.id] = 1; tally[isArabicTitle(b.title) ? 'ar' : 'en'] += 1; });
    var lang = tally.ar >= tally.en ? 'ar' : 'en';
    var probes = base.slice(0, 6).map(function (b) {
      return (A && A.resolveBook) ? A.resolveBook(b.id).catch(function () { return null; }) : Promise.resolve(null);
    });
    return Promise.all(probes).then(function (recs) {
      /* The shelf the row mostly belongs to, not the first book's shelf: a row
         of novels must not be topped up from a religious-scans shelf because
         one of its books happens to sit there. A mixed row with no clear
         majority stays short. */
      var genreCount = {}, shelfId = '', best = 0;
      recs.forEach(function (r) {
        var g = r && r.genres && r.genres[0];
        if (!g) return;
        genreCount[g] = (genreCount[g] || 0) + 1;
        if (genreCount[g] > best) { best = genreCount[g]; shelfId = g; }
      });
      /* Only pleasure reading gets topped up. A history row made of scans and
         reference material stays short: padding it with more scans is noise. */
      if (!shelfId || best < 2 || !PLEASURE_SHELVES[shelfId]) return base;
      return shelfBooks(shelfId, 60).then(function (pool) {
        var out = base.slice(), cands = [];
        (pool || []).forEach(function (b) {
          if (cands.length >= 18) return;
          if (!b || !b.id || have[b.id] || junkRecord(b)) return;
          if (isArabicTitle(b.title) !== (lang === 'ar')) return;
          have[b.id] = 1;
          cands.push(b);
        });
        /* each candidate must have a cover that actually shows something */
        return Promise.resolve(cands.slice(0, 12).filter(function (b) { return b.cover && !b.blank; }).map(function (b) { return {b: b, url: b.cover}; })).then(function (rows) {
          rows.forEach(function (r) {
            if (!r || out.length >= 12) return;
            out.push({ id: r.b.id, ident: r.b.ident || r.b.id, src: r.b.src || 'ia', title: r.b.title || '', author: r.b.author || '', cover: r.url, __suggested: true });
          });
          return out;
        });
      });
    }).catch(function () { return base; });
  }

  function shelfLabel(id) {
    for (var i = 0; i < ROWS.length; i++) if (ROWS[i].id === id) return I.getLang() === 'ar' ? ROWS[i].ar : ROWS[i].en;
    return id;
  }

  /* ---------- hero ---------- */
  function arabic(t) { return /[\u0600-\u06FF]/.test(String(t || '')); }

  /* Not a hero: devotional/reference scans, and manuscript facsimiles. */
  var DEVOTIONAL_RE = /(مصحف|قرآن|القران|تفسير|تجويد|حديث|سيرة النبي|موطأ|صحيح البخاري|فقه|عقيدة|فتوى|دعاء|أذكار|ترتيل|رواية عن نافع|مؤلفات|تحميل|مخطوط|manuscript)/i;
  function heroTitleOk(b) {
    var title = String((b && b.title) || '');
    if (!b || !b.id) return false;
    if (title.length >= 62) return false;
    return !DEVOTIONAL_RE.test(title);
  }
  function heroCandidates(manifest, curated) {
    var all = [];
    /* The curated famous works lead, so the hero is never an arbitrary upload. */
    if (curated && curated.length) {
      var pick = curated.filter(function (b) { return heroTitleOk(b) && (!A.isReadable || A.isReadable(b)); }).slice(0, 5);
      if (pick.length) return pick;
    }
    if (manifest.featured && manifest.featured.id) {
      all.push({ id: manifest.featured.id, ident: manifest.featured.id, src: 'ia', title: manifest.featured.t, author: manifest.featured.a || '', genres: manifest.featured.g || [], _lite: true, _rd: false });
    }
    all = all.concat(triples(manifest.popular), triples(manifest.newest));
    /* The hero is for novels and literature. A record with no genre is not
       known to be literature, so it only appears when nothing better exists. */
    var fits = function (b, strict) {
      if (!heroTitleOk(b) || (A.isReadable && !A.isReadable(b))) return false;
      if (!strict) return true;
      var g = b.genres || [];
      return g.indexOf('novels') >= 0 || g.indexOf('literature') >= 0 ||
        g.indexOf('stories') >= 0 || g.indexOf('poetry') >= 0;
    };
    var out = [];
    var push = function (b) { if (out.length < 5 && !out.some(function (o) { return o.id === b.id; })) out.push(b); };
    /* Arabic first: this is an Arabic-first site, so an English title is only
       a hero when there is no Arabic candidate that fits. */
    all.filter(function (b) { return fits(b, true) && arabic(b.title); }).forEach(push);
    if (!out.length) all.filter(function (b) { return fits(b, true); }).forEach(push);
    if (!out.length) all.filter(function (b) { return fits(b, false); }).forEach(push);
    return out;
  }

  function isAr2() { return !!(I && I.getLang && I.getLang() === 'ar'); }

  /* Never an empty hero: if the archive has no description, say what is true
     about the book from the record we already have. */
  function composedBlurb(b) {
    var bits = [];
    if (b.genres && b.genres[0] && A.genreLabel) bits.push(A.genreLabel(b.genres[0]));
    if (b.author) bits.push(b.author);
    if (b.year) bits.push(String(b.year));
    var tail = isAr2() ? 'متاح للقراءة كامل داخل الموقع.' : 'Free to read inside the site.';
    return (bits.join(' · ') ? bits.join(' · ') + '. ' : '') + tail;
  }

  function renderHero(manifest, mount, curated, audio) {
    var cands = audio ? curated.slice(0, 5) : heroCandidates(manifest, curated);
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
    var kicker = el('span', 'nf-kicker', s(audio ? 'audio' : 'featured'));
    var h1 = el('h1');
    var tagline = el('p', 'nf-hero-tagline', isAr2()
      ? 'تصفّح الكتب المتاحة واقرأها داخل الموقع، من دون حساب.'
      : 'Browse available books and read them here, with no account.');
    var sub = el('p', 'nf-hero-sub');
    var meta = el('div', 'nf-hero-meta');
    var actions = el('div', 'nf-hero-actions');
    if (audio) tagline.textContent = isAr2() ? 'استمع إلى التسجيلات كاملة داخل الموقع.' : 'Listen to full recordings without leaving the site.';
    copy.appendChild(kicker); copy.appendChild(h1); copy.appendChild(tagline); copy.appendChild(sub); copy.appendChild(meta); copy.appendChild(actions);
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
      if (audio) {
        read.href = '#/book/' + encodeURIComponent(book.id);
        read.lastChild.textContent = s('listen');
        read.addEventListener('click', function () { window.__nfAudioStart = book.id; });
      }
      if (audio || !A.isReadable || A.isReadable(book)) actions.appendChild(read);

      var listBtn = el('button', 'nf-btn is-ghost' + (U.inList(book.id) ? ' is-on' : ''));
      listBtn.type = 'button';
      listBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
      listBtn.appendChild(document.createTextNode(U.inList(book.id) ? s('inlist') : (isAr2() ? 'إضافة إلى قائمتي' : s('mylist'))));
      listBtn.addEventListener('click', function () {
        var added = U.toggleList(book);
        listBtn.classList.toggle('is-on', added);
        listBtn.lastChild.textContent = added ? s('inlist') : s('mylist');
        U.toast(added ? s('inlist') : s('mylist'));
      });
      actions.appendChild(listBtn);

      var det = el('a', 'nf-btn is-ghost');
      det.href = audio ? '#/shelf/audio' : '#/book/' + encodeURIComponent(book.id);
      det.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>';
      det.appendChild(document.createTextNode(s(audio ? 'more' : 'details')));
      if (audio) actions.appendChild(det);
    }

    function show(i) {
      index = (i + cands.length) % cands.length;
      var b = cands[index];
      Array.prototype.forEach.call(dots.children, function (d, k) { d.classList.toggle('is-on', k === index); });
      h1.textContent = U.titleOf(b);
      sub.textContent = audio ? (b.desc || b.author || '') : (b.desc || composedBlurb(b));
      meta.innerHTML = '';
      if (audio) {
        var d = U.audioDuration(b.audio.d);
        if (d) meta.appendChild(el('span', 'nf-pill nf-card-duration', d));
        if (b.audio.tc) meta.appendChild(el('span', 'nf-pill', num(b.audio.tc) + (isAr2() ? ' مسارًا' : ' tracks')));
        if (b.lang) meta.appendChild(el('span', 'nf-pill', String(b.lang).toUpperCase()));
      }
      if (U.ratingText(b.id)) meta.appendChild(el('span', 'nf-pill', U.ratingText(b.id)));
      paintActions(b);
      var cover = b.blank ? '' : b.cover || '';
      /* A measured-blank cover is not requested at all: the poster shows the
         title set as a cover instead. */
      var drawn = poster.querySelector('.nf-hero-drawn');
      if (!cover) {
        if (drawn) drawn.remove();
        pImg.removeAttribute('src');
        pImg.style.display = 'none';
        drawn = el('div', 'nf-hero-drawn');
        drawn.appendChild(el('strong', null, U.titleOf(b)));
        if (b.author) drawn.appendChild(el('span', null, b.author));
        poster.appendChild(drawn);
        poster.style.display = '';
      } else {
        if (drawn) drawn.remove();
        pImg.style.display = '';
        pImg.src = cover;
        pImg.onerror = function () {
          if (cands[index] !== b) return;
          pImg.style.display='none';
          var f=el('div','nf-hero-drawn'); f.appendChild(el('strong',null,U.titleOf(b))); if(b.author)f.appendChild(el('span',null,b.author)); poster.appendChild(f);
        };
        pImg.onload = function () { poster.style.display = ''; };
      }
      /* The backdrop is the book's own cover, blurred and scaled by CSS. A
         missing cover leaves the gradient, never a page scan or a stub. */
      bgImg.onload = function () {
        if (!bgImg.naturalWidth || bgImg.naturalWidth < 40) { bgImg.removeAttribute('src'); bgImg.style.display = 'none'; }
        else bgImg.style.display = '';
      };
      bgImg.onerror = function () { bgImg.removeAttribute('src'); bgImg.style.display = 'none'; };
      if (cover) bgImg.src = cover; else bgImg.removeAttribute('src');
      if ((b.genres || []).length) b.genres.slice(0,2).forEach(function (g) { meta.appendChild(el('span','nf-pill',A.genreLabel(g))); });
      if (audio) return;

      /* The blurb and the numbers come from the archive, once per slide. */
      var seq = index;
      setTimeout(function () {
      if (seq !== index || !hero.isConnected) return;
      Promise.all([U.iaMeta(b.ident || b.id), b.desc ? Promise.resolve(b.desc) : A.fetchDescription ? A.fetchDescription(b) : Promise.resolve('')]).then(function (res) {
        if (seq !== index) return;
        var m = res[0], desc = res[1];
        var text = plain(desc || (m && m.desc) || '');
        if (text) sub.textContent = text.length > 240 ? text.slice(0, 238) + '…' : text;
        var bits = [];
        if (b.author) bits.push(b.author);
        if (m && m.pages > 1) bits.push(num(m.pages) + ' ' + s('pages'));
        if (U.ratingText(b.id)) bits.push(U.ratingText(b.id));
        (b.genres || []).slice(0,2).forEach(function (g) { bits.push(A.genreLabel(g)); });
        meta.innerHTML = '';
        bits.forEach(function (t, k) {
          if (k) meta.appendChild(el('span', 'dot'));
          meta.appendChild(el('span', null, t));
        });
        var st = el('span', 'nf-pill ' + (A.isReadable && A.isReadable(b) ? 'is-ok' : 'is-off'), A.isReadable && A.isReadable(b) ? s('free') : s('metaOnly'));
        meta.appendChild(st);
      });
      }, 1200);
    }

    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    function start() {
      if (reduce || cands.length < 2) return;
      stop();
      timer = setInterval(function () { if (hero.isConnected) show(index + 1); else stop(); }, 9000);
    }
    hero.addEventListener('pointerenter', stop);
    hero.addEventListener('pointerleave', stop);
    hero.addEventListener('focusin', stop);

    var day = Math.floor(Date.now() / 86400000);
    show(day % cands.length);
  }

  /* ---------- the home page ---------- */
  var homeScroll = 0;

  /* data/shelf-picks.json holds up to 60 verified records per shelf, written by
     the build. The home rows read it instead of pulling a shard to hunt for
     readable records, so every shelf with verified content gets its own row. */
  var picksCache = null;
  function loadPicks() {
    if (picksCache) return picksCache;
    picksCache = fetch('data/shelf-picks.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : { shelves: {} }; })
      .catch(function () { return { shelves: {} }; });
    return picksCache;
  }
  function picksFor(id) {
    return loadPicks().then(function (doc) {
      var list = (doc.shelves || {})[id] || [];
      return list.map(function (b) {
        return {
          id: b.id, ident: b.id, src: b.src, title: b.title, author: b.author,
          cover: b.cover || '', ar: !!b.ar, pages: b.pages || 0, iiif: b.iiif || null,
          _lite: true, _rd: true, _rightsVerified: true,
        };
      });
    });
  }

  function renderHome(main) {
    var manifest = A.state.manifest || {};
    main.innerHTML = '';
    /* The hero waits for the curated list: famous novels and literature only. */
    var heroMount = el('div');
    main.appendChild(heroMount);
    var audioFront = loadAudioFront();
    audioFront.then(function (books) {
      if (!heroMount.isConnected) return;
      var options = books.filter(function (b) { return heroTitleOk(b) && b.cover; });
      if (options.length) { renderHero(manifest, heroMount, options, true); return; }
      return loadLegends().then(function (list) {
      if (!heroMount.isConnected) return;
      if (list.some(function (b) { return heroTitleOk(b) && A.isReadable(b); })) { renderHero(manifest, heroMount, list, false); return; }
      var hero = el('section', 'nf-hero');
      var inner = el('div', 'nf-hero-inner'), copy = el('div', 'nf-hero-copy');
      copy.appendChild(el('span', 'nf-kicker', 'RSM4BOOKS'));
      copy.appendChild(el('h1', null, isAr2() ? 'مكتبة RSM4BOOKS' : 'The RSM4BOOKS Library'));
      copy.appendChild(el('p', 'nf-hero-tagline', isAr2() ? 'تصفّح المكتبة واقرأ الكتب المتاحة داخل الموقع.' : 'Browse the library and read available books here.'));
      var browse = el('a', 'nf-btn is-primary', isAr2() ? 'تصفّح المكتبة' : 'Browse the library'); browse.href = '#/browse';
      copy.appendChild(browse); inner.appendChild(copy); hero.appendChild(inner); heroMount.appendChild(hero);
      });
    });
    /* Coming back from a book: put the reader back where they were. */
    if (homeScroll > 0) {
      var restore = homeScroll;
      homeScroll = 0;
      requestAnimationFrame(function () { window.scrollTo({ top: restore }); });
      setTimeout(function () { window.scrollTo({ top: restore }); }, 260);
    }

    var rows = el('div', 'nf-rows');
    main.appendChild(rows);

    var plan = [];
    /* The most famous and legendary novels open the page, above the reader's
       own rows: it is the first thing anyone sees when the site loads. */
    if (A.shelfById('audio')) plan.push({ key: 'audio', title: s('audio'), more: '#/shelf/audio', lazy: function () { return audioFront; }, curated: true });
    plan.push({ key: 'legends', title: s('legends'), lazy: loadLegends, curated: true });
    var acoShelf = (manifest.stats && manifest.stats.verifiedShelves || {}).aco || 0;
    if (acoShelf >= 5) plan.unshift({ key: 'aco', title: isAr2() ? 'من التراث العربي' : 'Arabic heritage', lazy: function () { var sh = A.shelfById('aco'); return sh ? A.loadRange(sh, 0, 60) : []; }, more: '#/shelf/aco', personal: true });
    var checkedClassics = (C.SHOW_ENGLISH_BOOKS ? A.state.verifiedEditions || [] : []).filter(function(b) { return !b.ar && !b.isReference && A.isReadable(b); });
    var classicsRow = checkedClassics.length ? {key:'checked-classics',title:isAr2() ? 'روايات عالمية كلاسيكية' : 'Classic world novels',books:checkedClassics,curated:true} : null;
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
    if (cont.length) plan.push({ key: 'continue', title: s('continueRow'), lazy: function () { return fillPersonal(cont); }, strict: true, personal: true });

    var p = U.profile();
    if (p.list && p.list.length) {
      var listBooks = p.list.map(function (x) { return { id: x.id, ident: x.id, src: 'ia', title: x.title, author: x.author, cover: x.cover }; }).slice(0, 18);
      plan.push({ key: 'list', title: s('yourList'), lazy: function () { return fillPersonal(listBooks); }, strict: true, personal: true });
    }

    var curatedAt = plan.length;
    var reads = (function () { try { return JSON.parse(localStorage.getItem('rsm4u.reads.v1') || '{}') || {}; } catch (e) { return {}; } })();
    var trendIds = Object.keys(reads).sort(function (a, b) { return reads[b] - reads[a]; }).slice(0, 18);
    if (trendIds.length >= 3) {
      plan.push({
        key: 'trending', title: s('trending'), eager: true, strict: true,
        books: trendIds.map(function (id) {
          var r = all[id] || {};
          return { id: id, ident: id, src: 'ia', title: r.title || '', author: r.author || '', cover: r.cover || '' };
        })
      });
    }

    /* author tally across the rows rendered so far on this page */
    var pageAuthors = {};
    if (C.SHOW_ENGLISH_BOOKS && (manifest.stats && manifest.stats.verifiedTotal || 0) >= 5) plan.push({ key: 'popular', title: s('popular'), books: triples(manifest.popular), eager: true, more: '#/search', strict: true });
    if (C.SHOW_ENGLISH_BOOKS && (manifest.stats && manifest.stats.verifiedTotal || 0) >= 5) plan.push({ key: 'newest', title: s('newest'), books: triples(manifest.newest), eager: true, more: '#/browse', strict: true });
    if (C.SHOW_ENGLISH_BOOKS && (manifest.stats && manifest.stats.verifiedTotal || 0) >= 5) plan.push({ key: 'picks', title: s('picks'), lazy: loadPicks, strict: true });

    /* Every Arabic shelf that holds at least five verified records becomes its
       own row, in reading order: the page is built from the catalogue, not from
       a hand-written list, so a shelf that gains records appears on its own. */
    var SHELF_ROWS = ['novels', 'stories', 'kids', 'religion', 'history', 'literature',
      'poetry', 'philosophy', 'selfdev', 'medicine', 'science', 'language', 'economy',
      'politics', 'cooking', 'travel', 'general', 'comics', 'magazines'];
    var shelfCounts = (manifest.stats && manifest.stats.verifiedShelves) || {};
    SHELF_ROWS.forEach(function (id) {
      if ((shelfCounts[id] || 0) < 5) return;
      var shelf = A.shelfById ? A.shelfById(id) : null;
      if (!shelf) return;
      plan.push({
        key: id,
        title: shelfLabel(id),
        blurb: SHELF_BLURB[id] || '',
        more: '#/shelf/' + encodeURIComponent(id),
        /* The build already picks verified items per shelf into data/home.json;
           that list is what the row shows. Falling back to the shelf's first
           shard only happens when the build has no row for it yet. */
        lazy: function () { return picksFor(id); },
      });
    });

    /* Infinite discovery: each time the reader nears the bottom, one more
       shard is turned into one more row. Appending never moves the scroll. */
    var shardQueue = (manifest.shards || []).map(function (x, i) { return i; });
    var shardPos = 0;
    var exhausted = false;
    function appendMore() {
      if (exhausted) return;
      while (shardPos < shardQueue.length) {
        var n = shardQueue[shardPos++];
        A.loadShard(n).then(function (shardRows) {
          var books = (shardRows || []).filter(function (b) { return b && b.id && !b.hidden && b.title && A.isReadable(b); })
            .sort(function (x, y) { return (y.downloads || 0) - (x.downloads || 0); })
            .slice(0, 60);
          var good = books.slice(0, 18);
          if (!rows.isConnected) return;
          if (good.length < 8) { appendMore(); return; }
          {
            var shelf = (good[0].genres && good[0].genres[0]) || '';
            var label = shelf && A.genreLabel ? A.genreLabel(shelf) : s('more');
            var shell = U.rowShell(label + ' · ' + s('more'), { more: shelf ? '#/shelf/' + encodeURIComponent(shelf) : '#/browse' });
            rows.appendChild(shell.sec);
            U.fillRow(shell.scroller, balanced(good, { want: 18, tally: pageAuthors }), {});
            rows.appendChild(sentinel);
          }
        }).catch(function () {});
        return;
      }
      exhausted = true;
    }
    var sentinel = el('div');
    sentinel.style.height = '1px';
    /* A scroll trigger rather than an IntersectionObserver: the sentinel moves
       down as rows are added, and an observer would not fire again while it
       stays on screen. */
    var busy = false;
    function maybeMore() {
      if (!rows.isConnected) { window.removeEventListener('scroll', maybeMore); return; }
      if (busy || exhausted || !manifest.stats || !(manifest.stats.verifiedTotal >= 100)) return;
      var near = window.scrollY + window.innerHeight > document.body.scrollHeight - 1400;
      if (!near) return;
      busy = true;
      appendMore();
      setTimeout(function () { busy = false; }, 600);
    }
    window.addEventListener('scroll', maybeMore, { passive: true });
    /* Infinite discovery waits for the reader to approach the end. */

    loadHome().then(function (feed) {
      if (!rows.isConnected) return;
      var curated = (feed.rows || []).filter(function (r) {
        return r && (C.SHOW_ENGLISH_BOOKS || !/^(novel-|curated-|list-)/.test(r.id)) && r.id !== 'curated-legends' && r.items && r.items.length && (r.curated || /^(curated-|novel-)/.test(String(r.id)));
      }).map(function (r) {
        return { key: r.id, title: I.getLang() === 'ar' ? (r.ar || r.en) : (r.en || r.ar),
          blurb: I.getLang() === 'ar' ? SHELF_BLURB[r.id] || '' : '', curated: true,
          lazy: function () { return curatedBooks(r.items); }, more: '#/shelf/' + encodeURIComponent(r.id) };
      });
      var genreOrder = ['novel-action','novel-mystery','novel-thriller','novel-fantasy','novel-adventure','novel-scifi','novel-horror','novel-romance'];
      var novels = genreOrder.map(function (id) { return curated.find(function (r) { return r.key === id; }); }).filter(Boolean);
      var other = curated.filter(function (r) { return genreOrder.indexOf(r.key) < 0; });
      if (classicsRow && !other.some(function (r) { return r.title === classicsRow.title; })) other.unshift(classicsRow);
      var split = plan.findIndex(function (r) { return r.key === 'legends'; }) + 1;
      plan.slice(0, split).concat(novels, plan.slice(split, curatedAt), other, plan.slice(curatedAt)).forEach(function (item) {
        var shell = U.rowShell(item.title, { more: item.more, blurb: item.blurb });
        shell.sec.dataset.rowId = item.key;
        rows.insertBefore(shell.sec, sentinel);
        function paint(books) {
          if (!shell.sec.isConnected) return;
          books = (books || []).filter(function (b) { return A.isReadable(b) || (b.src === 'aco' && b.iiif && b.iiif.n > 0) || b.playable && b.lang === 'ar' && b.humanQualityReviewed === true; });
          if (!books.length || (books.length < 5 && item.key !== 'legends' && !item.personal)) {
            /* Never take a row off the page once it is showing books: a second
               pass with a thin result must not erase a good row. */
            if (!shell.scroller.querySelector('.nf-card')) shell.sec.remove();
            return;
          }
          U.fillRow(shell.scroller, item.curated ? books : balanced(books, { want: item.limit || 18, tally: pageAuthors, personal: item.personal }),
            { strict: item.strict, preserve: item.curated });
          /* The page just grew: check whether the next rows are now near. */
          setTimeout(pumpRows, 0);
        }
        shell.scroller.appendChild(U.skeletonRow(6));
        function run() {
          if (!shell.sec.isConnected || shell.scroller.dataset.loaded) return;
          shell.scroller.dataset.loaded = '1';
          (item.books ? Promise.resolve(item.books) : item.lazy ? item.lazy() : Promise.resolve([])).then(paint)
            .catch(function () {
              /* A row that failed to load keeps its skeleton and is retried by
                 the next pump, instead of disappearing from the page. */
              delete shell.scroller.dataset.loaded;
              shell.sec._rowRun = run;
            });
        }
        /* Rows fill through one shared scroll pump instead of a one-shot
           observer: a row that is skipped by a fast scroll still loads, and the
           page always grows the same way on every reload. */
        shell.sec._rowRun = run;
        pumpRows();
      });
    });
    rows.appendChild(sentinel);
  }

  var pumpBusy = false;
  function pumpRows() {
    if (pumpBusy) return;
    pumpBusy = true;
    var rows = [].slice.call(document.querySelectorAll('.nf-row'));
    var budget = window.innerHeight * 2;
    var started = 0, more = false;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r._rowRun) continue;
      var box = r.getBoundingClientRect();
      if (box.top > budget) continue;
      if (started >= 2) { more = true; break; }
      var fn = r._rowRun; r._rowRun = null; started++; fn();
    }
    pumpBusy = false;
    if (more) setTimeout(pumpRows, 80);
  }
  window.addEventListener('scroll', pumpRows, { passive: true });
  window.addEventListener('resize', pumpRows, { passive: true });

  function curatedBooks(items) {
    /* Only visible rows resolve their own titles; keep the feed's order. */
    return Promise.all(triples(items).map(function (thin) {
      if (thin._rightsVerified) return Promise.resolve(thin);
      return A.resolveBook(thin.id).catch(function () { return null; });
    })).then(function (books) { return books.filter(function (b) { return b && !b.hidden && A.isReadable(b); }); });
  }

  var legendsCache = null;
  function loadLegends() {
    if (legendsCache) return legendsCache;
    legendsCache = loadHome().then(function (feed) {
      var row = (feed.rows || []).find(function (r) { return r.id === 'curated-legends'; });
      var vetted = (A.state.verifiedEditions || []).filter(function (b) { return b.ar && !b.isReference && A.isReadable(b); });
      if (row && row.items && row.items.length && row.rightsReviewed === true) return curatedBooks(row.items).then(function (books) { return vetted.concat(books.filter(function (b) { return !vetted.some(function (x) { return x.id === b.id; }); })); });
      return vetted;
    }).catch(function () { return []; });
    return legendsCache;
  }

  function renderCuratedShelf(main, id) {
    var loading = el('p', 'nf-note', s('searching'));
    main.replaceChildren(loading);
    loadHome().then(function (feed) {
      if (!loading.isConnected) return;
      var row = (feed.rows || []).find(function (r) { return r.id === id; });
      if (!row) { loading.textContent = s('noResults'); return; }
      var page = el('section', 'nf-search');
      page.appendChild(el('h1', 'results-title', I.getLang() === 'ar' ? (row.ar || row.en) : (row.en || row.ar)));
      var grid = el('div', 'nf-results');
      page.appendChild(grid);
      curatedBooks(row.items).then(function (books) {
        if (!loading.isConnected) return;
        books.forEach(function (b) { grid.appendChild(U.nfCard(b)); });
        main.replaceChildren(page);
      });
    });
  }

  window.RSMnf.isCuratedShelf = function (id) {
    return String(id || '').indexOf('curated-') === 0 || !!(homeJson && homeJson.rows && homeJson.rows.some(function (r) { return r.id === id && r.curated; }));
  };
  window.RSMnf.renderCuratedShelf = renderCuratedShelf;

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

  /* The scroll position is kept whenever a book is opened from the homepage. */
  document.addEventListener('click', function (e) {
    var card = e.target.closest && e.target.closest('.nf-card, .card');
    if (!card) return;
    if (location.hash.indexOf('#/book/') === 0) return;
    homeScroll = window.scrollY;
  }, true);

  window.RSMnf.renderHome = renderHome;
})();

/* ---------- cover preview (hover on desktop, tap on touch) ---------- */
(function () {
  'use strict';
  var I = window.RSMi18n, C = window.RSMcat, A = window.RSMapp;
  var U = window.RSMnf._util;
  var el = U.el, s = U.s, num = U.num;
  var plain = U.plain || function (x) { return String(x || ''); };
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
    /* Beside the card, not over it: the cover the reader is pointing at stays
       visible while the panel opens next to it. */
    var gap = 14;
    var left;
    var rtl = document.documentElement.getAttribute('dir') === 'rtl';
    var spaceLeft = r.left - gap - 8;
    var spaceRight = vw - r.right - gap - 8;
    if (rtl) left = spaceLeft >= w ? r.left - gap - w : (spaceRight >= w ? r.right + gap : Math.max(8, vw - w - 8));
    else left = spaceRight >= w ? r.right + gap : (spaceLeft >= w ? r.left - gap - w : Math.max(8, vw - w - 8));
    if (left < 8) left = 8;
    if (left + w > vw - 8) left = Math.max(8, vw - w - 8);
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
    var artBox = U.art(book, 'nf-pop-art');
    top.appendChild(artBox);

    var copy = el('div', 'nf-pop-copy');
    copy.appendChild(el('h3', null, U.titleOf(book)));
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
    if (book.playable) {
      read.href = '#/book/' + encodeURIComponent(book.id);
      read.textContent = I.getLang() === 'ar' ? 'استمع الآن' : 'Listen now';
      actions.appendChild(read);
    } else if (!A.isReadable || A.isReadable(book)) actions.appendChild(read);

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

    var mine = p;
    Promise.all([
      U.iaMeta(book.ident || book.id),
      (A.fetchDescription ? A.fetchDescription(book) : Promise.resolve('')).catch(function () { return ''; })
    ]).then(function (res) {
      if (!mine.isConnected) return;
      var m = res[0], text = res[1] || (m && m.desc) || '';
      meta.innerHTML = '';
      if (m && m.pages > 1) meta.appendChild(el('span', 'nf-pill', num(m.pages) + ' ' + s('pages')));
      if (U.ratingText(book.id)) meta.appendChild(el('span', 'nf-pill', U.ratingText(book.id))); 
      if (m && m.lang) meta.appendChild(el('span', 'nf-pill', m.lang.toUpperCase()));
      var ok = book.playable || (A.isReadable ? A.isReadable(book) : true);
      meta.appendChild(el('span', 'nf-pill ' + (ok ? 'is-ok' : 'is-off'), book.playable ? s('audio') : ok ? s('free') : s('metaOnly')));
      desc.textContent = plain(text).slice(0, 220);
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
  var plain = U.plain || function (x) { return String(x || ''); };

  function share(book) {
    var url = location.origin + location.pathname.replace(/index\.html$/, '') + 'index.html#/book/' + encodeURIComponent(book.id);
    var title = (I.field ? I.field(book, 'title') : book.title) || 'RSM4BOOKS';
    if (navigator.share) {
      navigator.share({ title: title, text: title + ' — RSM4BOOKS', url: url }).catch(function () {});
      return;
    }
    var done = function () { U.toast(s('copied')); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { window.prompt('URL', url); });
    else window.prompt('URL', url);
  }

  function pill(text, cls) { return el('span', 'nf-pill' + (cls ? ' ' + cls : ''), text); }

  /* ---------------- side-by-side comparison ---------------- */
  /* Nothing is stored: the second work lives in this sheet only. */
  function compareSheet(book) {
    var ar = !I || !I.getLang || I.getLang() !== 'en';
    var T = function (a, e) { return ar ? a : e; };
    var old = document.querySelector('.nf-sheet-wrap');
    if (old) old.remove();
    var wrap = el('div', 'nf-sheet-wrap');
    var box = el('div', 'nf-sheet nf-cmp');
    box.style.position = 'relative';

    var head = el('div', 'nf-sheet-head');
    var h = el('div');
    h.appendChild(el('h2', null, T('مقارنة عملين', 'Compare two works')));
    h.appendChild(el('p', 'nf-cmp-sub', T('اختر عملاً ثانياً لعرض الاثنين جنباً إلى جنب.', 'Pick a second work to see both side by side.')));
    head.appendChild(h);
    box.appendChild(head);

    var close = el('button', 'nf-btn is-ghost nf-sheet-close', '✕');
    close.type = 'button';
    close.addEventListener('click', function () { wrap.remove(); });
    box.appendChild(close);

    var cols = el('div', 'nf-cmp-cols');
    var colA = el('div', 'nf-cmp-col');
    var colB = el('div', 'nf-cmp-col');
    cols.appendChild(colA);
    cols.appendChild(colB);
    box.appendChild(cols);

    var titleOf = function (b) { return (I.field ? I.field(b, 'title') : b.title) || ''; };
    var authorOf = function (b) { return (I.field ? I.field(b, 'author') : b.author) || ''; };
    function card(b) {
      var c = el('div', 'nf-cmp-card');
      var art = el('div', 'nf-cmp-art');
      var im = document.createElement('img');
      im.alt = '';
      im.loading = 'lazy';
      im.src = U.coverOf(b);
      art.appendChild(im);
      c.appendChild(art);
      c.appendChild(el('strong', null, titleOf(b)));
      c.appendChild(el('span', 'nf-cmp-author', authorOf(b)));
      return c;
    }
    colA.appendChild(card(book));
    var wait = el('div', 'nf-cmp-pick');
    wait.appendChild(el('p', null, T('لم تختر العمل الثاني بعد.', 'No second work yet.')));
    colB.appendChild(wait);

    var table = el('div', 'nf-cmp-table');
    table.hidden = true;
    box.appendChild(table);

    var picker = el('div', 'nf-cmp-picker');
    var input = el('input');
    input.type = 'search';
    input.placeholder = T('ابحث عن عمل ثانٍ بالعنوان أو المؤلف…', 'Search a second work by title or author…');
    picker.appendChild(input);
    var list = el('div', 'nf-cmp-list');
    picker.appendChild(list);
    box.appendChild(picker);

    var shelf = (book.genres && book.genres[0]) || (book.comic ? 'comics' : (book.lang === 'en' ? 'en-all' : 'general'));
    var sh = A.shelfById ? A.shelfById(shelf) : null;
    var pool = [];
    function renderList() {
      var needle = String(input.value || '').trim();
      list.innerHTML = '';
      var rows = pool.filter(function (b) {
        if (!b || !b.id || b.hidden || b.id === book.id) return false;
        if (!needle) return true;
        return (String(titleOf(b)) + ' ' + String(authorOf(b))).indexOf(needle) >= 0;
      }).slice(0, 12);
      if (!rows.length) { list.appendChild(el('p', 'nf-cmp-empty', T('لا نتائج مطابقة.', 'No matches.'))); return; }
      rows.forEach(function (b) {
        var btn = el('button', 'nf-cmp-item');
        btn.type = 'button';
        var im = document.createElement('img');
        im.alt = '';
        im.loading = 'lazy';
        im.src = U.coverOf(b);
        btn.appendChild(im);
        btn.appendChild(el('span', null, titleOf(b)));
        btn.addEventListener('click', function () { choose(b); });
        list.appendChild(btn);
      });
    }
    if (sh && A.loadRange) {
      A.loadRange(sh, 0, 80).then(function (rows) { pool = rows || []; renderList(); }).catch(function () {});
    }
    input.addEventListener('input', renderList);

    function choose(b) {
      colB.innerHTML = '';
      colB.appendChild(card(b));
      picker.hidden = true;
      table.hidden = false;
      table.innerHTML = '';
      var rows = [
        ['genre', T('التصنيف', 'Genre')],
        ['pages', T('الطول', 'Length')],
        ['state', T('الحالة', 'Status')],
        ['rating', s('rating')],
        ['mood', T('الانطباع', 'In one line')]
      ];
      var cells = {};
      rows.forEach(function (r) {
        var tr = el('div', 'nf-cmp-row');
        tr.appendChild(el('span', 'nf-cmp-label', r[1]));
        var a = el('span', 'nf-cmp-v', '…');
        var b2 = el('span', 'nf-cmp-v', '…');
        tr.appendChild(a);
        tr.appendChild(b2);
        table.appendChild(tr);
        cells[r[0]] = [a, b2];
      });
      var genreOf = function (x) {
        var g = (x.genres || [])[0];
        if (!g) return '—';
        return A.genreLabel ? A.genreLabel(g) : g;
      };
      cells.genre[0].textContent = genreOf(book);
      cells.genre[1].textContent = genreOf(b);
      /* Page count is often missing from item metadata, so fall back to the
         IIIF manifest the reader itself uses. */
      function pageCount(x) { return Promise.resolve(Number(x.pages || x.imagecount || 0)); }
      [book, b].forEach(function (x, i) {
        var t = titleOf(x);
        U.iaMeta(x.ident || x.id).then(function (m) {
          if (!m) { cells.state[i].textContent = '—'; cells.rating[i].textContent = U.ratingText(x.id) || s('noRating'); cells.mood[i].textContent = '—'; }
          else {
            cells.state[i].textContent = m.series ? (s('series') + ': ' + String(m.series).slice(0, 28)) : s('singleVolume');
            cells.rating[i].textContent = U.ratingText(x.id) || s('noRating');
            var d = plain(m.desc || '').trim();
            if (d && d.indexOf(t) === 0) d = d.slice(t.length).replace(/^[\s:،.-]+/, '');
            if (d) cells.mood[i].textContent = (d.split(/[.!؟\n]/)[0] || '').slice(0, 90);
            else if (A.fetchDescription) {
              A.fetchDescription(x).then(function (full) {
                var f = plain(full || '').trim();
                cells.mood[i].textContent = f ? (f.split(/[.!؟\n]/)[0] || '').slice(0, 90) : '—';
              }).catch(function () { cells.mood[i].textContent = '—'; });
            } else cells.mood[i].textContent = '—';
          }
        }).catch(function () {
          cells.state[i].textContent = '—'; cells.rating[i].textContent = U.ratingText(x.id) || s('noRating'); cells.mood[i].textContent = '—';
        });
        pageCount(x).then(function (n) {
          cells.pages[i].textContent = n > 1 ? num(n) + ' ' + s('pages') : '—';
        }).catch(function () { cells.pages[i].textContent = '—'; });
      });
    }

    document.body.appendChild(wrap);
    wrap.appendChild(box);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) wrap.remove(); });
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 30);
  }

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
    main.appendChild(page);

    /* The card that was tapped already holds the record: paint from it now and
       let the archive fill in the rest, so the page never shows a blank. */
    var pending = window.__nfPending;
    if (pending && pending.id === id && !pending._lite && (!C.publicLanguage || C.publicLanguage(pending))) {
      window.__nfPending = null;
      paint(page, pending);
    } else {
      var loading = el('div', 'nf-sec');
      loading.appendChild(el('p', 'nf-note', s('searching')));
      page.appendChild(loading);
    }

    A.resolveBook(id).then(function (book) {
      if (!book || (C.publicLanguage && !C.publicLanguage(book))) {
        page.innerHTML = '';
        var miss = el('div', 'nf-sec');
        miss.appendChild(el('p', 'nf-note', s('noResults')));
        var back = el('a', 'nf-btn is-ghost', 'RSM4BOOKS');
        back.href = '#/';
        miss.appendChild(back);
        page.appendChild(miss);
        return;
      }
      if (!page.isConnected) return;
      if (pending && pending === book && page.querySelector('.nf-title-hero')) return;
      if (window.__nfPending === pending) window.__nfPending = null;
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
    var inner = el('div', 'nf-title-inner');
    var artBox = U.art(Object.assign({}, book, { __strict: false }), 'nf-title-art');
    inner.appendChild(artBox);
    var bg = el('div', 'nf-hero-bg');
    hero.appendChild(bg);
    /* Mirror only a successfully painted cover, not an unverified first scan. */
    var syncBackdrop = function () {
      var state = artBox.getAttribute('data-cover'), image = artBox.querySelector('img');
      if (!image || (state !== 'archive' && state !== 'page')) { bg.replaceChildren(); return; }
      if (bg.firstChild && bg.firstChild.src === image.src) return;
      var backdrop = document.createElement('img');
      backdrop.alt = '';
      backdrop.src = image.currentSrc || image.src;
      bg.replaceChildren(backdrop);
    };
    if (!book.blank && typeof MutationObserver !== 'undefined') {
      var watchArt = new MutationObserver(function () { syncBackdrop(); if (artBox.hasAttribute('data-cover')) watchArt.disconnect(); });
      watchArt.observe(artBox, { attributes: true, attributeFilter: ['data-cover'] });
    }

    var copy = el('div', 'nf-title-copy');
    var back = el('a', 'nf-btn is-ghost');
    back.href = '#/';
    back.style.marginBottom = '16px';
    back.textContent = '→ RSM4BOOKS';
    copy.appendChild(back);
    copy.appendChild(el('h1', null, U.titleOf(book)));
    var subBits = [];
    if (book.author) subBits.push(book.author);
    if (book.year) subBits.push(String(book.year));
    copy.appendChild(el('div', 'nf-title-sub', subBits.join(' · ')));

    var meta = el('div', 'nf-title-meta');
    meta.appendChild(pill(readable ? s('free') : s('metaOnly'), readable ? 'is-ok' : 'is-off'));
    meta.appendChild(pill(s('searching')));
    copy.appendChild(meta);
    copy.appendChild(U.personalStars(book.id));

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
    if (readable) actions.appendChild(read);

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

    var cmpBtn = el('button', 'nf-btn is-ghost');
    cmpBtn.type = 'button';
    cmpBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 4v16M15 4v16"/></svg>';
    cmpBtn.appendChild(document.createTextNode(s('compare')));
    cmpBtn.addEventListener('click', function () { compareSheet(book); });
    actions.appendChild(cmpBtn);

    copy.appendChild(actions);
    var desc = el('p', 'nf-title-desc is-loading', s('searching'));
    copy.appendChild(desc);
    inner.appendChild(copy);
    hero.appendChild(inner);
    page.appendChild(hero);

    document.title = ((I.field ? I.field(book, 'title') : book.title) || 'RSM4BOOKS') + ' — RSM4BOOKS';
    try {
      var ogT = document.querySelector('meta[property="og:title"]');
      if (ogT) ogT.setAttribute('content', (I.field ? I.field(book, 'title') : book.title) || 'RSM4BOOKS');
      var ogI = document.querySelector('meta[property="og:image"]');
      if (ogI) ogI.setAttribute('content', U.coverOf(book));
    } catch (e) {}

    var settled = 0;
    function paintDesc(text) {
      desc.classList.remove('is-loading');
      desc.textContent = plain(text) || (isAr() ? 'لا يوجد وصف مسجل لهذا الكتاب.' : 'No description recorded for this book.');
    }
    /* Both lookups run on their own: a slow Wikipedia or a slow archive call
       must not hold the other one hostage. */
    if (A.fetchDescription) {
      A.fetchDescription(book).then(function (t) { if (t) paintDesc(t); }).catch(function () {});
    }
    setTimeout(function () { if (desc.classList.contains('is-loading')) paintDesc(''); }, 6000);
    U.iaMeta(book.ident || book.id).then(function (m) {
      if (!m) { if (desc.classList.contains('is-loading')) paintDesc(''); return; }
      if (desc.classList.contains('is-loading') && m.desc) paintDesc(m.desc);
      meta.innerHTML = '';
      meta.appendChild(pill(readable ? s('free') : s('metaOnly'), readable ? 'is-ok' : 'is-off'));
      if (m && m.pages > 1) meta.appendChild(pill(num(m.pages) + ' ' + s('pages')));
      if (m && m.lang) meta.appendChild(pill(m.lang.toUpperCase()));
      if (book.year) meta.appendChild(pill(String(book.year)));
      (book.genres || []).slice(0, 3).forEach(function (g) {
        meta.appendChild(pill(A.genreLabel ? A.genreLabel(g) : g));
      });
      if (m && m.series) meta.appendChild(pill(s('series') + ': ' + m.series.slice(0, 40)));
      page.appendChild(volumesSection(m, book));
      addAuthorRow(page, book);
      addSimilarRow(page, book);
      try { document.dispatchEvent(new CustomEvent('rsm4u:title', { detail: { book: book, page: page } })); } catch (e) {}
    }).catch(function () {
      if (desc.classList.contains('is-loading')) paintDesc('');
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

/* ---------- audiobooks: native player, no media fetch or external navigation ---------- */
(function () {
  'use strict';
  var I = window.RSMi18n, A = window.RSMapp, U = window.RSMnf._util;
  var el = U.el;
  function text(ar, en) { return I.getLang() === 'ar' ? ar : en; }
  var duration = U.audioDuration;
  function validUrl(candidate) {
    try {
      var u = new URL(candidate);
      return u.protocol === 'https:' && u.hostname.endsWith('.archive.org') && !u.username && !u.password ? u.href : '';
    } catch (e) { return ''; }
  }
  function tracks(book) {
    return (book.audio && Array.isArray(book.audio.t) ? book.audio.t : []).filter(function (t) {
      return Array.isArray(t) && typeof t[1] === 'string' && validUrl(t[1]);
    });
  }
  function renderAudioShelf(main) {
    var shelf = A.shelfById('audio');
    var page = el('section', 'page');
    var head = el('div', 'results-head');
    head.appendChild(el('h1', 'results-title', text('روايات مسموعة', 'Audiobooks')));
    head.appendChild(el('p', 'shelf-line', text('تسجيلات تُستمع إليها داخل الموقع، مع إمكان اختيار المسار.', 'Recordings you can play here, with a selectable track list.')));
    page.appendChild(head);
    var grid = el('div', 'nf-results'); page.appendChild(grid);
    var note = el('p', 'nf-note'); note.setAttribute('role', 'status'); page.appendChild(note);
    var more = el('button', 'nf-btn is-ghost', text('عرض المزيد', 'Show more')); more.type = 'button'; page.appendChild(more);
    main.replaceChildren(page);
    if (!shelf || !shelf.count) { note.textContent = text('لا توجد تسجيلات متاحة بعد.', 'No recordings are available yet.'); more.hidden = true; return; }
    var countLine = el('p', 'results-count'); head.appendChild(countLine);
    var shown = 0;
    var offset = 0;
    function load() {
      if (more.disabled || offset >= shelf.count) return;
      more.disabled = true; note.textContent = text('جارٍ التحميل…', 'Loading…');
      var limit = Math.min(36, shelf.count - offset);
      A.loadRange(shelf, offset, limit).then(function (books) {
        if (!page.isConnected) return;
        var frag = document.createDocumentFragment();
        books.forEach(function (b) {
          if (b.humanQualityReviewed !== true || b.lang !== 'ar' || !b.playable || !tracks(b).length) return;
          frag.appendChild(U.nfCard(b)); shown++;
        });
        grid.appendChild(frag); offset += limit;
        countLine.textContent = shown ? U.num(shown) + ' ' + text('تسجيل معروض', 'recordings shown') : '';
        more.hidden = offset >= shelf.count;
        note.textContent = !shown && more.hidden ? text('لا توجد روايات عربية مسموعة بعد.', 'No Arabic audiobooks are available yet.') : '';
      }).catch(function () { note.textContent = text('تعذر تحميل التسجيلات. حاول مجددًا.', 'Could not load recordings. Try again.'); })
        .finally(function () { more.disabled = false; });
    }
    more.addEventListener('click', load); load();
  }
  function renderAudioTitle(main, id) {
    var page = el('section', 'page nf-audio');
    var back = el('a', 'nf-btn is-ghost', text('روايات مسموعة', 'Audiobooks')); back.href = '#/shelf/audio'; page.appendChild(back);
    var status = el('p', 'nf-note', text('جارٍ تحميل التسجيل…', 'Loading recording…')); status.setAttribute('role', 'status'); page.appendChild(status);
    main.replaceChildren(page);
    A.resolveBook(id).then(function (b) {
      if (!page.isConnected) return;
      var list = b && b.humanQualityReviewed === true && b.lang === 'ar' && b.playable ? tracks(b) : [];
      if (!list.length) { status.textContent = text('لا يتوفر تسجيل قابل للتشغيل.', 'No playable recording is available.'); return; }
      var summary = el('div', 'nf-audio-heading'); summary.appendChild(U.art(b, 'nf-title-art'));
      var copy = el('div'); copy.appendChild(el('h1', 'results-title', U.titleOf(b)));
      if (b.author) copy.appendChild(el('p', 'nf-title-sub', b.author));
      copy.appendChild(el('p', 'nf-note', [duration(b.audio.d), U.num(list.length) + ' ' + text('مسار', 'tracks')].filter(Boolean).join(' · ')));
      copy.appendChild(U.personalStars(b.id));
      summary.appendChild(copy); page.insertBefore(summary, status);
      var player = el('audio'); player.controls = true; player.preload = 'none';
      player.setAttribute('aria-label', text('مشغل الرواية المسموعة', 'Audiobook player'));
      page.insertBefore(player, status);
      var chapters = el('ol', 'nf-audio-tracks'), buttons = [];
      page.appendChild(el('h2', null, text('المسارات', 'Tracks'))); page.appendChild(chapters);
      var active = -1;
      function select(index, play) {
        if (index < 0 || index >= list.length) return;
        var t = list[index]; active = index;
        buttons.forEach(function (btn, i) { if (i === index) btn.setAttribute('aria-current', 'true'); else btn.removeAttribute('aria-current'); });
        status.textContent = text('المسار الحالي: ', 'Current track: ') + (t[0] || U.num(index + 1));
        var url = validUrl(t[1]);
        if (player.src !== url) player.src = url;
        if (play) player.play().catch(function (e) {
          if (active === index && e.name !== 'AbortError') status.textContent = text('تعذر بدء التشغيل. جرّب زر التشغيل أو اختر مسارًا آخر.', 'Could not start playback. Try Play or choose another track.');
        });
      }
      list.forEach(function (t, i) {
        var row = el('li'), btn = el('button', 'nf-btn is-ghost', t[0] || text('مسار ', 'Track ') + U.num(i + 1)); btn.type = 'button';
        var length = duration(t[2]); if (length) { var time = el('span', null, length); time.dir = 'ltr'; btn.appendChild(time); }
        btn.addEventListener('click', function () { select(i, true); }); buttons.push(btn); row.appendChild(btn); chapters.appendChild(row);
      });
      player.addEventListener('ended', function () {
        if (active + 1 < list.length) select(active + 1, true);
        else status.textContent = text('انتهى التسجيل.', 'Recording finished.');
      });
      player.addEventListener('error', function () { status.textContent = text('تعذّر تحميل هذا المسار. اختر مسارًا آخر أو حاول مجددًا.', 'Could not load this track. Try again or choose another track.'); });
      var autoplay = window.__nfAudioStart === id;
      window.__nfAudioStart = null;
      select(0, autoplay);
    }).catch(function () { if (page.isConnected) status.textContent = text('تعذر تحميل التسجيل.', 'Could not load the recording.'); });
  }
  window.RSMnf.renderAudioShelf = renderAudioShelf;
  window.RSMnf.renderAudioTitle = renderAudioTitle;
})();

/* ---------- search page ---------- */
(function () {
  'use strict';
  var I = window.RSMi18n, C = window.RSMcat, A = window.RSMapp;
  var U = window.RSMnf._util;
  var el = U.el, s = U.s, num = U.num;
  var plain = U.plain || function (x) { return String(x || ''); };

  var st = { q: '', cat: '', lang: '', status: '', age: '', sort: 'rel', seq: 0, iaPage: 1 };

  /* One-edit-away matching, so a wrong or missing letter still finds the book. */
  function within1(a, b) {
    if (a === b) return true;
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    var i = 0, j = 0, diff = 0;
    while (i < la && j < lb) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++diff > 1) return false;
      if (la > lb) i++;
      else if (lb > la) j++;
      else { i++; j++; }
    }
    return true;
  }

  function fuzzy(entries, needle) {
    if (needle.length < 4) return [];
    var out = [];
    for (var i = 0; i < entries.length && out.length < 40; i++) {
      var e = entries[i];
      if (!e || !e[2]) continue;
      var words = C.norm(e[0]).split(' ');
      var hit = false;
      for (var w = 0; w < words.length && !hit; w++) {
        if (words[w].length >= 3 && within1(words[w], needle)) hit = true;
      }
      if (!hit && C.norm(e[1] || '')) {
        var aw = C.norm(e[1]).split(' ');
        for (var k = 0; k < aw.length && !hit; k++) if (aw[k].length >= 4 && within1(aw[k], needle)) hit = true;
      }
      if (hit) out.push(e);
    }
    return out;
  }

  function langOf(e) {
    if (e[4] === 'e') return 'en';
    if (e[4] === 'a') return 'ar';
    return /[\u0600-\u06FF]/.test(String(e[0] || '')) ? 'ar' : 'en';
  }
  function ageOf(e) { return e[6] === 'c' ? 'kids' : ''; }
  function popOf(e) { return typeof e[7] === 'number' ? e[7] : 5; }

  function keep(e) {
    if ((!C.SHOW_ENGLISH_BOOKS && langOf(e) === 'en') || e[10] !== 1 || (C.shelfFromCode && C.shelfFromCode(e[5]) === 'morocco-law')) return false;
    if (st.status === 'free' && e[3] === 0) return false;
    var audio = String(e[2]).indexOf('ia-audio:') === 0;
    if (audio && (langOf(e) !== 'ar' || e[11] !== 1)) return false;
    if (st.status === 'audio' && !audio) return false;
    if (st.status === 'meta' && (e[3] !== 0 || audio)) return false;
    if (st.lang && langOf(e) !== st.lang) return false;
    if (st.cat && typeof e[5] === 'number' && C.shelfFromCode && C.shelfFromCode(e[5]) !== st.cat) return false;
    if (st.age === 'kids' && ageOf(e) !== 'kids') return false;
    if (st.age === 'unknown' && ageOf(e) === 'kids') return false;
    return true;
  }

  function sortHits(list) {
    if (st.sort === 'popular') list.sort(function (a, b) { return popOf(b) - popOf(a); });
    if (st.sort === 'title') list.sort(function (a, b) { return C.norm(a[0]).localeCompare(C.norm(b[0])); });
    if (st.sort === 'author') list.sort(function (a, b) { return C.norm(a[1] || '').localeCompare(C.norm(b[1] || '')); });
    return list;
  }

  function renderSearch(main, q) {
    main.innerHTML = '';
    st.q = q || '';
    st.seq++;
    var wrap = el('section', 'nf-search');
    var box = el('div', 'nf-search-box');
    box.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"></circle><line x1="16.5" y1="16.5" x2="21" y2="21"></line></svg>';
    var input = el('input');
    input.type = 'search';
    input.value = st.q;
    input.placeholder = s('searchPlaceholder');
    input.setAttribute('enterkeyhint', 'search');
    input.setAttribute('aria-label', s('searchTitle'));
    input.setAttribute('autocomplete', 'off');
    box.appendChild(input);
    wrap.appendChild(box);

    var suggest = el('div', 'nf-suggest');
    suggest.hidden = true;
    wrap.appendChild(suggest);

    var filters = el('div', 'nf-filters');
    function select(label, options, onPick, current) {
      var sel = el('select');
      sel.setAttribute('aria-label', label);
      options.forEach(function (p) {
        var o = el('option', null, p[0]);
        o.value = p[1];
        if (p[1] === current) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () { onPick(sel.value); });
      filters.appendChild(sel);
      return sel;
    }
    var catOptions = [[s('cat') + ': ' + s('all'), '']];
    ((A.state.manifest && A.state.manifest.shelves) || []).forEach(function (sh) {
      catOptions.push([(I.getLang() === 'ar' ? sh.ar : sh.en) + ' (' + num(sh.count) + ')', sh.id]);
    });
    select(s('cat'), catOptions, function (v) { st.cat = v; run(); }, st.cat);
    select(s('lang'), [[s('lang') + ': ' + s('all'), ''], [s('arabic'), 'ar'], [s('english'), 'en']], function (v) { st.lang = v; run(); }, st.lang);
    select(isAr() ? 'العمر' : 'Age', [[isAr() ? 'العمر: الكل' : 'Age: all', ''], [isAr() ? 'أطفال' : 'Children', 'kids'], [isAr() ? 'غير محدد' : 'Unlabelled', 'unknown']], function (v) { st.age = v; run(); }, st.age);
    select(s('status'), [[s('status') + ': ' + s('all'), ''], [isAr() ? 'كتب للقراءة' : 'Books to read', 'free'], [isAr() ? 'مسموع' : 'Audio', 'audio']], function (v) { st.status = v; run(); }, st.status);
    select(isAr() ? 'ترتيب' : 'Sort', [[isAr() ? 'الأدق أولاً' : 'Relevance', 'rel'], [isAr() ? 'الأكثر قراءة' : 'Most read', 'popular'], [isAr() ? 'حسب العنوان' : 'Title', 'title'], [isAr() ? 'حسب المؤلف' : 'Author', 'author']], function (v) { st.sort = v; run(); }, st.sort);
    wrap.appendChild(filters);

    var count = el('p', 'nf-search-count', s('searching'));
    wrap.appendChild(count);
    var grid = el('div', 'nf-results');
    wrap.appendChild(grid);

    main.appendChild(wrap);

    function isAr() { return I.getLang() === 'ar'; }

    /* --- suggestions: reuse the letter files already fetched --- */
    var sugTimer = null;
    function showSuggest(entries, needle) {
      suggest.innerHTML = '';
      if (!entries.length || !needle) { suggest.hidden = true; return; }
      var seen = {};
      var rows = 0;
      entries.slice(0, 60).forEach(function (e) {
        if (rows >= 7) return;
        var title = String(e[0] || '');
        if (seen[C.norm(title)]) return;
        seen[C.norm(title)] = 1;
        rows++;
        var b = el('button', 'nf-suggest-row');
        b.type = 'button';
        b.appendChild(el('span', null, title));
        if (e[1]) b.appendChild(el('small', null, e[1]));
        b.addEventListener('click', function () {
          input.value = title;
          st.q = title;
          suggest.hidden = true;
          run();
        });
        suggest.appendChild(b);
      });
      suggest.hidden = !rows;
    }

    /* --- local search --- */
    function run() {
      var seq = ++st.seq;
      var needle = (C.searchFold || C.norm)(st.q);
      if (!needle) {
        count.textContent = '';
        grid.innerHTML = '';
        suggest.hidden = true;
        return;
      }
      var local = (A.state.verifiedEditions || []).map(function (b) {
        return [b.title,b.author,b.id,1,b.ar?'a':'e',C.shelfCode((b.genres || [])[0] || 'en-all'),'',0,'',0,1,0,[b.titleLatin,b.authorLatin,b.desc,(b.genres || []).join(' ')].filter(Boolean).join(' ')];
      });
      var early = C.search(st.q,[local]).filter(keep);
      if (early.length) paint(early); else count.textContent = s('searching');
      A.doSearch(st.q).then(function (hits) {
        if (seq !== st.seq) return;
        var kept = C.search(st.q,[local,hits]).filter(keep);
        /* One wrong letter: widen to one-edit matches before saying nothing. */
        if (!kept.length && needle.indexOf(' ') < 0 && needle.length >= 4) {
          var extra = fuzzy(hits.length ? hits : [], needle);
          if (!extra.length) {
            var buckets = C.bucketsFor(st.q, 4).map(function (b) { return C.qName(b); });
            Promise.all(buckets.map(function (f) { return fetch(f, { cache: 'force-cache' }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }); }))
              .then(function (files) {
                if (seq !== st.seq) return;
                var pool = [];
                files.forEach(function (f) { pool = pool.concat(f || []); });
                extra = fuzzy(pool, needle).filter(keep);
                paint(kept.concat(extra));
              });
            return;
          }
          kept = kept.concat(extra.filter(keep));
        }
        paint(kept);
      }).catch(function () {
        if (seq !== st.seq) return;
        count.textContent = '';
        grid.innerHTML = '';
        grid.appendChild(el('p', 'nf-note', s('noResults')));
      });
    }

    function paint(hits) {
      var seen = {};
      var uniq = [];
      hits.forEach(function (e) { if (!seen[e[2]]) { seen[e[2]] = 1; uniq.push(e); } });
      sortHits(uniq);
      count.textContent = num(uniq.length) + ' ' + s('results');
      grid.innerHTML = '';
      if (!uniq.length) { grid.appendChild(el('p', 'nf-note', s('noResults'))); }
      var frag = document.createDocumentFragment();
      uniq.slice(0, 90).forEach(function (e) {
        /* The index entry may carry a trailing ninth field: "b" means the build
           measured this cover as blank, so the card draws its typographic cover
           and never requests the image. Eight-field entries behave as before. */
        var blank = e[8] === 'b';
        frag.appendChild(U.nfCard((A.state.verifiedEditions || []).find(function(b){return b.id===e[2];}) || { id: e[2], ident: e[2], src: 'ia', title: e[0], author: e[1], _lite: true, _rd: e[3] !== 0, _rightsVerified: e[10] === 1, blank: blank, hasText: e[9] === 1, playable: String(e[2]).indexOf('ia-audio:') === 0 }));
      });
      grid.appendChild(frag);
    }

    var timer = null;
    input.addEventListener('input', function () {
      clearTimeout(timer);
      var value = input.value;
      timer = setTimeout(function () {
        st.q = value.trim();
        try { history.replaceState(null, '', '#/search?q=' + encodeURIComponent(st.q)); } catch (e) {}
        if (st.q.length >= 2) {
          clearTimeout(sugTimer);
          sugTimer = setTimeout(function () {
            A.doSearch(st.q).then(function (hits) { if (input.value.trim() === st.q) showSuggest(hits.filter(keep), C.norm(st.q)); }).catch(function () {});
          }, 260);
        } else suggest.hidden = true;
        run();
      }, 140);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); st.q = input.value.trim(); suggest.hidden = true; run(); }
      if (e.key === 'Escape') suggest.hidden = true;
    });

    run();
    if (!q) setTimeout(function () { input.focus(); }, 60);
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
      Promise.all(p.list.map(function (x) { return window.RSMapp.resolveBook(x.id); })).then(function (books) { books.filter(window.RSMapp.isReadable).forEach(function (b) { grid.appendChild(U.nfCard(b)); }); if (!grid.childNodes.length) grid.appendChild(el('p', 'nf-note', s('noList'))); });
      return;
    }
    var all = readJson('rsm4u.progress.v1', {}) || {};
    var ids = Object.keys(all).sort(function (a, b) { return (all[b].ts || 0) - (all[a].ts || 0); });
    if (!ids.length) { grid.appendChild(el('p', 'nf-note', s('noHistory'))); return; }
    Promise.all(ids.slice(0, 100).map(function (id) { return window.RSMapp.resolveBook(id); })).then(function (books) { books.filter(window.RSMapp.isReadable).forEach(function (b) { grid.appendChild(U.nfCard(b)); }); if (!grid.childNodes.length) grid.appendChild(el('p', 'nf-note', s('noHistory'))); });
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
      if (route.view === 'shelf' && route.id === 'audio') { window.RSMnf.renderAudioShelf(main); return true; }
      if (route.view === 'shelf' && (window.RSMnf.isCuratedShelf(route.id) || !A.shelfById(route.id))) { window.RSMnf.renderCuratedShelf(main, route.id); return true; }
      if (route.view === 'search') { window.RSMnf.renderSearch(main, route.q); return true; }
      if (route.view === 'book') {
        var id = String(route.id || '');
        if (id.indexOf('ia-audio:') === 0) { window.RSMnf.renderAudioTitle(main, id); return true; }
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
