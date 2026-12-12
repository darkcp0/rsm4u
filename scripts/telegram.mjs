#!/usr/bin/env node
/* RSM4U — Telegram channel importer.

   Reads a channel's public web preview (https://t.me/s/<channel>, no login) and
   writes data/telegram.json. Only posts that look like a book are imported:
   the post must name a book (رواية / كتاب / مؤلف / تأليف, or a document attached
   with a .pdf / .epub name). A film or series post is counted and skipped, not
   filed as a book: a catalogue that says "books" cannot take movie posts.

   A book post becomes:
     title        first line of the post, cleaned of emoji and decoration
     author       a "تأليف / المؤلف / author" line when the post has one
     description  the rest of the post
     cover        the post photo (Telegram CDN), used as the book cover
     file         the attached document, when there is one
     url          the post permalink

   Nothing is downloaded here: the catalogue stores the metadata and the cover
   URL, and the site links to the post. Telegram hosts the file, not this site.

   Usage: node scripts/telegram.mjs --channel movies_4_u_news [--pages 5]
*/
import { writeFile, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const CHANNEL = String(argOf('channel', '')).replace(/^@/, '');
const PAGES = Number(argOf('pages', '5'));
const ROOT = path.resolve(argOf('root', '.'));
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

async function getPage(before) {
  const u = new URL(`https://t.me/s/${CHANNEL}`);
  if (before) u.searchParams.set('before', String(before));
  const res = await fetch(u.toString(), { headers: { 'user-agent': UA } });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + u);
  return res.text();
}

function parsePosts(html) {
  const out = [];
  const blocks = html.split(/(?=<div class="tgme_widget_message )/);
  for (const b of blocks) {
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
      cover: photo ? unesc(photo[1]) : '',
      file: doc ? unesc(doc[1]) : '',
      fileName: docName ? strip(docName[1]) : '',
      date: time ? time[1].slice(0, 10) : '',
    });
  }
  return out;
}

function toBook(p) {
  const text = p.text || '';
  const isDocBook = /\.(pdf|epub|mobi|djvu)$/i.test(p.fileName || '') || /\.(pdf|epub)$/i.test(p.file || '');
  /* A book post is either an attached book file, or a post that names its
     author. "كاتبة روايات" inside a film synopsis is not a book post: a film
     channel is full of that sentence. */
  const authorM = text.match(/(?:تأليف|تاليف|المؤلف|المؤلفة|author)\s*[:\-–]?\s*([^\n]{2,80})/i);
  const bookish = isDocBook || (!!authorM && BOOK_WORDS.test(text));
  const filmish = FILM_WORDS.test(text) && !isDocBook;
  if (!bookish || filmish) return null;
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return {
    id: 'tg-' + p.id.replace('/', '-'),
    src: 'tg',
    title: cleanTitle(text),
    author: authorM ? authorM[1].replace(/[|•·].*$/, '').trim().slice(0, 80) : '',
    description: lines.slice(1).join('\n').slice(0, 600),
    cover: p.cover || '',
    file: p.file || '',
    details: p.url,
    added: p.date || new Date().toISOString().slice(0, 10),
    metaOnly: true,
  };
}

/* An export from a signed-in session: { channel, posts:[{ id, text|description,
   caption, title, author, date, cover|photo|image, file|document|fileName }] }.
   Field names are tolerated in several shapes because the export is written by
   another agent; nothing else is assumed about it. */
function fromExport(raw) {
  const posts = Array.isArray(raw) ? raw : (raw.posts || raw.messages || []);
  return posts.map((p, i) => {
    const text = String(p.text || p.description || p.caption || p.message || '');
    return {
      id: String(p.id || p.message_id || ('export-' + i)),
      url: p.url || p.link || '',
      text,
      cover: p.cover || p.photo || p.image || p.coverUrl || '',
      file: p.file || p.document || p.fileUrl || '',
      fileName: p.fileName || p.filename || p.documentName || '',
      date: String(p.date || p.published || '').slice(0, 10),
      title: p.title || '',
      author: p.author || '',
    };
  });
}

async function main() {
  const input = String(argOf('input', ''));
  if (input) {
    const raw = JSON.parse(readFileSync(input, 'utf8'));
    const posts = fromExport(raw);
    const books = [];
    let films = 0, other = 0;
    for (const p of posts) {
      const b = toBook(p);
      if (b) {
        if (p.title) b.title = cleanTitle(p.title);
        if (p.author) b.author = String(p.author).slice(0, 80);
        books.push(b);
      } else if (FILM_WORDS.test(p.text || '')) films++;
      else other++;
    }
    const doc = {
      generatedAt: new Date().toISOString(),
      channel: raw.channel || path.basename(input),
      source: 'export',
      posts: posts.length,
      books: books.length,
      covers: books.filter((b) => b.cover).length,
      skipped: { filmOrSeries: films, other },
      note: 'Imported from a signed-in Telegram export. Only book posts are kept.',
      items: books,
    };
    await mkdir(path.join(ROOT, 'data'), { recursive: true });
    await writeFile(path.join(ROOT, 'data', 'telegram.json'), JSON.stringify(doc));
    console.log('[telegram] export', posts.length, 'posts,', books.length, 'books,', doc.covers, 'with a cover');
    return;
  }
  if (!CHANNEL) { console.error('[telegram] --channel or --input is required'); process.exit(1); }
  const seen = new Map();
  let before = null;
  for (let page = 0; page < PAGES; page++) {
    let html = '';
    try { html = await getPage(before); } catch (e) { console.error('[telegram] page', page + 1, e.message); break; }
    const posts = parsePosts(html);
    if (!posts.length) break;
    let fresh = 0;
    for (const p of posts) if (!seen.has(p.id)) { seen.set(p.id, p); fresh++; }
    const first = posts[0].id.split('/').pop();
    console.log('[telegram] page', page + 1, 'posts', posts.length, 'new', fresh, 'oldest', first);
    if (!fresh) break;
    before = Number(first);
    if (!Number.isFinite(before)) break;
  }
  const posts = [...seen.values()];
  const books = [];
  let films = 0, other = 0;
  for (const p of posts) {
    const b = toBook(p);
    if (b) books.push(b);
    else if (FILM_WORDS.test(p.text || '')) films++;
    else other++;
  }
  const withCover = books.filter((b) => b.cover).length;
  const doc = {
    generatedAt: new Date().toISOString(),
    channel: CHANNEL,
    posts: posts.length,
    books: books.length,
    covers: withCover,
    skipped: { filmOrSeries: films, other },
    note: 'Imported from the channel public preview. Only book posts are kept; film and series posts are counted in skipped. Covers are the post photos on the Telegram CDN.',
    items: books,
  };
  await mkdir(path.join(ROOT, 'data'), { recursive: true });
  await writeFile(path.join(ROOT, 'data', 'telegram.json'), JSON.stringify(doc));
  console.log('[telegram]', posts.length, 'posts,', books.length, 'books,', withCover, 'with a cover, skipped', films, 'film/series,', other, 'other');
}

main().catch((e) => { console.error(e); process.exit(1); });
