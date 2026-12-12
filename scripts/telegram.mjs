#!/usr/bin/env node
/* RSM4U — Telegram channel importer.

   Reads an export of a channel the user owns and writes data/telegram.json,
   which the builder folds into the catalogue. Two inputs are supported:

     --input export.json   an export from a signed-in session (the real one)
     --channel <name>      the channel's public web preview, no login, for a
                           channel that has preview on

   WHAT AN EXPORT MUST LOOK LIKE

     {
       "channel": "EncyclopediaofSDB",
       "exported_at": "2026-12-12T15:00:00Z",
       "books": [                                  // or "items", or "posts"
         {
           "post_id": 1234,                        // or "id"
           "post_url": "https://t.me/EncyclopediaofSDB/1234",
           "title": "...",
           "author": "...",                        // may be missing or ""
           "description": "...",                   // may be missing or ""
           "cover": "EncyclopediaofSDB-1234.jpg",  // file name inside the cover zip
           "file_name": "book.pdf",                // optional, the attached book
           "date": "2025-03-02"                    // optional
         }
       ]
     }

   Tolerated synonyms, because the exporter is written by someone else:
     array name   books | items | posts | messages
     id           post_id | id | message_id
     link         post_url | url | link | message_url
     text         description | text | caption | message
     cover        cover | photo | image | coverUrl | cover_file
     file         file_name | fileName | filename | document | documentName

   WHAT A RECORD BECOMES

   title, author, description, and the post link in `ext`. The cover is a path
   under the site's own data folder (data/covers/<name>), because the site hosts
   the images and only links out to the post. The record is metaOnly, so the
   in-page reader refuses it and the detail page offers "read on Telegram"
   instead of an empty panel. The book files are 23.9GB: they are never fetched,
   copied or hosted here.

   Only book posts are imported. A post is a book when the export gives it a
   title, or when the post itself names a book or attaches a book file; a film
   or series post is counted and skipped.

   Usage:
     node scripts/telegram.mjs --root . --input export.json
     node scripts/telegram.mjs --root . --channel movies_4_u_news --pages 3
*/
import { writeFile, mkdir } from 'node:fs/promises';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const CHANNEL = String(argOf('channel', '')).replace(/^@/, '');
const INPUT = String(argOf('input', ''));
const PAGES = Number(argOf('pages', '5'));
const ROOT = path.resolve(argOf('root', '.'));
const DATA = path.join(ROOT, 'data');
const COVERS = path.join(DATA, 'covers');
/* The books the user picked to open inside the site. The workflow unpacks them
   from incoming/books into here; they are hosted by the site, not linked out. */
const BOOKS = path.join(DATA, 'books');
const UA = 'RSM4U-catalogue-builder/2.0 (+https://darkcp0.github.io/rsm4u/)';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
const unesc = (s) => String(s).replace(/&(#?\w+);/g, (m, k) => (ENT[k] !== undefined ? ENT[k] : m));
const strip = (s) => unesc(String(s).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();

/* Emoji and decoration out of a title: they make a shelf unreadable. */
const cleanTitle = (s) => strip(s).split('\n')[0]
  .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}]/gu, '')
  .replace(/^[\s:•·\-–—|]+/, '').replace(/\s{2,}/g, ' ').trim().slice(0, 180);

const BOOK_WORDS = /(كتاب|روايه|رواية|مؤلف|تأليف|تاليف|مترجم|دار النشر|طبعه|طبعة|pdf|epub|book|novel)/i;
const FILM_WORDS = /(مسلسل|فيلم|انمي|أنمي|حلقه|حلقة|موسم|series|movie|season|episode)/i;

