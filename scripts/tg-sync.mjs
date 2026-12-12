#!/usr/bin/env node
/* RSM4U - sync the user's own Telegram channel into the catalogue.

   The channel is the publishing tool: he posts a book, the post becomes a record.
   This drains the bot's updates for one channel and writes data/tg-own.json plus
   an import log keyed by post id, so a re-run is idempotent and a rebuild never
   re-imports a post that is already in.

   The public web preview of @EncyclopediaofSDB is switched off, so the bot is the
   only automatic route: add it to the channel as an administrator and set
   TELEGRAM_BOT_TOKEN. Without the token this exits with a clear message and
   changes nothing.

   What a post becomes:
     description  the post's own caption, verbatim. It is the author of the post
                  describing his own book; nothing is generated.
     cover        the post's image where it has one, otherwise nothing and the
                  card is drawn from the title.
     file         the attached document, downloaded once and kept under data/files.
     flagged      set, not published, when the post looks like a modern commercial
                  edition. The parent decides those, never this script.

     node scripts/tg-sync.mjs --root . --channel EncyclopediaofSDB
*/
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const ROOT = argOf('root', '.');
const DATA = path.join(ROOT, 'data');
const CHANNEL = argOf('channel', 'EncyclopediaofSDB');
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const API = (m) => `https://api.telegram.org/bot${TOKEN}/${m}`;
const LOG_PATH = path.join(DATA, 'tg-own-log.json');
const OUT_PATH = path.join(DATA, 'tg-own.json');
const BOOK_EXT = /\.(pdf|epub|mobi|azw3?|djvu|fb2|docx?|txt)$/i;
/* A post that names a publisher or a recent printing is probably a commercial
   edition. This only flags it: the decision is not the script's to make. */
const COMMERCIAL = /(دار\s+\S+\s+للنشر|دار النشر|طبعة\s+(?:٢٠|20)|publisher|edition\s+(?:20|19[89])\d|isbn|ردمك)/i;

async function j(url, opts) {
  const r = await fetch(url, opts);
  const body = await r.json().catch(() => ({}));
  if (!body.ok) throw new Error(`${url.split('/').pop()} said ${body.description || r.status}`);
  return body.result;
}

async function download(fileId, dest) {
  const f = await j(API(`getFile?file_id=${encodeURIComponent(fileId)}`));
  if (!f.file_path) return null;
  const url = `https://api.telegram.org/file/bot${TOKEN}/${f.file_path}`;
  const r = await fetch(url);
  if (!r.ok) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  await writeFile(dest, buf);
  return { bytes: buf.length, name: path.basename(dest) };
}

function firstLine(text) {
  const line = String(text || '').split('\n').map((s) => s.trim()).find((s) => s.length > 2);
  return (line || '').slice(0, 120);
}

function authorFrom(text) {
  const m = String(text || '').match(/(?:المؤلف|المؤلفة|تأليف|للكاتب|للمؤلف)\s*[:\-–]\s*([^\n]{2,60})/);
  return m ? m[1].trim() : '';
}

async function main() {
  if (!TOKEN) {
    console.error('[tg-sync] TELEGRAM_BOT_TOKEN is not set. The channel has no public preview, so the bot is the only automatic route.');
    process.exit(2);
  }
  await mkdir(path.join(DATA, 'files'), { recursive: true });
  await mkdir(path.join(DATA, 'covers'), { recursive: true });
  let log = { last_update_id: 0, imported: {} };
  if (existsSync(LOG_PATH)) {
    try { log = JSON.parse(await readFile(LOG_PATH, 'utf8')); } catch (e) { /* start fresh */ }
  }
  let store = { posts: [] };
  if (existsSync(OUT_PATH)) {
    try { store = JSON.parse(await readFile(OUT_PATH, 'utf8')); } catch (e) { /* start fresh */ }
  }
  const have = new Map((store.posts || []).map((p) => [String(p.post_id), p]));

  const updates = await j(API(`getUpdates?timeout=0&allowed_updates=${encodeURIComponent('["channel_post"]')}`
    + (log.last_update_id ? `&offset=${log.last_update_id + 1}` : '')));
  let added = 0;
  let skipped = 0;
  for (const u of updates) {
    log.last_update_id = Math.max(log.last_update_id, u.update_id);
    const post = u.channel_post;
    if (!post) continue;
    const chat = post.chat || {};
    if (String(chat.username || '') !== CHANNEL && String(chat.title || '') !== CHANNEL) { skipped++; continue; }
    const pid = String(post.message_id);
    if (log.imported[pid]) continue;

    const caption = post.caption || post.text || '';
    const doc = post.document || null;
    const photo = (post.photo || []).slice(-1)[0] || null;
    const name = doc && doc.file_name ? doc.file_name : '';
    /* A post with no book file and no image is not a book post. */
    if (!doc && !photo) { log.imported[pid] = { skipped: 'no file and no image', at: new Date().toISOString() }; skipped++; continue; }
    if (doc && !BOOK_EXT.test(name)) {
      log.imported[pid] = { skipped: `not a book file: ${name || doc.mime_type || 'unknown'}`, at: new Date().toISOString() };
      skipped++;
      continue;
    }

    const rec = {
      post_id: pid,
      post_url: `https://t.me/${CHANNEL}/${pid}`,
      date: new Date((post.date || 0) * 1000).toISOString().slice(0, 10),
      title: firstLine(caption),
      author: authorFrom(caption),
      description: caption || '',
      descSrc: 'the post caption, as published in the channel',
    };
    if (photo) {
      const dest = path.join(DATA, 'covers', `tg-${pid}.jpg`);
      const got = await download(photo.file_id, dest);
      if (got) rec.cover = `data/covers/tg-${pid}.jpg`;
    }
    if (doc) {
      const dest = path.join(DATA, 'files', `tg-${pid}${path.extname(name).toLowerCase()}`);
      const got = await download(doc.file_id, dest);
      if (got) { rec.file = `data/files/${path.basename(dest)}`; rec.fileBytes = got.bytes; }
    }
    rec.flagged = COMMERCIAL.test(caption) ? 'looks like a modern commercial edition: a person decides' : '';
    have.set(pid, rec);
    log.imported[pid] = { imported: rec.title || pid, at: new Date().toISOString(), flagged: rec.flagged || undefined };
    added++;
  }

  store.posts = [...have.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  store.generatedAt = new Date().toISOString();
  store.channel = CHANNEL;
  await writeFile(OUT_PATH + '.tmp', JSON.stringify(store, null, 1));
  await writeFile(LOG_PATH + '.tmp', JSON.stringify(log, null, 1));
  const { rename } = await import('node:fs/promises');
  await rename(OUT_PATH + '.tmp', OUT_PATH);
  await rename(LOG_PATH + '.tmp', LOG_PATH);
  console.log(`[tg-sync] ${added} new posts, ${skipped} skipped, ${store.posts.length} in the store, last update ${log.last_update_id}`);
}

main().catch((e) => { console.error('[tg-sync]', e.message); process.exit(1); });
