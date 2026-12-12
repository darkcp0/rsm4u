# RSM4U backend: what the site needs to call

Two files ship from this work:

- `supabase.js` - self-contained helper, no build step, ~500 lines.
- `schema.sql` - run once in the Supabase SQL editor. Not part of the site.

Nothing else in the site has to change structure. `supabase.js` loads the
Supabase client itself from a CDN, so there is no other new dependency.

## 1. One line in index.html

Before `</body>`, after the existing scripts:

```html
<script src="supabase.js"></script>
```

Then, once, at startup (in app.js, after the router is ready):

```js
RSM4UBackend.init();
```

`init()` never throws and never blocks rendering. Anonymous visitors keep
reading exactly as they do now; the helpers fall back to localStorage.

## 2. Sign in / out (header)

```js
// button: "دخول"
RSM4UBackend.auth.signInWithGitHub();            // GitHub, one click
RSM4UBackend.auth.signInWithMagicLink(email);    // email magic link
RSM4UBackend.auth.signOut();

// reflect state
RSM4UBackend.auth.onChange(function (user) {
  // user === null -> anonymous: show "دخول"
  // else -> show name + avatar + unread badge
});
```

## 3. My List ("قائمتي")

Works signed out (local only) and syncs when signed in.

```js
RSM4UBackend.myList.add(bookId);
RSM4UBackend.myList.remove(bookId);
RSM4UBackend.myList.has(bookId);      // for the button state
RSM4UBackend.myList.all();            // -> Promise<string[]>
RSM4UBackend.myList.onChange(fn);
```

## 4. Reading progress sync

Call on every page turn (it is cheap and offline-safe):

```js
RSM4UBackend.progress.set(bookId, pageNumber, percent);
```

Restore when a book opens:

```js
var p = RSM4UBackend.progress.get(bookId);   // {last_page, percent, updated_at} or null
```

Signed-out writes stay local. Signed-in writes go to the database; if the
network is down they queue and flush on the `online` event. On sign-in the
newer of local/remote wins per book, so a phone and a laptop converge.

## 5. Comments on a chapter or page

```js
RSM4UBackend.comments.list(bookId, anchor)      // -> {data:[...]}, anchor null = whole book
RSM4UBackend.comments.add(bookId, text, anchor) // top level
RSM4UBackend.comments.add(bookId, text, anchor, parentId)  // reply
RSM4UBackend.comments.remove(id)                // author, moderator or admin only
```

Each row carries `profiles(display_name, avatar_url, role)`. Anonymous
visitors read comments but the composer asks them to sign in
(`comments.add` rejects with `sign-in required`).

Mount point: wherever the reader renders a chapter, pass `anchor` as the
chapter id or `p<page>`; pass `null` for the book-level discussion.

## 6. Unread replies in the header

```js
RSM4UBackend.notifications.onChange(function (n) { badge.textContent = n || ''; });
RSM4UBackend.notifications.list();      // -> Promise<rows>
RSM4UBackend.notifications.markRead(id);   // or markRead() for all
```

The badge updates live over Supabase Realtime when someone replies; if
Realtime is blocked, it still updates on `init()` and on `markRead()`.

## 7. Reviews

```js
RSM4UBackend.reviews.list(bookId);
RSM4UBackend.reviews.save(bookId, {story: 4, style: 5, translation: 3}, 'text');
RSM4UBackend.reviews.vote(reviewId, true);   // "مفيد"; false removes the vote
```

Signed out, keep the existing localStorage reviews path unchanged.

## 8. Catalogue overrides (admin panel)

```js
RSM4UBackend.overrides.load();               // { bookId: {patch, hidden} } merged over books.json
RSM4UBackend.overrides.save(bookId, patch, hidden);  // admin / uploader only
```

## 9. Roles

```js
RSM4UBackend.role();                 // 'reader' | 'uploader' | 'moderator' | 'admin'
RSM4UBackend.canDeleteComments();
RSM4UBackend.canEditCatalogue();
```

Roles live in the database and are enforced by row level security. Hiding a
button is cosmetic; the database refuses the write regardless.

## 10. Debug

```js
RSM4UBackend.status();
// {configured, signedIn, user, unread, queued, online}
```

## 11. AI (no account needed, server-side only)

The Gemini key lives in the Supabase edge function secret `GEMINI_API_KEY`.
It is never in the site's files, never in the repo, never in a page.

```js
// spoiler-free summary for a book card / title page
RSM4UBackend.ai.summary({ title: '...', author: '...', excerpt: '...', lang: 'ar' })
  .then(function (r) { r.text /* or r.error + r.message */ });

// "previously on" recap from the passages the reader actually read
RSM4UBackend.ai.recap({ title: '...', lang: 'ar' }, [{ excerpt: '...' }, { excerpt: '...' }])
  .then(function (r) { r.text });

// mood / vibe search over catalogue metadata
RSM4UBackend.ai.moodSearch('شيء هادئ وحزين فيه أمل', [{ id, title, category, age, lang, desc }], 'ar')
  .then(function (r) { r.picks /* [{id, why}] */ });
```

Rules the UI must respect:
- No account, no sign-in: anonymous visitors get the full features.
- Fair use: 60 calls per hour per visitor IP, enforced on the server, not in the browser. Past that the function returns 429 with a ready Arabic message: "وصلت للحد الأقصى مؤقتاً: 60 طلباً في الساعة. جرّب بعد قليل." Show that text as it is.
- Every failure comes back with an Arabic `message` ready to display: quota_exceeded, key_rejected, timeout, network_error. Never retry in a loop, and never leave a spinner running: the helper gives up after 30 seconds, the function after 25.
- The answers are in Modern Standard Arabic (فصحى) by design; do not add dialect to prompts.
- Call only through `RSM4UBackend.ai.*`. Never put a key in the browser.