/* ---------- input: an export ---------- */
function fromExport(raw) {
  const list = Array.isArray(raw) ? raw
    : (raw.books || raw.items || raw.posts || raw.messages || []);
  const channel = String(raw.channel || raw.chat || CHANNEL || 'telegram');
  return list.map((p, i) => {
    const id = String(p.post_id || p.id || p.message_id || ('export-' + i));
    const url = p.post_url || p.url || p.link || p.message_url || '';
    const text = String(p.description || p.text || p.caption || p.message || '');
    return {
      id: id.includes('/') ? id : channel + '/' + id,
      url: url || (channel && id ? 'https://t.me/' + channel + '/' + id.replace(/^.*\//, '') : ''),
      text,
      title: String(p.title || p.name || ''),
      author: String(p.author || p.creator || ''),
      cover: String(p.cover || p.photo || p.image || p.coverUrl || p.cover_file || ''),
      file: String(p.file_name || p.fileName || p.filename || p.document || p.documentName || ''),
      hosted: p.hosted === true || p.readable === true || String(p.readable || '') === 'true',
      date: String(p.date || p.published || p.published_at || '').slice(0, 10),
      explicit: true,
    };
  });
}

/* ---------- input: the public preview ---------- */
async function getPage(channel, before) {
  const u = new URL(`https://t.me/s/${channel}`);
  if (before) u.searchParams.set('before', String(before));
  const res = await fetch(u.toString(), { headers: { 'user-agent': UA } });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + u);
  return res.text();
}

function parsePosts(html) {
  const out = [];
  for (const b of html.split(/(?=<div class="tgme_widget_message )/)) {
    const idm = b.match(/data-post="([^"]+)"/);
    if (!idm) continue;
    const id = idm[1];
    const txt = b.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const photo = b.match(/tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'\)/);
    const doc = b.match(/tgme_widget_message_document_wrap" href="([^"]+)"/);
    const docName = b.match(/tgme_widget_message_document_title[^>]*>([^<]+)</);
    const time = b.match(/<time[^>]*datetime="([^"]+)"/);
    out.push({
      id,
      url: 'https://t.me/' + id,
      text: txt ? strip(txt[1]) : '',
      title: '',
      author: '',
      cover: photo ? unesc(photo[1]) : '',
      file: docName ? strip(docName[1]) : (doc ? unesc(doc[1]) : ''),
      hosted: false,
      date: time ? time[1].slice(0, 10) : '',
      explicit: false,
    });
  }
  return out;
}

/* ---------- one post -> one catalogue record ---------- */
function toBook(p) {
  const text = p.text || '';
  const isDocBook = /\.(pdf|epub|mobi|djvu)$/i.test(p.file || '');
  const filmish = FILM_WORDS.test(text) && !isDocBook;
  if (filmish) return { skip: 'film' };
  /* An export that already carries a title has done the book/no-book decision;
     a scraped post has to earn it. */
  const bookish = p.explicit && p.title ? true : (isDocBook || (BOOK_WORDS.test(text) && !!p.author));
  if (!bookish) return { skip: 'other' };

  const authorM = text.match(/(?:تأليف|تاليف|المؤلف|المؤلفة|author)\s*[:\-–]?\s*([^\n]{2,80})/i);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const slug = p.id.replace(/[^A-Za-z0-9_-]+/g, '-');
  const coverName = p.cover ? path.basename(p.cover.replace(/\\/g, '/')) : '';
  return {
    id: 'tg-' + slug,
    title: cleanTitle(p.title || text),
    author: (p.author || (authorM ? authorM[1] : '')).replace(/[|•·].*$/, '').trim().slice(0, 80),
    description: lines.slice(p.title ? 0 : 1).join('\n').slice(0, 600),
    coverFile: coverName,
    /* Only a PDF the site actually hosts opens in the reader. A book whose
       file is still on Telegram is a link-out, whatever the export claims. */
    bookFile: p.hosted && /\.pdf$/i.test(p.file || '') ? path.basename(p.file.replace(/\\/g, '/')) : '',
    ext: p.url || '',
    date: p.date || '',
  };
}

/* ---------- main ---------- */
async function main() {
  let posts = [];
  let channel = CHANNEL;
  let source = 'preview';

  if (INPUT) {
    const raw = JSON.parse(readFileSync(INPUT, 'utf8'));
    posts = fromExport(raw);
    channel = String(raw.channel || raw.chat || channel || 'telegram');
    source = 'export';
  } else if (CHANNEL) {
    const seen = new Map();
    let before = null;
    for (let page = 0; page < PAGES; page++) {
      let html = '';
      try { html = await getPage(CHANNEL, before); } catch (e) { console.error('[telegram] page', page + 1, e.message); break; }
      const batch = parsePosts(html);
      if (!batch.length) break;
      let fresh = 0;
      for (const p of batch) if (!seen.has(p.id)) { seen.set(p.id, p); fresh++; }
      console.log('[telegram] page', page + 1, 'posts', batch.length, 'new', fresh);
      if (!fresh) break;
      before = Number(batch[0].id.split('/').pop());
      if (!Number.isFinite(before)) break;
    }
    posts = [...seen.values()];
  } else {
    console.error('[telegram] --input export.json or --channel <name> is required');
    process.exit(1);
  }

  const haveCovers = existsSync(COVERS) ? new Set(readdirSync(COVERS)) : new Set();
  const haveBooks = existsSync(BOOKS) ? new Set(readdirSync(BOOKS)) : new Set();
  const items = [];
  const seenIds = new Set();
  let films = 0, other = 0, noCover = 0, covers = 0, hosted = 0, hostedMissing = 0;
  for (const p of posts) {
    const b = toBook(p);
    if (b.skip) { if (b.skip === 'film') films++; else other++; continue; }
    if (seenIds.has(b.id)) continue;
    seenIds.add(b.id);
    /* The cover is a file the workflow unpacked into data/covers. If it is not
       there, the record goes in without a cover rather than with a broken path. */
    if (b.coverFile && haveCovers.has(b.coverFile)) {
      b.cover = 'data/covers/' + b.coverFile;
      covers++;
    } else {
      noCover++;
    }
    delete b.coverFile;
    /* A hosted book is readable in the site's own reader; everything else is a
       link-out to its post. A hosted claim whose file did not arrive is
       demoted to a link-out rather than pointing at a path that 404s. */
    if (b.bookFile && haveBooks.has(b.bookFile)) {
      b.file = 'data/books/' + b.bookFile;
      b.readable = true;
      hosted++;
    } else {
      if (b.bookFile) hostedMissing++;
      b.file = '';
      b.readable = false;
    }
    delete b.bookFile;
    items.push(b);
  }

  /* Merge with what is already imported. A later export can be a subset (the
     100 hosted picks arrive on their own); replacing the file would drop the
     2,500 link-outs that are already in the catalogue. Same id means the newer
     record wins, which is how a link-out becomes a hosted, readable book. */
  let previous = [];
  const tgPath = path.join(DATA, 'telegram.json');
  if (existsSync(tgPath)) {
    try {
      const old = JSON.parse(readFileSync(tgPath, 'utf8'));
      previous = Array.isArray(old.items) ? old.items : [];
    } catch (e) { previous = []; }
  }
  const merged = new Map(previous.map((b) => [b.id, b]));
  let upgraded = 0;
  for (const b of items) {
    const was = merged.get(b.id);
    if (was && !was.readable && b.readable) upgraded++;
    merged.set(b.id, { ...(was || {}), ...b });
  }
  const all = [...merged.values()];

  const doc = {
    generatedAt: new Date().toISOString(),
    channel,
    source,
    posts: posts.length,
    books: all.length,
    importedThisRun: items.length,
    upgradedToReadable: upgraded,
    covers: all.filter((b) => b.cover).length,
    hosted: all.filter((b) => b.readable === true).length,
    skipped: { filmOrSeries: films, other, coverMissing: noCover, hostedMissing },
    note: 'Books from the user\'s own Telegram channel. Each record links to its post (ext) and is metadata-only: the book file stays on Telegram, the cover is hosted under data/covers.',
    items: all,
  };
  await mkdir(DATA, { recursive: true });
  await writeFile(tgPath, JSON.stringify(doc));
  console.log('[telegram]', source, posts.length, 'posts ->', items.length, 'this run,', all.length,
    'in the catalogue,', doc.covers, 'covers,', doc.hosted, 'readable in the site reader,',
    upgraded, 'upgraded,', hostedMissing, 'hosted files missing, skipped', films, 'film/series,', other, 'other');
}

main().catch((e) => { console.error(e); process.exit(1); });
