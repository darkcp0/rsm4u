/* RSM4U — backend layer (Supabase) behind the interface.

   Optional by design: if supabase.js is missing, blocked or the network is
   down, every function here no-ops and the site keeps working exactly as it
   does without an account. The local profile in localStorage stays the source
   of truth while signed out, and is merged with the database on first sign-in. */
(function () {
  'use strict';
  var B = window.RSM4UBackend;
  if (!B) return;
  var U = window.RSMnf && window.RSMnf._util;
  var I = window.RSMi18n;
  if (!U) return;
  var el = U.el, toast = U.toast;

  function ar() { return !!(I && I.getLang && I.getLang() === 'ar'); }
  function t(a, e) { return ar() ? a : e; }

  /* ---------------- sign in / out ---------------- */
  function authButton() {
    var bar = document.querySelector('.header-bar');
    if (!bar) return null;
    var btn = document.getElementById('nf-auth');
    if (!btn) {
      btn = el('button', 'nf-btn is-ghost nf-auth-mini');
      btn.id = 'nf-auth';
      btn.type = 'button';
      btn.style.padding = '6px 9px';
      btn.style.fontSize = '13px';
      var anchor = bar.querySelector('.nf-avatar');
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(btn, anchor);
      else bar.appendChild(btn);
      btn.addEventListener('click', openAuthSheet);
    }
    return btn;
  }

  function paintAuth() {
    var btn = authButton();
    if (!btn) return;
    var user = B.auth.user && B.auth.user();
    /* A discreet icon: signed in shows the initial, signed out a person glyph.
       No signup prompts, no labels in the header. */
    if (user) {
      var name = (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || user.email || '?';
      var unread = (B.status && B.status().unread) || 0;
      btn.textContent = String(name).trim().charAt(0).toUpperCase() + (unread > 0 ? '•' : '');
      btn.classList.add('is-on');
      btn.title = String(name);
    } else {
      btn.textContent = '👤';
      btn.classList.remove('is-on');
      btn.title = t('الحساب', 'Account');
    }
  }

  function openAuthSheet() {
    var old = document.querySelector('.nf-auth-wrap');
    if (old) old.remove();
    var wrap = el('div', 'nf-sheet-wrap');
    var box = el('div', 'nf-sheet');
    box.style.position = 'relative';
    var user = B.auth.user && B.auth.user();

    box.appendChild(el('h2', null, user ? t('حسابك', 'Your account') : t('دخول', 'Sign in')));
    if (user) {
      box.appendChild(el('p', 'nf-note', user.email || ''));
      var out = el('button', 'nf-btn is-ghost', t('خروج', 'Sign out'));
      out.type = 'button';
      out.style.marginTop = '14px';
      out.addEventListener('click', function () {
        B.auth.signOut();
        wrap.remove();
        paintAuth();
        toast(t('تم تسجيل الخروج', 'Signed out'));
      });
      box.appendChild(out);
    } else {
      box.appendChild(el('p', 'nf-note', t('سجّل الدخول لحفظ قائمتك وتقدمك في السحابة، وكتابة التعليقات.', 'Sign in to sync My List and your progress, and to comment.')));
      var f = el('div', 'nf-field');
      f.appendChild(el('label', null, t('البريد الإلكتروني', 'Email')));
      var input = el('input');
      input.type = 'email';
      input.placeholder = 'you@example.com';
      f.appendChild(input);
      box.appendChild(f);
      var send = el('button', 'nf-btn is-accent', t('أرسل لي رابط الدخول', 'Email me a sign-in link'));
      send.type = 'button';
      send.style.marginTop = '12px';
      var msg = el('p', 'nf-note');
      send.addEventListener('click', function () {
        var email = (input.value || '').trim();
        if (!email) { msg.textContent = t('أدخول بريدًا صحيحًا.', 'Enter a valid email.'); return; }
        msg.textContent = t('جارٍ الإرسال…', 'Sending…');
        B.auth.signInWithMagicLink(email).then(function () {
          msg.textContent = t('تحقق من بريدك؛ أرسلنا إليك رابط الدخول.', 'Check your inbox for the sign-in link.');
        }).catch(function (e) {
          msg.textContent = t('تعذر الإرسال: ', 'Could not send: ') + (e && e.message ? e.message : 'error');
        });
      });
      box.appendChild(send);
      box.appendChild(msg);

      /* email + password (a real account, not a link) */
      var f2 = el('div', 'nf-field');
      f2.appendChild(el('label', null, t('أو بكلمة المرور', 'Or with a password')));
      var pw = el('input');
      pw.type = 'password';
      pw.placeholder = '••••••••';
      pw.autocomplete = 'current-password';
      f2.appendChild(pw);
      box.appendChild(f2);
      var pwBtn = el('button', 'nf-btn is-ghost', t('الدخول بكلمة المرور', 'Sign in with password'));
      pwBtn.type = 'button';
      pwBtn.style.marginTop = '8px';
      var pwMsg = el('p', 'nf-note');
      pwBtn.addEventListener('click', function () {
        var email = (input.value || '').trim();
        if (!email || !pw.value) { pwMsg.textContent = t('أدخول البريد وكلمة المرور.', 'Enter email and password.'); return; }
        pwMsg.textContent = t('جارٍ الدخول…', 'Signing in…');
        (B.auth.signInWithPassword ? B.auth.signInWithPassword(email, pw.value) : Promise.reject(new Error('not supported')))
          .then(function () { pwMsg.textContent = ''; wrap.remove(); paintAuth(); toast(t('أهلًا بك', 'Signed in')); })
          .catch(function (e) { pwMsg.textContent = t('تعذر الدخول: ', 'Failed: ') + (e && e.message ? e.message : 'error'); });
      });
      box.appendChild(pwBtn);
      box.appendChild(pwMsg);

      var gh = el('button', 'nf-btn is-ghost', 'GitHub');
      gh.type = 'button';
      gh.style.marginTop = '10px';
      gh.addEventListener('click', function () {
        B.auth.signInWithGitHub().catch(function (e) {
          msg.textContent = t('GitHub ما متوفرش: ', 'GitHub is not configured: ') + (e && e.message ? e.message : 'error');
        });
      });
      box.appendChild(gh);
      box.appendChild(el('p', 'nf-note', t('بلا حساب، كلشي كيخدم مفتحيًا فهاد الجهاز.', 'Without an account everything still works, locally on this device.')));
    }

    var close = el('button', 'nf-btn is-ghost nf-sheet-close', '✕');
    close.type = 'button';
    close.addEventListener('click', function () { wrap.remove(); });
    box.appendChild(close);
    wrap.appendChild(box);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
  }

  /* ---------------- My List sync ---------------- */
  function mergeRemoteList() {
    if (!B.auth.user || !B.auth.user()) return;
    B.myList.all().then(function (ids) {
      if (!ids || !ids.length) return;
      var p = U.profile();
      var known = {};
      p.list.forEach(function (x) { known[x.id] = 1; });
      var missing = ids.filter(function (id) { return !known[id]; });
      if (!missing.length) return;
      Promise.all(missing.slice(0, 40).map(function (id) {
        return window.RSMapp && window.RSMapp.resolveBook ? window.RSMapp.resolveBook(id).catch(function () { return null; }) : null;
      })).then(function (books) {
        var p2 = U.profile();
        books.forEach(function (b) {
          if (!b) return;
          if (p2.list.some(function (x) { return x.id === b.id; })) return;
          p2.list.push({ id: b.id, title: b.title || '', author: b.author || '', cover: U.coverOf(b), ts: Date.now() });
        });
        U.saveProfile(p2);
        document.dispatchEvent(new CustomEvent('rsm4u:list'));
      });
    }).catch(function () {});
  }

  /* Every local list change is mirrored to the database when signed in. */
  var baseToggle = U.toggleList;
  U.toggleList = function (book) {
    var added = baseToggle(book);
    try {
      if (B.auth.user && B.auth.user()) {
        if (added) B.myList.add(book.id);
        else B.myList.remove(book.id);
      }
    } catch (e) {}
    return added;
  };

  /* Reading position: local first, then the database. */
  var baseSave = U.saveProgress;
  U.saveProgress = function (id, rec) {
    baseSave(id, rec);
    try {
      if (B.progress && rec && rec.page != null) {
        B.progress.set(id, rec.page, rec.pct != null ? rec.pct : (rec.total ? rec.page / rec.total : 0));
      }
    } catch (e) {}
  };

  function boot() {
    paintAuth();
    /* Anything the reader wrote while signed out is flushed once the session
       is restored, so a queued page turn lands in the database. */
    try { B.auth.onChange(function () { if (B.progress && B.progress.flush) B.progress.flush(); }); } catch (e) {}
    try { if (B.progress && B.progress.flush) B.progress.flush(); } catch (e) {}
    try { B.auth.onChange(function () { paintAuth(); mergeRemoteList(); }); } catch (e) {}
    try { B.notifications.onChange(function (n) { paintAuth(); }); } catch (e) {}
    if (B.auth.user && B.auth.user()) mergeRemoteList();
  }

  window.RSMnfBackend = { boot: boot, paintAuth: paintAuth, mergeRemoteList: mergeRemoteList };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

/* ---------- title page: AI summary, reviews, comments ---------- */
(function () {
  'use strict';
  var B = window.RSM4UBackend;
  var U = window.RSMnf && window.RSMnf._util;
  var I = window.RSMi18n;
  if (!B || !U) return;
  var el = U.el;
  function ar() { return !!(I && I.getLang && I.getLang() === 'ar'); }
  function t(a, e) { return ar() ? a : e; }
  function signedIn() { return !!(B.auth.user && B.auth.user()); }

  function section(title) {
    var sec = el('div', 'nf-sec');
    sec.appendChild(el('h2', null, title));
    return sec;
  }

  /* --- AI summary: spoiler-free, one call, clear failure states --- */
  function mountAI(page, book) {
    var sec = section(t('ملخص بلا حرق', 'Spoiler-free summary'));
    var btn = el('button', 'nf-btn is-ghost', t('ولّد ملخص', 'Generate summary'));
    btn.type = 'button';
    var out = el('p', 'nf-note');
    if (!signedIn()) {
      btn.disabled = true;
      btn.style.opacity = '.55';
      out.textContent = t('سجّل الدخول لاستخدام هذه الميزة.', 'Sign in to use this.');
    }
    btn.addEventListener('click', function () {
      btn.disabled = true;
      out.textContent = t('جارٍ الكتابة…', 'Writing…');
      B.ai.summary({ title: book.title, author: book.author, excerpt: (book.desc || book.first || '').slice(0, 1200), lang: ar() ? 'ar' : 'en' })
        .then(function (res) {
          btn.disabled = false;
          if (res && res.text) { out.textContent = res.text; out.classList.remove('nf-note'); }
          else out.textContent = t('تعذر توليد الملخص: ', 'Could not generate: ') + ((res && (res.message || res.error)) || 'error');
        })
        .catch(function () { btn.disabled = false; out.textContent = t('تعذر الوصول إلى الخدمة.', 'The service did not answer.'); });
    });
    sec.appendChild(btn);
    sec.appendChild(out);
    page.appendChild(sec);
  }

  /* --- multi-criteria reviews + helpful vote --- */
  function mountReviews(page, book) {
    var sec = section(t('تقييمات القراء', 'Reader reviews'));
    var list = el('div', 'nf-list');
    sec.appendChild(list);
    var form = el('div', 'nf-field');
    var scores = {};
    [['story', t('القصة', 'Story')], ['style', t('الأسلوب / الرسم', 'Style / art')], ['translation', t('الترجمة', 'Translation')]].forEach(function (pair) {
      var row = el('div', 'nf-title-meta');
      row.appendChild(el('span', 'nf-pill', pair[1]));
      var sel = el('select');
      sel.style.cssText = 'font:inherit;font-size:12.5px;padding:4px 8px;border-radius:8px;background:var(--panel);border:1px solid var(--line);color:var(--text)';
      ['', '1', '2', '3', '4', '5'].forEach(function (v) { var o = el('option', null, v || '—'); o.value = v; sel.appendChild(o); });
      sel.addEventListener('change', function () { scores[pair[0]] = parseInt(sel.value, 10) || 0; });
      row.appendChild(sel);
      form.appendChild(row);
    });
    var text = el('input');
    text.type = 'text';
    text.placeholder = t('رأيك في جملة', 'Your review in a line');
    form.appendChild(text);
    var save = el('button', 'nf-btn is-accent', t('حفظ التقييم', 'Save review'));
    save.type = 'button';
    save.style.marginTop = '10px';
    save.addEventListener('click', function () {
      if (!signedIn()) { U.toast(t('سجّل الدخول', 'Sign in first')); return; }
      B.reviews.save(book.id, scores, (text.value || '').trim()).then(function () {
        U.toast(t('تم حفظ التقييم', 'Review saved'));
        text.value = '';
        load();
      }).catch(function () { U.toast(t('تعذر الحفظ', 'Could not save')); });
    });
    form.appendChild(save);
    sec.appendChild(form);

    function load() {
      B.reviews.list(book.id).then(function (rows) {
        var data = (rows && (rows.data || rows)) || [];
        list.innerHTML = '';
        if (!data.length) { list.appendChild(el('p', 'nf-note', t('لا توجد تقييمات بعد.', 'No reviews yet.'))); return; }
        data.slice(0, 12).forEach(function (r) {
          var row = el('div', 'nf-list-row');
          var g = el('div', 'grow');
          var who = (r.profiles && (r.profiles.display_name || r.profiles.email)) || t('قارئ', 'Reader');
          var avg = Math.round((((r.story || 0) + (r.style || 0) + (r.translation || 0)) / 3) * 10) / 10;
          g.appendChild(el('b', null, who + ' · ★ ' + avg));
          if (r.text) g.appendChild(el('span', null, String(r.text).slice(0, 160)));
          row.appendChild(g);
          var voteCount = Array.isArray(r.review_votes) ? r.review_votes.length : (r.helpful || 0);
          var vote = el('button', 'nf-mini', '👍 ' + voteCount);
          vote.type = 'button';
          vote.addEventListener('click', function () {
            if (!signedIn()) { U.toast(t('سجّل الدخول', 'Sign in first')); return; }
            B.reviews.vote(r.id, true).then(load).catch(function () {});
          });
          row.appendChild(vote);
          list.appendChild(row);
        });
      }).catch(function () { list.innerHTML = ''; });
    }
    load();
    page.appendChild(sec);
  }

  /* --- comments with replies --- */
  function mountComments(page, book) {
    var sec = section(t('النقاش', 'Discussion'));
    var list = el('div', 'nf-list');
    var composer = el('div', 'nf-field');
    var input = el('input');
    input.type = 'text';
    input.placeholder = signedIn() ? t('اكتب تعليقًا…', 'Write a comment…') : t('سجّل الدخول للتعليق', 'Sign in to comment');
    composer.appendChild(input);
    var send = el('button', 'nf-btn is-accent', t('إرسال', 'Send'));
    send.type = 'button';
    send.style.marginTop = '8px';
    var replyTo = null;
    send.addEventListener('click', function () {
      if (!signedIn()) { U.toast(t('سجّل الدخول', 'Sign in first')); return; }
      var text = (input.value || '').trim();
      if (!text) return;
      var job = replyTo ? B.comments.add(book.id, text, null, replyTo) : B.comments.add(book.id, text, null);
      job.then(function () {
        input.value = '';
        replyTo = null;
        input.placeholder = t('اكتب تعليقًا…', 'Write a comment…');
        load();
      }).catch(function (e) { U.toast(t('ما تإرسالش: ', 'Not sent: ') + (e && e.message ? e.message : 'error')); });
    });
    composer.appendChild(send);
    sec.appendChild(composer);
    sec.appendChild(list);

    function load() {
      B.comments.list(book.id, null).then(function (rows) {
        var data = (rows && (rows.data || rows)) || [];
        list.innerHTML = '';
        if (!data.length) { list.appendChild(el('p', 'nf-note', t('لا توجد تعليقات بعد.', 'No comments yet.'))); return; }
        var tops = data.filter(function (c) { return !c.parent_id; });
        tops.slice(0, 20).forEach(function (c) {
          list.appendChild(commentRow(c, data, 0));
        });
      }).catch(function () { list.innerHTML = ''; });
    }

    function commentRow(c, all, depth) {
      var row = el('div', 'nf-list-row');
      if (depth) row.style.marginInlineStart = '22px';
      var g = el('div', 'grow');
      var who = (c.profiles && (c.profiles.display_name || c.profiles.email)) || t('قارئ', 'Reader');
      g.appendChild(el('b', null, who));
      g.appendChild(el('span', null, String(c.text || '').slice(0, 240)));
      row.appendChild(g);
      var reply = el('button', 'nf-mini', t('رد', 'Reply'));
      reply.type = 'button';
      reply.addEventListener('click', function () {
        replyTo = c.id;
        input.placeholder = t('رد على ', 'Reply to ') + who;
        input.focus();
      });
      row.appendChild(reply);
      var kids = all.filter(function (x) { return x.parent_id === c.id; });
      var box = el('div');
      box.appendChild(row);
      kids.forEach(function (k) { box.appendChild(commentRow(k, all, depth + 1)); });
      return box;
    }

    load();
    page.appendChild(sec);
  }

  document.addEventListener('rsm4u:title', function (e) {
    var book = e.detail && e.detail.book;
    var page = e.detail && e.detail.page;
    if (!book || !page || page.__backendMounted) return;
    page.__backendMounted = true;
    try { mountAI(page, book); } catch (err) {}
    try { mountReviews(page, book); } catch (err) {}
    try { mountComments(page, book); } catch (err) {}
  });
})();
