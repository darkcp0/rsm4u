#!/usr/bin/env node
/* A picture every post carries is not a cover.

   The channel uses the same two images across thousands of posts: an open-book
   graphic and the channel's own logo. They arrive as the post's preview image and
   would put 2,782 identical cards on the shelf, which is worse than the designed
   jacket. An image used by more than a handful of posts is treated as the
   channel's own placeholder: the record loses its cover path and the jacket is
   drawn instead. Real covers are kept, including the few books posted twice.

     node scripts/tg-covers-dedupe.mjs --root . [--max-reuse 5] [--prune]
*/
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const ROOT = argOf('root', '.');
const MAX_REUSE = Number(argOf('max-reuse', '5'));
const PRUNE = args.includes('--prune');
const storePath = path.join(ROOT, 'data', 'tg-own.json');
const store = JSON.parse(await readFile(storePath, 'utf8'));

const hashOf = (rel) => {
  const abs = path.join(ROOT, rel);
  if (!existsSync(abs)) return null;
  return createHash('md5').update(readFileSync(abs)).digest('hex');
};
const counts = new Map();
for (const p of store.posts) {
  if (!p.cover) continue;
  const h = hashOf(p.cover);
  if (!h) { p.cover = ''; continue; }
  p._h = h;
  counts.set(h, (counts.get(h) || 0) + 1);
}
let cleared = 0;
const placeholders = new Set();
for (const [h, n] of counts) if (n > MAX_REUSE) placeholders.add(h);
for (const p of store.posts) {
  if (p._h && placeholders.has(p._h)) { p.cover = ''; p.coverPlaceholder = true; cleared++; }
  delete p._h;
}
await writeFile(storePath, JSON.stringify(store, null, 1));
const kept = store.posts.filter((p) => p.cover).length;
console.log(`[tg-covers] ${placeholders.size} images used by more than ${MAX_REUSE} posts treated as placeholders; ${cleared} records now use the jacket; ${kept} keep a real cover`);
if (PRUNE) {
  let removed = 0;
  for (const p of store.posts) {
    if (p.coverPlaceholder && p.coverRef) {
      const rel = `data/covers/${p.channel}-${p.post_id}.jpg`;
      const abs = path.join(ROOT, rel);
      if (existsSync(abs)) { await unlink(abs); removed++; }
    }
  }
  console.log(`[tg-covers] pruned ${removed} placeholder files`);
}
