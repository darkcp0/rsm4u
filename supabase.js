/* RSM4U backend helpers - one self-contained file, no build step.
 *
 * Load it with a single tag, after the other site scripts:
 *   <script src="supabase.js"></script>
 *
 * It loads the Supabase client itself, so nothing else has to change.
 * Every public call is safe for an anonymous visitor: without a session the
 * helpers keep working from localStorage and simply never touch the network.
 * Reading the site never needs an account.
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Config. The anon key is public by design; row level security is what */
  /* protects the data. Never put the service_role key here.             */
  /* ------------------------------------------------------------------ */
  var CONFIG = {
    url: 'https://yhmjompifzettxsmyfpx.supabase.co',
    anonKey: 'sb_publishable_WMNq-LFgxgEAR-YTv57DnA_i-BNHeB9',
    sdk: 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js'
  };

  var K = {
    list: 'rsm4u.mylist',          // anonymous-friendly local copy
    progress: 'rsm4u.progress',    // book_id -> {last_page, percent, updated_at}
    queue: 'rsm4u.sb.queue',       // progress writes waiting for the network
    unread: 'rsm4u.sb.unread'
  };

  var sb = null;                 // the Supabase client
  var sdkPromise = null;
  var initPromise = null;
  var user = null;
  var profile = null;
  var handlers = { auth: [], unread: [], list: [], progress: [] };
  var unreadCount = 0;
  var realtimeChannel = null;

  /* ---------------------------- small utils --------------------------- */

  function lsGet(key, fallback) {
    try {
      var raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }

  function lsSet(key, value) {
    try { global.localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  function emit(kind, payload) {
    (handlers[kind] || []).forEach(function (fn) {
      try { fn(payload); } catch (e) { /* a broken listener must not break the page */ }
    });
  }

  function on(kind, fn) {
    if (!handlers[kind]) handlers[kind] = [];
    handlers[kind].push(fn);
    return function () {
      handlers[kind] = handlers[kind].filter(function (f) { return f !== fn; });
    };
  }

  function nowIso() { return new Date().toISOString(); }

  function configured() {
    return CONFIG.url.indexOf('supabase.co') > 0 && CONFIG.url.indexOf('PROJECT_REF') === -1;
  }

  /* ------------------------------ sdk load ---------------------------- */

  function loadSdk() {
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (resolve, reject) {
      if (global.supabase && global.supabase.createClient) return resolve(global.supabase);
      var s = global.document.createElement('script');
      s.src = CONFIG.sdk;
      s.async = true;
      s.onload = function () {
        if (global.supabase && global.supabase.createClient) resolve(global.supabase);
        else reject(new Error('supabase sdk loaded but did not register'));
      };
      s.onerror = function () { reject(new Error('supabase sdk failed to load')); };
      global.document.head.appendChild(s);
    });
    return sdkPromise;
  }

  /* ------------------------------- init ------------------------------- */

  function init() {
    if (initPromise) return initPromise;
    initPromise = loadSdk().then(function (sdk) {
      sb = sdk.createClient(CONFIG.url, CONFIG.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: 'pkce',
          storageKey: 'rsm4u.auth'
        }
      });
      return sb.auth.getSession();
    }).then(function (res) {
      user = (res && res.data && res.data.session) ? res.data.session.user : null;
      sb.auth.onAuthStateChange(function (event, session) {
        user = session ? session.user : null;
        profile = null;
        if (user) {
          afterSignIn();
        } else {
          unreadCount = 0;
          lsSet(K.unread, 0);
          emit('auth', null);
          emit('unread', 0);
          if (realtimeChannel) { try { sb.removeChannel(realtimeChannel); } catch (e) {} realtimeChannel = null; }
        }
      });
      if (user) return afterSignIn();
      return null;
    }).then(function () {
      flushQueue();
      global.addEventListener('online', flushQueue);
      return true;
    }).catch(function (err) {
      /* Never break the page because the backend is unreachable. */
      if (global.console) console.warn('[rsm4u] backend unavailable:', err && err.message);
      return false;
    });
    return initPromise;
  }

  function afterSignIn() {
    return ensureProfile()
      .then(function () { return mergeProgress(); })
      .then(function () { return refreshUnread(); })
      .then(function () { subscribeNotifications(); })
      .then(function () {
        emit('auth', publicUser());
        emit('list', null);
        emit('progress', null);
      })
      .catch(function (e) {
        if (global.console) console.warn('[rsm4u] sign-in sync:', e && e.message);
      });
  }

  function ensureProfile() {
    if (!user) return Promise.resolve(null);
    return sb.from('profiles').select('id,display_name,avatar_url,role').eq('id', user.id).maybeSingle()
      .then(function (res) {
        if (res.data) { profile = res.data; return profile; }
        var meta = user.user_metadata || {};
        var row = {
          id: user.id,
          display_name: meta.full_name || meta.user_name || meta.name || (user.email || '').split('@')[0] || null,
          avatar_url: meta.avatar_url || null
        };
        return sb.from('profiles').insert(row).select().maybeSingle().then(function (r2) {
          profile = (r2 && r2.data) || row;
          return profile;
        });
      });
  }

  function publicUser() {
    if (!user) return null;
    return {
      id: user.id,
      email: user.email || null,
      displayName: (profile && profile.display_name) || (user.user_metadata || {}).full_name || null,
      avatarUrl: (profile && profile.avatar_url) || null,
      role: (profile && profile.role) || 'reader'
    };
  }

  /* ------------------------------- auth ------------------------------- */

  function signInWithGitHub(redirectTo) {
    return init().then(function () {
      return sb.auth.signInWithOAuth({
        provider: 'github',
        options: { redirectTo: redirectTo || global.location.href.split('#')[0] }
      });
    });
  }

  /* Email + password, for accounts that were created directly in Supabase
     (the disposable test user) and for anyone who sets a password later. */
  function signInWithPassword(email, password) {
    return init().then(function () {
      if (!sb) throw new Error('backend_unavailable');
      return sb.auth.signInWithPassword({ email: email, password: password }).then(function (res) {
        if (res.error) throw res.error;
        return res.data;
      });
    });
  }

  function signInWithMagicLink(email, redirectTo) {
    return init().then(function () {
      return sb.auth.signInWithOtp({
        email: email,
        options: { emailRedirectTo: redirectTo || global.location.href.split('#')[0] }
      });
    });
  }

  function signOut() {
    return init().then(function () { return sb.auth.signOut(); });
  }

  function currentUser() { return publicUser(); }

  function role() { return (profile && profile.role) || 'reader'; }

  function canDeleteComments() { return ['admin', 'moderator'].indexOf(role()) >= 0; }
  function canEditCatalogue() { return ['admin', 'uploader'].indexOf(role()) >= 0; }

  /* ------------------------------ my list ----------------------------- */

  function localList() { return lsGet(K.list, []); }

  function listAdd(bookId) {
    var l = localList();
    if (l.indexOf(bookId) < 0) { l.push(bookId); lsSet(K.list, l); }
    emit('list', l);
    if (!user) return Promise.resolve(l);
    return sb.from('my_list').upsert({ user_id: user.id, book_id: bookId }, { onConflict: 'user_id,book_id' })
      .then(function () { return l; });
  }

  function listRemove(bookId) {
    var l = localList().filter(function (b) { return b !== bookId; });
    lsSet(K.list, l);
    emit('list', l);
    if (!user) return Promise.resolve(l);
    return sb.from('my_list').delete().eq('user_id', user.id).eq('book_id', bookId)
      .then(function () { return l; });
  }

  function listHas(bookId) { return localList().indexOf(bookId) >= 0; }

  function listAll() {
    if (!user) return Promise.resolve(localList());
    return sb.from('my_list').select('book_id,created_at').order('created_at', { ascending: false })
      .then(function (res) {
        if (res.error) return localList();
        var ids = (res.data || []).map(function (r) { return r.book_id; });
        /* fold in anything added while signed out */
        localList().forEach(function (b) { if (ids.indexOf(b) < 0) ids.push(b); });
        lsSet(K.list, ids);
        emit('list', ids);
        return ids;
      });
  }

  /* ------------------------------ progress ---------------------------- */

  function progressAll() { return lsGet(K.progress, {}); }

  function progressGet(bookId) {
    var p = progressAll()[bookId];
    return p || null;
  }

  function progressSet(bookId, lastPage, percent) {
    var all = progressAll();
    var row = {
      last_page: Math.max(0, Math.round(lastPage || 0)),
      percent: Math.min(100, Math.max(0, Math.round((percent || 0) * 100) / 100)),
      updated_at: nowIso()
    };
    all[bookId] = row;
    lsSet(K.progress, all);
    emit('progress', { bookId: bookId, row: row });
    if (!user) return Promise.resolve(row);
    return sb.from('progress').upsert({
      user_id: user.id, book_id: bookId,
      last_page: row.last_page, percent: row.percent, updated_at: row.updated_at
    }, { onConflict: 'user_id,book_id' }).then(function (res) {
      if (res.error) queueWrite(bookId, row);
      return row;
    });
  }

  function queueWrite(bookId, row) {
    var q = lsGet(K.queue, {});
    q[bookId] = row;
    lsSet(K.queue, q);
  }

  function flushQueue() {
    var q = lsGet(K.queue, {});
    var ids = Object.keys(q);
    if (!ids.length) return Promise.resolve(0);
    if (!user || !sb) return Promise.resolve(0);
    var rows = ids.map(function (id) {
      return { user_id: user.id, book_id: id, last_page: q[id].last_page, percent: q[id].percent, updated_at: q[id].updated_at };
    });
    return sb.from('progress').upsert(rows, { onConflict: 'user_id,book_id' }).then(function (res) {
      if (!res.error) { lsSet(K.queue, {}); emit('progress', null); return ids.length; }
      return 0;
    });
  }

  /* On sign-in, keep whichever side is newer for each book. */
  function mergeProgress() {
    if (!user) return Promise.resolve(null);
    return sb.from('progress').select('book_id,last_page,percent,updated_at').then(function (res) {
      if (res.error) return null;
      var remote = {};
      (res.data || []).forEach(function (r) { remote[r.book_id] = r; });
      var local = progressAll();
      var push = [];
      Object.keys(local).forEach(function (id) {
        var l = local[id], r = remote[id];
        if (!r || new Date(l.updated_at) > new Date(r.updated_at)) {
          push.push({ user_id: user.id, book_id: id, last_page: l.last_page, percent: l.percent, updated_at: l.updated_at });
        }
      });
      Object.keys(remote).forEach(function (id) {
        var l = local[id], r = remote[id];
        if (!l || new Date(r.updated_at) > new Date(l.updated_at)) {
          local[id] = { last_page: r.last_page, percent: Number(r.percent), updated_at: r.updated_at };
        }
      });
      lsSet(K.progress, local);
      if (!push.length) return null;
      return sb.from('progress').upsert(push, { onConflict: 'user_id,book_id' });
    });
  }

  /* ------------------------------ comments ---------------------------- */

  function commentsList(bookId, anchor) {
    var q = sb.from('comments')
      .select('id,book_id,user_id,anchor,body,parent_id,created_at,profiles(display_name,avatar_url,role)')
      .eq('book_id', bookId)
      .order('created_at', { ascending: true })
      .limit(500);
    if (anchor === null || anchor === undefined) q = q.is('anchor', null);
    else q = q.eq('anchor', anchor);
    return q.then(function (res) { return res.error ? { error: res.error, data: [] } : res; });
  }

  function commentAdd(bookId, body, anchor, parentId) {
    if (!user) return Promise.reject(new Error('sign-in required'));
    return sb.from('comments').insert({
      book_id: bookId,
      user_id: user.id,
      body: body,
      anchor: (anchor === undefined ? null : anchor),
      parent_id: parentId || null
    }).select('id,created_at').maybeSingle();
  }

  function commentRemove(id) {
    return sb.from('comments').delete().eq('id', id);
  }

  /* ---------------------------- notifications ------------------------- */

  function notificationsList(limit) {
    if (!user) return Promise.resolve([]);
    return sb.from('notifications')
      .select('id,comment_id,book_id,kind,body,read,created_at')
      .order('created_at', { ascending: false })
      .limit(limit || 30)
      .then(function (res) { return res.error ? [] : (res.data || []); });
  }

  function refreshUnread() {
    if (!user) { unreadCount = 0; emit('unread', 0); return Promise.resolve(0); }
    return sb.from('notifications').select('id', { count: 'exact', head: true }).eq('read', false)
      .then(function (res) {
        unreadCount = (res && typeof res.count === 'number') ? res.count : 0;
        lsSet(K.unread, unreadCount);
        emit('unread', unreadCount);
        return unreadCount;
      });
  }

  function unread() { return unreadCount; }

  function markRead(id) {
    if (!user) return Promise.resolve(false);
    var q = sb.from('notifications').update({ read: true });
    q = (id === undefined || id === null) ? q.eq('user_id', user.id).eq('read', false) : q.eq('id', id);
    return q.then(function () { return refreshUnread(); }).then(function () { return true; });
  }

  function subscribeNotifications() {
    if (!user || realtimeChannel || !sb.channel) return;
    try {
      realtimeChannel = sb.channel('rsm4u-notify-' + user.id)
        .on('postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + user.id },
          function () { refreshUnread(); })
        .subscribe();
    } catch (e) { /* realtime is a bonus, not a requirement */ }
  }

  /* ------------------------------- reviews ---------------------------- */

  function reviewsList(bookId) {
    /* reviews has more than one foreign key to profiles, so PostgREST needs the
       relationship named explicitly (an unnamed embed answers 300 Multiple
       Choices). If that still fails, fall back to reviews without the profile
       join rather than showing nothing. */
    function run(select) {
      return sb.from('reviews')
        .select(select)
        .eq('book_id', bookId)
        .order('created_at', { ascending: false })
        .limit(200);
    }
    return run('id,book_id,user_id,story,style,translation,body,created_at,profiles!reviews_user_id_fkey(display_name,avatar_url),review_votes(user_id)')
      .then(function (res) {
        if (!res.error) return res;
        return run('id,book_id,user_id,story,style,translation,body,created_at,review_votes(user_id)')
          .then(function (r2) { return r2.error ? { error: r2.error, data: [] } : r2; });
      })
      .catch(function (e) { return { error: e, data: [] }; });
  }

  function reviewSave(bookId, scores, body) {
    if (!user) return Promise.reject(new Error('sign-in required'));
    return sb.from('reviews').upsert({
      book_id: bookId,
      user_id: user.id,
      story: scores && scores.story ? scores.story : null,
      style: scores && scores.style ? scores.style : null,
      translation: scores && scores.translation ? scores.translation : null,
      body: body || null,
      updated_at: nowIso()
    }, { onConflict: 'user_id,book_id' }).select('id').maybeSingle();
  }

  function reviewVote(reviewId, helpful) {
    if (!user) return Promise.reject(new Error('sign-in required'));
    if (helpful === false) {
      return sb.from('review_votes').delete().eq('review_id', reviewId).eq('user_id', user.id);
    }
    return sb.from('review_votes').upsert({ review_id: reviewId, user_id: user.id }, { onConflict: 'review_id,user_id' });
  }

  /* --------------------- catalogue overrides (admin) ------------------ */

  /* Returns { bookId: {patch, hidden} } to merge over books.json at load. */
  function overridesLoad() {
    return init().then(function () {
      if (!sb) return {};
      return sb.from('catalogue_overrides').select('book_id,patch,hidden').then(function (res) {
        var out = {};
        if (res.error) return out;
        (res.data || []).forEach(function (r) { out[r.book_id] = { patch: r.patch || {}, hidden: !!r.hidden }; });
        return out;
      });
    });
  }

  function overrideSave(bookId, patch, hidden) {
    if (!user) return Promise.reject(new Error('sign-in required'));
    return sb.from('catalogue_overrides').upsert({
      book_id: bookId,
      patch: patch || {},
      hidden: !!hidden,
      updated_by: user.id,
      updated_at: nowIso()
    }, { onConflict: 'book_id' });
  }

  /* ------------------------------- status ----------------------------- */

  function status() {
    return {
      configured: configured(),
      signedIn: !!user,
      user: publicUser(),
      unread: unreadCount,
      queued: Object.keys(lsGet(K.queue, {})).length,
      online: global.navigator ? global.navigator.onLine !== false : true
    };
  }

  /* --------------------------- AI (edge function) --------------------- */
  /* All AI runs server-side in the "ai" edge function; the Gemini key is a
     function secret and never reaches the browser. */
  function aiCall(payload) {
    return init().then(function () {
      if (!sb || !sb.functions) return { error: 'backend_unavailable' };
      var controller = new AbortController();
      var timer = setTimeout(function () { controller.abort(); }, 30000);
      return sb.functions.invoke('ai', { body: payload })
        .then(function (res) {
          clearTimeout(timer);
          if (res.error) {
            var msg = '';
            try { msg = (res.error.context && res.error.context.body) || res.error.message || ''; } catch (e) {}
            return { error: 'invoke_failed', message: String(msg).slice(0, 200) };
          }
          return res.data || {};
        })
        .catch(function (err) {
          clearTimeout(timer);
          return { error: err && err.name === 'AbortError' ? 'timeout' : 'network_error' };
        });
    });
  }

  var ai = {
    /* spoiler-free summary: {title, author, excerpt, lang} -> {text} | {error} */
    summary: function (book) {
      return aiCall({ mode: 'summary', title: book.title, author: book.author, excerpt: book.excerpt, lang: book.lang || 'ar' });
    },
    /* "previously on": {title, read:[{excerpt}], lang} -> {text} | {error} */
    recap: function (book, readPassages) {
      return aiCall({ mode: 'recap', title: book.title, read: readPassages, lang: book.lang || 'ar' });
    },
    /* mood search: {mood, catalogue:[{id,title,category,age,lang,desc}], lang} -> {picks:[{id,why}]} */
    moodSearch: function (mood, catalogue, lang) {
      return aiCall({ mode: 'mood', mood: mood, catalogue: catalogue, lang: lang || 'ar' });
    }
  };

  global.RSM4UBackend = {
    init: init,
    on: on,
    status: status,
    config: CONFIG,
    auth: {
      signInWithPassword: signInWithPassword,
      signInWithGitHub: signInWithGitHub,
      signInWithMagicLink: signInWithMagicLink,
      signOut: signOut,
      user: currentUser,
      onChange: function (fn) { return on('auth', fn); }
    },
    role: role,
    canDeleteComments: canDeleteComments,
    canEditCatalogue: canEditCatalogue,
    myList: { all: listAll, add: listAdd, remove: listRemove, has: listHas, onChange: function (fn) { return on('list', fn); } },
    progress: {
      get: progressGet,
      set: progressSet,
      all: progressAll,
      flush: flushQueue,
      onChange: function (fn) { return on('progress', fn); }
    },
    comments: { list: commentsList, add: commentAdd, remove: commentRemove },
    notifications: {
      list: notificationsList,
      unread: unread,
      refresh: refreshUnread,
      markRead: markRead,
      onChange: function (fn) { return on('unread', fn); }
    },
    reviews: { list: reviewsList, save: reviewSave, vote: reviewVote },
    overrides: { load: overridesLoad, save: overrideSave },
    ai: ai
  };
})(window);
