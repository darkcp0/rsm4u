#!/usr/bin/env node
/* Fetch the cover of each channel post from the post itself.

   The export names a cover for 4,451 posts but the images were downloaded
   wherever the export was made, so the builder has nothing to show. Each public
   post page carries the post's image as og:image, so the cover is one request
   per post: read the page, take og:image, save it under data/covers and record
   the path. Resumable and idempotent - a post whose file already exists is
   skipped, and a post with no image is marked so it is not retried every run.

     node scripts/tg-covers.mjs --root . --limit 400 --seconds 90
*/
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const ROOT = argOf('root', '.');
const DATA = path.join(ROOT, 'data');
const LIMIT = Number(argOf('limit', '400'));
const SECONDS = Number(argOf('seconds', '90'));
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36';

const storePath = path.join(DATA, 'tg-own.json');
const store = JSON.parse(await readFile(storePath, 'utf8'));
mkdirSync(path.join(DATA, 'covers'), { recursive: true });
const start = Date.now();
let got = 0, none = 0, tried = 0;

async function coverFor(post) {
  const res = await fetch(post.post_url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error('post ' + res.status);
  const html = await res.text();
  const m = html.match(/property="og:image"[^>]*content="([^"]+)"/);
  /* A page with no og:image is usually a throttled or empty response, not a post
     without a picture, so it stays retryable rather than being written off. */
  if (!m) throw new Error('no og:image on the post page');
  const img = await fetch(m[1], { headers: { 'User-Agent': UA } });
  if (!img.ok) throw new Error('image ' + img.status);
  const buf = Buffer.from(await img.arrayBuffer());
  if (buf.length < 2000) return null;
  const dest = path.join(DATA, 'covers', `${post.channel}-${post.post_id}.jpg`);
  await writeFile(dest, buf);
  return `data/covers/${post.channel}-${post.post_id}.jpg`;
}

const queue = store.posts.filter((p) => !(p.cover && existsSync(path.join(ROOT, p.cover))) && !p.coverMissing);
const workers = Array.from({ length: 3 }, async () => {
  for (;;) {
    if (tried >= LIMIT || (Date.now() - start) / 1000 > SECONDS) return;
    const post = queue.shift();
    if (!post) return;
    tried++;
    try {
      const rel = await coverFor(post);
      if (rel) { post.cover = rel; got++; delete post.coverMissing; } else { post.coverMissing = true; none++; }
    } catch (e) {
      post.coverError = String(e.message).slice(0, 60);
    }
  }
});
await Promise.all(workers);
await writeFile(storePath, JSON.stringify(store, null, 1));
const onDisk = store.posts.filter((p) => p.cover && existsSync(path.join(ROOT, p.cover))).length;
console.log(`[tg-covers] tried ${tried}, ${got} fetched, ${none} posts without an image, ${onDisk} covers on disk of ${store.posts.length} posts`);
