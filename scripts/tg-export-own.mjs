#!/usr/bin/env node
/* Turn the channel export into the store the build reads.

   The export in data/telegram.json is the channel's own record of what he
   published. This keeps its shape out of the builder: one post becomes one
   record, the caption is the description because it is the author of the post
   describing his own book, and the cover is kept only when the file is actually
   on disk - a path to an image nobody downloaded is not a cover.

   A post that looks like a modern commercial edition is flagged, not dropped and
   not published: the decision belongs to a person.

     node scripts/tg-export-own.mjs --root .
*/
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const ROOT = argOf('root', '.');
const DATA = path.join(ROOT, 'data');
const COMMERCIAL = /(دار\s+\S+\s+للنشر|دار النشر|ردمك|ISBN|طبعة\s*(?:٢٠|20)\d\d|all rights reserved|حقوق الطبع محفوظة)/i;

const store = JSON.parse(await readFile(path.join(DATA, 'telegram.json'), 'utf8'));
const raw = store.items || store.posts || store.books || [];
/* the export keeps its posts as a map keyed by id, not a list */
const posts = Array.isArray(raw) ? raw : Object.values(raw);
const out = [];
const stats = { posts: posts.length, noTitle: 0, withCoverRef: 0, coverOnDisk: 0, withDesc: 0, flagged: 0, noId: 0 };
for (const p of posts) {
  const ext = String(p.ext || p.post_url || '');
  const m = ext.match(/t\.me\/([^/]+)\/(\d+)/);
  const channel = m ? m[1] : (store.channel || 'EncyclopediaofSDB');
  const postId = m ? m[2] : String(p.post_id || p.id || '').split('-').pop();
  if (!postId || !/^\d+$/.test(postId)) { stats.noId++; continue; }
  const title = String(p.title || '').trim();
  if (!title) { stats.noTitle++; continue; }
  const desc = String(p.description || p.text || p.caption || '').trim();
  const coverRef = p.cover ? String(p.cover) : '';
  let cover = '';
  if (coverRef) {
    stats.withCoverRef++;
    if (existsSync(path.join(ROOT, coverRef))) { cover = coverRef; stats.coverOnDisk++; }
  }
  if (desc) stats.withDesc++;
  const flagged = COMMERCIAL.test(desc) ? 'caption names a publisher, an ISBN or a printing: a person decides' : '';
  if (flagged) stats.flagged++;
  out.push({
    post_id: postId,
    channel,
    post_url: ext || `https://t.me/${channel}/${postId}`,
    date: p.date || '',
    title,
    author: p.author || '',
    description: desc,
    descSrc: desc ? 'the post caption, as published in the channel' : '',
    cover,
    coverRef,
    file: p.file || '',
    flagged,
  });
}
out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
await writeFile(path.join(DATA, 'tg-own.json'), JSON.stringify({
  generatedAt: new Date().toISOString(),
  source: 'data/telegram.json, the channel export',
  stats, posts: out,
}, null, 1));
console.log('[tg-own]', JSON.stringify({ ...stats, kept: out.length }));
