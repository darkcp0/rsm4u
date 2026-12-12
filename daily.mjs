#!/usr/bin/env node
/* RSM4U catalogue builder.

   Builds the whole catalogue from the Internet Archive into the sharded layout
   the site reads (see catalog.js):

     data/manifest.json   shelves, counts, samples, newest and popular rows
     data/s/NNNN.json     shards of 2,000 full records
     data/q/<letter>.json search index, one file per first letter
     data/qa/<letter>.json author index, author -> identifiers
     data/idx/NN.json     identifier -> position in the catalogue

   Modes
     --mode auto           full build when there is no catalogue yet, else a
                           small incremental top-up (what the daily run does)
     --mode full           re-harvest from scratch up to --target items
     --mode incremental    keep the catalogue, add --new fresh items

   Only items that actually open are imported: the search query keeps items that
   have page scans (imagecount >= 2) or an OCR text layer (DjVuTxt), and drops
   the lending and print-disabled collections.

   Usage: node daily.mjs [--root .] [--target 100000] [--new 400] [--mode auto]
*/
import { readFile, writeFile, mkdir, readdir, rm, rename } from 'node:fs/promises';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
/* Shelf classification lives in its own module so the rules can be read and
   tested without the importer around them. */
import { classify } from './scripts/classify.mjs';
/* The curated homepage rows, and the public-domain editions they may pull in. */
import { buildRows, resolveMissing } from './scripts/curate.mjs';

/* The site and this importer share one rights gate: a comic keeps a full reader
   only with public-domain or Creative Commons evidence in its own archive
   metadata, and never for the publishers and series rights.js blocks. */
const require = createRequire(import.meta.url);
const rights = require('./rights.js');
const cat = require('./catalog.js');

const args = process.argv.slice(2);
const argOf = (name, dflt) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const ROOT = path.resolve(argOf('root', '.'));
const TARGET = Number(argOf('target', '205000'));
/* Life plus 70, counted to the end of the calendar year: a work is out of term
   only when death + 70 is already behind us. */
const TERM_NOW = new Date().getUTCFullYear();
const NEW_PER_RUN = Number(argOf('new', '400'));
const MODE = String(argOf('mode', 'auto'));
const HARVEST_DIR = String(argOf('harvest-dir', ''));
const SKIP_VIDEOS = args.indexOf('--skip-videos') >= 0;
const SKIP_COMICS = args.indexOf('--skip-comics') >= 0;
const SKIP_VERIFY = args.indexOf('--skip-verify') >= 0;

const DATA = path.join(ROOT, 'data');
const META_PATH = path.join(ROOT, 'meta.json');
const VIDEOS_PATH = path.join(ROOT, 'videos.json');

const UA = 'RSM4U-catalogue-builder/2.0 (+https://darkcp0.github.io/rsm4u/)';
const IA = 'https://archive.org';
const log = (...a) => console.log('[rsm4u]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, tries = 5) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow' });
      if (res.status === 429 || res.status >= 500) throw new Error('HTTP ' + res.status);
      if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
      return await res.json();
    } catch (e) {
      if (i === tries - 1) throw e;
      await sleep(800 * (i + 1));
    }
  }
}

async function pool(items, worker, size = 12) {
  const queue = items.slice();
  const runners = Array.from({ length: Math.min(size, queue.length || 1) }, async () => {
    while (queue.length) await worker(queue.shift());
  });
  await Promise.all(runners);
}

const clean = (s, n = 220) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const pad = (n, w) => { let s = String(n); while (s.length < w) s = '0' + s; return s; };
const arabic = cat.ARABIC;

/* ---------- categories ---------- */
/* The old rules here were substring regexes, which filed a Quran in the Warsh
   transmission under روايات because "برواية" contains "رواية". Classification
   now lives in scripts/classify.mjs and matches whole words. */

/* Shelves in display order. Every item gets exactly one, so a shelf is a
   contiguous run of the catalogue and browsing loads one shard, not a list. */
const SHELF_META = [
  ['novels', 'روايات', 'Novels'],
  ['stories', 'قصص', 'Stories'],
  ['kids', 'كتب وقصص الأطفال', 'Children'],
  ['religion', 'كتب دينية', 'Religion'],
  ['aco', 'المكتبة العربية', 'Arabic library'],
  ['morocco-law', 'القانون المغربي', 'Moroccan law'],
  ['medicine', 'طب وصحة', 'Medicine & health'],
  ['history', 'تاريخ وحضارة', 'History'],
  ['literature', 'أدب', 'Literature'],
  ['poetry', 'شعر ودواوين', 'Poetry'],
  ['philosophy', 'فلسفة وفكر', 'Philosophy'],
  ['selfdev', 'تنمية ذاتية', 'Self-development'],
  ['science', 'علوم', 'Science'],
  ['language', 'لغة ومعاجم', 'Language'],
  ['economy', 'اقتصاد وأعمال', 'Economy & business'],
  ['politics', 'سياسة', 'Politics'],
  ['cooking', 'طبخ', 'Cooking'],
  ['travel', 'رحلات وجغرافيا', 'Travel'],
  ['audio', 'روايات مسموعة', 'Audiobooks'],
  ['general', 'كتب عامة', 'General'],
  ['comics', 'قصص مصورة وكوميكس', 'Comics & manga'],
  ['en-all', 'كتب بالإنجليزية', 'English books'],
];
const SHELF_IDS = SHELF_META.map((s) => s[0]);
/* Tie-break order when two subjects score the same: religion first, because a
   hadith collection titled "رواية فلان" is a hadith collection, and medicine
   before the general humanities. */
const GENRE_SHELVES = ['religion', 'medicine', 'novels', 'stories', 'history', 'literature', 'poetry', 'philosophy', 'selfdev', 'science', 'language', 'economy', 'politics', 'cooking', 'travel'];

/* One shelf per item. The strongest subject wins, not the first one in the
   display order: موطأ الإمام مالك carries both religion and novels, and it is a
   hadith book. A record with no scores at all (one classified by the old
   substring rules) keeps the old first-match behaviour. */
function shelfOf(b) {
  if (b.src === 'aco') return 'aco';
  if (b.src === 'wikisource') return 'stories';
  if (b.src === 'ia-fiction') return 'novels';
  if (b.audio) return 'audio';
  if (b.law) return 'morocco-law';
  if (b.comic) return 'comics';
  if (b.lang === 'en') return 'en-all';
  if (b.kids) return 'kids';
  const g = b.genres || [];
  const sc = b.__scores || {};
  let best = '', bestScore = 0;
  for (const id of GENRE_SHELVES) {
    if (!g.includes(id)) continue;
    const s = sc[id] || 0;
    if (s > bestScore) { best = id; bestScore = s; }
  }
  if (best) return best;
  for (const id of GENRE_SHELVES) if (g.includes(id)) return id;
  return 'general';
}

/* The subject text the archive gave us, kept on the record: it is what lets a
   later run re-classify an item without re-harvesting it, and it is evidence a
   human can check when a shelf looks wrong. */
function subjectText(doc) {
  return clean(Array.isArray(doc.subject) ? doc.subject.join(' ; ') : doc.subject, 140);
}

/* ---------- Internet Archive ---------- */
const TEXT_BASE = 'mediatype:texts AND -collection:inlibrary -collection:printdisabled AND (imagecount:[2 TO 99999] OR format:DjVuTxt)';
const Q_ARABIC = 'language:ara AND ' + TEXT_BASE;
const Q_ENGLISH = 'language:eng AND mediatype:texts AND collection:gutenberg';
const Q_COMICS = 'mediatype:texts AND collection:(comics OR comics_in_manga) AND -collection:inlibrary';
const SCRAPE_FIELDS = 'identifier,title,creator,year,language,downloads,publicdate,subject,format';

/* The scrape API walks the whole result set with a cursor, which is how a full
   100,000-item build stays inside the runner's time limit: 10,000 rows a call,
   no deep-paging cap. */
async function scrape(q, onPage, cacheKey) {
  let cursor = null, seen = 0, total = null;
  const dir = HARVEST_DIR ? path.join(HARVEST_DIR, cacheKey) : '';
  if (dir) await mkdir(dir, { recursive: true });
  for (let page = 1; page <= 400; page++) {
    const cacheFile = dir ? path.join(dir, pad(page, 3) + '.json') : '';
    let d = null;
    if (cacheFile && existsSync(cacheFile)) {
      try { d = JSON.parse(await readFile(cacheFile, 'utf8')); } catch (e) { d = null; }
    }
    if (!d) {
      const u = new URL(IA + '/services/search/v1/scrape');
      u.searchParams.set('q', q);
      u.searchParams.set('fields', SCRAPE_FIELDS);
      u.searchParams.set('count', '10000');
      if (cursor) u.searchParams.set('cursor', cursor);
      try {
        d = await getJson(u.toString());
      } catch (e) {
        log('scrape page', page, 'failed', e.message);
        break;
      }
      if (cacheFile) await writeFile(cacheFile, JSON.stringify(d));
      await sleep(250);
    }
    const items = (d && d.items) || [];
    if (total === null) total = d && d.total;
    seen += items.length;
    onPage(items);
    if (!items.length || !d.cursor || d.cursor === cursor) break;
    cursor = d.cursor;
    if (page % 5 === 0) log('scrape', seen, '/', total);
  }
  log('scraped', seen, 'of', total);
  return { seen, total };
}

async function advancedSearch(q, { rows = 1000, page = 1, sort = 'downloads desc' } = {}) {
  const params = new URLSearchParams();
  params.set('q', q);
  params.set('rows', String(rows));
  params.set('page', String(page));
  params.set('output', 'json');
  params.set('sort[]', sort);
  ['identifier', 'title', 'creator', 'year', 'subject', 'downloads', 'publicdate', 'imagecount', 'language'].forEach((f) => params.append('fl[]', f));
  const d = await getJson(`${IA}/advancedsearch.php?${params.toString()}`);
  return (d && d.response && d.response.docs) || [];
}

function cleanTitle(s) {
  if (!s) return '';
  let t = String(s);
  t = t.replace(/\s*[:|\-–—]\s*Free Download, Borrow, and Streaming.*$/i, '');
  t = t.replace(/\s*[:|\-–—]\s*Internet Archive.*$/i, '');
  t = t.replace(/\bFree Download, Borrow, and Streaming\b/gi, '');
  t = t.replace(/\bInternet Archive\b/gi, '');
  t = t.replace(/\s*[:|\-–—]\s*Free Download\b.*$/i, '');
  t = t.replace(/\[(?:microform|electronic resource|electronic text|text|sound recording|manuscript|electronic|cd-rom)[^\]]{0,40}\]/gi, '');
  t = t.replace(/\((?:microform|electronic resource|electronic text)\)/gi, '');
  const parts = t.split(/\s+[-–—]\s+/);
  if (parts.length === 2) {
    const a = parts[0].trim(), b = parts[1].trim();
    const al = a.toLowerCase(), bl = b.toLowerCase();
    if (al === bl || al.indexOf(bl) === 0 || bl.indexOf(al) === 0) t = a.length >= b.length ? a : b;
  }
  const p2 = t.split(/\s+[-–—]\s+/);
  if (p2.length === 2) {
    const ar = /[\u0600-\u06FF]/, x = p2[0].trim(), y = p2[1].trim();
    if (ar.test(x) && !ar.test(y) && y.split(/\s+/).length <= 6) t = x;
    else if (ar.test(y) && !ar.test(x) && x.split(/\s+/).length <= 6) t = y;
  }
  const m = t.match(/^(.*[\u0600-\u06FF].*?)\s+([A-Za-z][A-Za-z0-9.'\- ]{0,30})$/);
  if (m && m[1].length > m[2].length * 2) t = m[1];
  return t.replace(/\s{2,}/g, ' ').replace(/^[\s:;,.\-–—]+/, '').replace(/[\s:;,.\-–—]+$/, '').trim();
}

function bookFromDoc(doc, today, lang) {
  const sub = subjectText(doc);
  const title = cleanTitle(clean(doc.title, 200));
  const creator = Array.isArray(doc.creator) ? doc.creator[0] : (doc.creator || '');
  const added = /^\d{4}-\d{2}-\d{2}/.test(String(doc.publicdate || '')) ? String(doc.publicdate).slice(0, 10) : today;
  const c = classify({ title, author: creator, sub });
  const b = {
    id: doc.identifier,
    src: 'ia',
    ident: doc.identifier,
    title,
    author: clean(creator, 120),
    year: Number(doc.year) || null,
    ar: arabic.test(title),
    genres: c.genres,
    kids: c.kids,
    sub,
    downloads: Number(doc.downloads) || 0,
    added,
  };
  /* A legal subject alone does not open the Moroccan-law shelf: only the
     curated list in data/law-morocco.json does, because that shelf carries
     licence evidence per item. */
  if (lang === 'en') { b.lang = 'en'; b.ar = false; }
  const pages = parseInt(doc.imagecount, 10) || 0;
  if (pages >= 2) b.pages = pages;
  /* The archive lists every file an item holds. DjVuTXT, EPUB and a text PDF
     mean a machine can read the words aloud; Image Container PDF means the
     pages are pictures. Detection from the file inventory, not a guess from an
     extension. */
  const fmt = Array.isArray(doc.format) ? doc.format.join('|') : String(doc.format || '');
  if (fmt) b.fmt = fmt;
  return b;
}

/* A book only earns a place if a reader would open something. The query
   already guarantees page scans or a text layer; this also drops titles that
   are only digits or symbols. */
function usable(b) {
  if (!b || !b.id || !b.title) return false;
  const n = cat.norm(b.title);
  if (n.replace(/[^\p{L}]/gu, '').length < 3) return false;
  return true;
}

function dedupe(list) {
  const seen = new Map();
  for (const b of list) {
    if (!usable(b)) continue;
    const key = cat.norm(b.title).slice(0, 90) + '|' + cat.norm(b.author).slice(0, 30);
    const prev = seen.get(key);
    if (!prev || (b.downloads || 0) > (prev.downloads || 0)) seen.set(key, b);
  }
  return [...seen.values()];
}

/* ---------- comics: the rights gate stays exactly as it was ---------- */
async function applyComicRights(b, today) {
  let meta = null;
  try {
    meta = await getJson(`${IA}/metadata/${b.ident}`);
  } catch (e) {
    meta = null;
  }
  const v = rights.classify(b, meta);
  b.rights = { status: v.status, evidence: v.evidence || '', reason: v.reason || '', checked: today };
  b.readable = v.readable === true;
  return b;
}

/* ---------- Moroccan law, from the curated list ----------

   data/law-morocco.json is the only way an item reaches the Moroccan-law shelf.
   A row is kept only when it names its licence and its evidence: the official
   text of a law (excluded from copyright by Moroccan law 2-00, art. 7), a
   public-domain scan, or an openly licensed work. An item with no evidence is
   dropped, not listed. An item with no archive.org identifier is metadata-only:
   it shows in the shelf and links to its source, and the reader refuses it
   instead of opening a page that cannot load.
*/
/* Cover verdicts from scripts/covers.py: a cover measured as a near-flat
   rectangle is not shown, because the browser cannot check it itself (archive
   covers come back without CORS headers) and a white box is worse than none. */
const COVER_FLAGS_PATH = path.join(DATA, 'cover-flags.json');
function loadCoverFlags() {
  if (!existsSync(COVER_FLAGS_PATH)) return {};
  try { return JSON.parse(require('node:fs').readFileSync(COVER_FLAGS_PATH, 'utf8')); } catch (e) { return {}; }
}

const LAW_PATH = path.join(DATA, 'law-morocco.json');
async function loadLawItems(today) {
  if (!existsSync(LAW_PATH)) return [];
  let doc = null;
  try { doc = JSON.parse(await readFile(LAW_PATH, 'utf8')); } catch (e) { log('law list unreadable', e.message); return []; }
  const rows = (doc && doc.items) || [];
  const out = [];
  let skipped = 0;
  for (const it of rows) {
    if (!it || !it.id || !it.title || !it.licence || !it.evidence) { skipped++; continue; }
    const readable = it.readable !== false && !!it.ident;
    const b = {
      id: String(it.id),
      src: it.ident ? 'ia' : 'official',
      ident: it.ident || undefined,
      title: clean(it.title, 200),
      author: clean(it.author || '', 120),
      year: it.year || null,
      ar: arabic.test(it.title),
      genres: ['law'],
      kids: false,
      law: true,
      downloads: 0,
      added: it.added || today,
      sub: clean(it.subject || '', 140),
      licence: clean(it.licence, 60),
      evidence: clean(it.evidence, 200),
    };
    if (it.details) b.details = it.details;
    if (it.cover) b.cover = it.cover;
    if (!readable) { b.metaOnly = true; b.readable = false; }
    if (it.year) b.year = it.year;
    out.push(b);
  }
  if (skipped) log('law list: dropped', skipped, 'rows with no licence evidence');
  log('moroccan law', out.length, 'items,', out.filter((b) => !b.metaOnly).length, 'readable');
  return out;
}

/* ---------- the user's own Telegram channel ----------

   scripts/telegram.mjs reads the channel's public preview and writes
   data/telegram.json. Only posts that are books are in it: the importer keeps a
   post only when it carries a book file or names its author. The item is
   metadata-only here (Telegram hosts the file, not this site) but it carries
   the post's own photo as its cover, so the shelf never shows a placeholder.
*/
const TG_PATH = path.join(DATA, 'telegram.json');
async function loadTelegramItems(today) {
  if (!existsSync(TG_PATH)) return [];
  let doc = null;
  try { doc = JSON.parse(await readFile(TG_PATH, 'utf8')); } catch (e) { log('telegram list unreadable', e.message); return []; }
  const out = [];
  for (const it of (doc && doc.items) || []) {
    if (!it || !it.id || !it.title) continue;
    const c = classify({ title: it.title, author: it.author, sub: it.description });
    const b = {
      id: String(it.id),
      src: 'tg',
      title: clean(it.title, 200),
      author: clean(it.author || '', 120),
      year: it.year || null,
      ar: arabic.test(it.title),
      genres: c.genres.length ? c.genres : ['novels'],
      kids: false,
      downloads: 0,
      added: it.added || today,
      sub: clean(it.description || '', 140),
      /* Readable means the site hosts the file and the reader can open it.
         Everything else is a link-out and fails closed. */
      metaOnly: it.readable !== true,
      readable: it.readable === true,
    };
    if (it.cover) b.cover = it.cover;
    /* The post link: `ext` says where the book is read, `details` is the field
       the site's detail page and the reader's fallback already link to. */
    const link = it.ext || it.details || '';
    if (link) { b.ext = link; b.details = link; }
    if (it.file) b.file = it.file;      /* data/books/<name>.pdf, hosted here */
    out.push(b);
  }
  log('telegram', out.length, 'book posts,', out.filter((b) => b.cover).length, 'with a cover');
  return out;
}

/* ---------- the Arabic legends ----------

   data/legends-arabic.json is a curated list, like the Moroccan law shelf: each
   record is a famous Arabic novel whose author died at least fifty years ago,
   with the death year kept as licence evidence. The build carries them as
   readable records with their own cover, description and author, so the legends
   row is Arabic and every card in it opens in the site's reader. */
const ARABIC_LEGENDS_PATH = path.join(DATA, 'legends-arabic.json');
async function loadArabicLegends(today) {
  if (!existsSync(ARABIC_LEGENDS_PATH)) return [];
  let store = null;
  try { store = JSON.parse(await readFile(ARABIC_LEGENDS_PATH, 'utf8')); } catch (e) {
    log('legends list unreadable', e.message);
    return [];
  }
  const out = [];
  for (const r of (store.items || [])) {
    if (!r.id || !r.title) continue;
    out.push({
      id: r.id,
      src: 'ia',
      ident: r.id,
      title: r.title,
      author: r.author || '',
      ar: true,
      lang: 'ar',
      genres: ['novels'],
      cover: r.cover,
      details: r.details,
      desc: r.desc || '',
      descSrc: r.desc ? (r.descSrc || 'catalogue editorial') : '',
      readable: true,
      legend: true,
      /* A record whose only image is a scanned title page: the site draws a
         designed cover instead of showing the page. */
      blank: r.coverStyle === 'render',
      coverRender: r.coverStyle === 'render',
      licence: r.evidence || '',
      downloads: r.downloads || 0,
      added: today,
    });
  }
  if (out.length) log('arabic legends', out.length, 'records');
  return out;
}

/* ---------- audiobooks ----------

   LibriVox recordings on the Internet Archive: public domain, per-track
   metadata, and files that answer range requests with CORS open, so they play
   in the site without a redirect. scripts/audio.py harvests them into
   data/audio.json; this only reads that file, so a build never depends on the
   archive being reachable.

   An audiobook is readable false and playable true: there is no page to read,
   there is something to listen to. */
const AUDIO_PATH = path.join(DATA, 'audio.json');
async function loadAudioItems(today) {
  if (!existsSync(AUDIO_PATH)) return [];
  let store = null;
  try {
    store = JSON.parse(await readFile(AUDIO_PATH, 'utf8'));
  } catch (e) {
    log('audio store unreadable', e.message);
    return [];
  }
  const out = [];
  for (const v of Object.values((store && store.items) || {})) {
    const tracks = (v.tracks || []).filter((t) => t && t.u && /^https:\/\/[^/]+\.archive\.org\//.test(t.u));
    if (!tracks.length) continue;
    out.push({
      id: v.id || 'ia-audio:' + v.ident,
      src: 'ia-audio',
      ident: v.ident,
      title: v.title,
      author: v.author || '',
      year: v.year || null,
      lang: v.lang === 'ar' ? 'ar' : (v.lang || 'other'),
      ar: v.lang === 'ar',
      cover: v.cover,
      details: v.details,
      audio: {
        t: tracks.map((t) => [t.t, t.u, t.l || 0]),
        d: v.duration || tracks.reduce((n, t) => n + (t.l || 0), 0),
        tc: tracks.length,
        /* LibriVox recordings are volunteer human readings: that is what the
           collection is, so narrator is "human" on every one. Quality is a
           separate question and nobody has listened to these end to end, so the
           review verdict is "unreviewed", not a pass. */
        narrator: 'human',
        qualityReview: 'unreviewed',
      },
      playable: true,
      readable: false,
      downloads: v.downloads || 0,
      genres: [],
      added: today,
    });
  }
  if (out.length) log('audiobooks', out.length, 'recordings,', out.reduce((n, b) => n + b.audio.tc, 0), 'tracks');
  return out;
}

/* ---------- Arabic Collections Online ----------

   Scans of Arabic printed books from NYU Abu Dhabi and its partners, served as
   IIIF. A record here is readable in the site's own reader: it carries the
   manifest, the image-API base and the canvas count, and the reader asks for one
   page image when a page is opened. Nothing is prefetched - one of these volumes
   runs to 1,414 pages, so a prefetch would be a megabyte of nothing.

   data/aco-verified.json is written by scripts/aco-confirm.py and only contains
   volumes that cleared both gates: the author's death year confirmed by a second
   source, and the edition's own record naming no translator, editor or adapter.
   The file is absent until that pass has run, and then nothing ships. */
const ACO_PATH = (() => {
  const direct = path.join(DATA, 'aco-verified.json');
  try {
    const alts = readdirSync(DATA).filter((f) => /aco-verified.*\.json$/.test(f));
    let best = null, bestN = -1;
    for (const f of alts) {
      try { const d = JSON.parse(readFileSync(path.join(DATA, f), 'utf8')); const n = Array.isArray(d.volumes) ? d.volumes.length : 0; if (n > bestN) { bestN = n; best = f; } } catch (e) {}
    }
    if (best) return path.join(DATA, best);
  } catch (e) {}
  return direct;
})();
async function loadAcoItems(today) {
  if (!existsSync(ACO_PATH)) return [];
  let store = null;
  try {
    store = JSON.parse(await readFile(ACO_PATH, 'utf8'));
  } catch (e) {
    log('aco store unreadable', e.message);
    return [];
  }
  const out = [];
  for (const v of (store && store.volumes) || []) {
    if (!v || !v.id || !v.manifest || !v.pages) continue;
    out.push({
      id: v.id,
      src: 'aco',
      title: v.titleAr || v.title,
      titleLatin: v.title,
      author: v.authorAr || v.author,
      year: (String(v.published || '').match(/\d{4}/) || [null])[0],
      lang: 'ar',
      ar: true,
      pages: v.pages,
      desc: v.desc || undefined,
      descSrc: v.descSrc || undefined,
      /* Page on demand: the reader turns this into one image request per page. */
      iiif: { m: v.manifest, i: v.imageApi, n: v.pages },
      /* The rights evidence travels with the record and the verdict below is the
         only thing that can open it. */
      acoRights: v.rights,
      /* No cover art exists: page 1 of these scans is the binding board. The
         card is drawn from the Arabic title and author. */
      blank: true,
      coverRender: true,
      verified: true,
      downloads: 0,
      genres: [],
      added: today,
    });
  }
  if (out.length) log('aco volumes', out.length, 'readable on demand,',
    out.reduce((n, b) => n + b.pages, 0), 'pages behind them');
  return out;
}

/* ---------- archive.org fiction that cleared the verifier ----------

   scripts/archive-fiction.py walks the archive's fiction by download count and
   keeps only the items that clear both conditions: the author's death year
   confirmed by a second source, and the item's own metadata naming no
   translator, editor or adapter. The file holds one wave; a later wave adds to
   it rather than replacing it, so what has shipped stays shipped. */
const IA_FICTION_PATH = path.join(DATA, 'archive-fiction.json');
async function loadArchiveFiction(today) {
  if (!existsSync(IA_FICTION_PATH)) return [];
  let store = null;
  try {
    store = JSON.parse(await readFile(IA_FICTION_PATH, 'utf8'));
  } catch (e) {
    log('archive fiction store unreadable', e.message);
    return [];
  }
  const out = [];
  for (const v of (store && store.items) || []) {
    if (!v || !v.ident || !v.title) continue;
    out.push({
      id: v.id || 'ia:' + v.ident,
      src: 'ia-fiction',
      ident: v.ident,
      title: v.title,
      author: v.author || '',
      year: v.year || null,
      lang: v.lang === 'en' ? 'en' : (v.lang === 'ar' ? 'ar' : (v.lang || 'other')),
      ar: v.lang === 'ar',
      fmt: v.fmt || '',
      downloads: v.downloads || 0,
      iaRights: v.rights,
      verified: true,
      genres: [],
      added: today,
    });
  }
  if (out.length) log('archive fiction', out.length, 'verified novels in this wave');
  return out;
}

/* ---------- the owner's own Telegram channel ----------

   The channel is his publishing tool: a post becomes a record. scripts/tg-sync.mjs
   drains the bot's updates, downloads the post's file and image once, and keeps an
   import log keyed by post id. A post he marked as a modern commercial edition is
   flagged rather than published, and waits for a person to decide. */
const TG_OWN_PATH = (() => {
  const direct = path.join(DATA, 'tg-own.json');
  try {
    const alts = readdirSync(DATA).filter((f) => /(^|-)tg-own.*\.json$/.test(f));
    let best = null, bestN = -1;
    for (const f of alts) {
      try { const full = path.join(DATA, f); const d = JSON.parse(readFileSync(full, 'utf8')); if (!Array.isArray(d.posts)) continue; const n = statSync(full).size; if (n > bestN) { bestN = n; best = f; } } catch (e) {}
    }
    if (best) return path.join(DATA, best);
  } catch (e) {}
  return direct;
})();
async function loadOwnChannel(today) {
  if (!existsSync(TG_OWN_PATH)) return [];
  let store = null;
  try {
    store = JSON.parse(await readFile(TG_OWN_PATH, 'utf8'));
  } catch (e) {
    log('own channel store unreadable', e.message);
    return [];
  }
  const out = [];
  let flagged = 0;
  for (const p of (store && store.posts) || []) {
    if (!p || !p.post_id || !p.title) continue;
    if (p.flagged) { flagged++; continue; }
    out.push({
      id: 'tg-own:' + p.post_id,
      src: 'tg-own',
      ident: null,
      title: p.title,
      author: p.author || '',
      desc: p.description || undefined,
      descSrc: p.descSrc || undefined,
      cover: p.cover || undefined,
      file: p.file || undefined,
      year: (String(p.date || '').match(/\d{4}/) || [null])[0],
      lang: /[\u0600-\u06ff]/.test(String(p.title)) ? 'ar' : 'other',
      ar: /[\u0600-\u06ff]/.test(String(p.title)),
      metaOnly: !p.file,
      postUrl: p.post_url,
      tgOwn: { post_id: p.post_id, url: p.post_url },
      verified: true,
      downloads: 0,
      genres: [],
      added: today,
    });
  }
  if (out.length || flagged) log('own channel', out.length, 'posts in the catalogue,', flagged, 'flagged for a decision');
  return out;
}

/* ---------- Arabic Wikisource: classical narrative under GFDL ----------

   The transcription is GFDL, not public domain, so the credit travels with the
   record: the source page, the author named on it, and the licence named in the
   rights evidence. Each work is one record with its chapters stitched into a
   single text, so a maqama collection opens as one book and reads through rather
   than becoming fifty cards. */
const WS_PATH = path.join(DATA, 'wikisource.json');
async function loadWikisource(today) {
  if (!existsSync(WS_PATH)) return [];
  let store = null;
  try {
    store = JSON.parse(await readFile(WS_PATH, 'utf8'));
  } catch (e) {
    log('wikisource store unreadable', e.message);
    return [];
  }
  const out = [];
  for (const w of (store && store.works) || []) {
    if (!w || !w.id) continue;
    /* The work ships as ordered chunks, because a single file cannot go through
       the upload path: 180 KB pieces cut on paragraph breaks, plus an index that
       names the order. The reader loads the first and appends the next. */
    const chunks = (w.chunks || []).filter((c) => c && existsSync(path.join(ROOT, c)));
    if (!chunks.length) continue;
    out.push({
      id: w.id,
      src: 'wikisource',
      title: w.title,
      author: w.author || '',
      lang: 'ar',
      ar: true,
      text: true,
      file: chunks[0],
      wsChunks: chunks,
      wsIndex: w.index || null,
      pages: w.pages || null,
      desc: w.attribution || undefined,
      descSrc: w.attribution ? 'the licence line required by the source' : undefined,
      wsAttribution: w.attribution,
      wsSource: w.sourceUrl,
      wsLicence: w.licence || 'GFDL',
      verified: true,
      downloads: 0,
      genres: [],
      added: today,
    });
  }
  if (out.length) log('wikisource', out.length, 'works,',
    out.reduce((n, b) => n + (b.pages || 0), 0), 'chapters stitched into single texts');
  return out;
}

/* ---------- animation (openly licensed only, unchanged) ---------- */
async function buildVideos(today) {
  let store = { version: 1, generatedAt: '', videos: {} };
  if (existsSync(VIDEOS_PATH)) {
    try {
      const prev = JSON.parse(await readFile(VIDEOS_PATH, 'utf8'));
      if (prev && prev.videos) store = prev;
    } catch (e) {}
  }
  let docs = [];
  try {
    const params = new URLSearchParams();
    params.set('q', 'mediatype:movies AND collection:(animationandcartoons OR classic_cartoons OR animation)');
    params.set('rows', '400');
    params.set('page', '1');
    params.set('output', 'json');
    params.set('sort[]', 'downloads desc');
    ['identifier', 'title', 'creator', 'year', 'licenseurl', 'collection', 'downloads'].forEach((f) => params.append('fl[]', f));
    const d = await getJson(`${IA}/advancedsearch.php?${params.toString()}`);
    docs = (d && d.response && d.response.docs) || [];
  } catch (e) { log('animation search failed', e.message); }

  const openLicence = (item) => {
    const meta = item.metadata || {};
    const lic = String(meta.licenseurl || meta.rights || '').toLowerCase();
    const coll = Array.isArray(meta.collection) ? meta.collection : [meta.collection].filter(Boolean);
    if (/creativecommons\.org|publicdomain|public domain/.test(lic)) return true;
    return coll.some((c) => /publicdomain|public_domain|classic_cartoons/.test(String(c)));
  };

  let added = 0;
  await pool(docs, async (doc) => {
    if (!doc.identifier || !doc.title || store.videos[doc.identifier]) return;
    try {
      const m = await getJson(`${IA}/metadata/${doc.identifier}`);
      if (!openLicence(m)) return;
      const files = (m.files || []).map((f) => f.name);
      const mp4 = files.find((n) => /\.mp4$/i.test(n) && !/_512kb\.mp4$/i.test(n)) || files.find((n) => /\.mp4$/i.test(n)) || files.find((n) => /\.(ogv|webm)$/i.test(n));
      if (!mp4) return;
      store.videos[doc.identifier] = {
        id: doc.identifier,
        title: cleanTitle(clean(doc.title, 200)),
        author: clean(Array.isArray(doc.creator) ? doc.creator[0] : (doc.creator || m.metadata.creator || ''), 120),
        year: doc.year || null,
        cover: `${IA}/services/img/${doc.identifier}`,
        video: `${IA}/download/${doc.identifier}/${encodeURIComponent(mp4)}`,
        details: `${IA}/details/${doc.identifier}`,
        licence: (m.metadata.licenseurl || m.metadata.rights || 'public domain').slice(0, 120),
        downloads: doc.downloads || 0,
        added: today,
      };
      added++;
    } catch (e) { /* skip */ }
  }, 20);

  const list = Object.values(store.videos).sort((a, b) => (b.downloads || 0) - (a.downloads || 0)).slice(0, 500);
  store.videos = Object.fromEntries(list.map((v) => [v.id, v]));
  store.version = 1;
  store.generatedAt = new Date().toISOString();
  store.counts = { videos: list.length };
  await writeFile(VIDEOS_PATH, JSON.stringify(store));
  log('videos', list.length, 'added', added);
  return list.length;
}

/* ---------- climbing the Arabic harvest ----------

   A full pass over the archive is one long job: one killed runner leaves the
   data half-written and lands nothing. So the catalogue climbs instead. The
   scrape cursor is kept in data/harvest-state.json and written after every
   page, and each run takes only --new items before it stops. A run that dies
   resumes at the last page it finished, and a run that finishes early simply
   leaves the rest for tomorrow. The cursor is the archive's own token, so there
   is no deep-paging cap to hit.
*/
const CLIMB_STATE = path.join(DATA, 'harvest-state.json');
async function climbArabic(today, byId, budget) {
  let st = { cursor: null, done: false, seen: 0 };
  if (existsSync(CLIMB_STATE)) {
    try { st = { ...st, ...JSON.parse(await readFile(CLIMB_STATE, 'utf8')) }; } catch (e) {}
  }
  if (st.done) { log('arabic harvest complete; nothing left to climb'); return []; }
  const acc = [];
  let cursor = st.cursor || null;
  for (let page = 1; page <= 60; page++) {
    const u = new URL(IA + '/services/search/v1/scrape');
    u.searchParams.set('q', Q_ARABIC);
    u.searchParams.set('fields', SCRAPE_FIELDS);
    u.searchParams.set('count', '5000');
    if (cursor) u.searchParams.set('cursor', cursor);
    let d = null;
    try { d = await getJson(u.toString()); } catch (e) { log('climb page failed', e.message); break; }
    const rows = (d && d.items) || [];
    if (!rows.length) { st.done = true; break; }
    for (const doc of rows) {
      if (!doc || !doc.identifier || !doc.title) continue;
      if (byId.has(doc.identifier)) continue;
      const b = bookFromDoc(doc, today);
      if (b.ar && usable(b)) acc.push(b);
    }
    st.seen = (st.seen || 0) + rows.length;
    cursor = d.cursor || null;
    st.cursor = cursor;
    await writeFile(CLIMB_STATE, JSON.stringify(st));
    log('climb page', page, 'seen', st.seen, 'new', acc.length);
    if (!cursor) { st.done = true; await writeFile(CLIMB_STATE, JSON.stringify(st)); break; }
    if (acc.length >= budget) break;
    await sleep(200);
  }
  const picked = dedupe(acc).sort((a, b) => (b.downloads || 0) - (a.downloads || 0)).slice(0, budget);
  log('climb picked', picked.length, 'new arabic items');
  return picked;
}

/* ---------- existing catalogue ---------- */
async function loadExisting() {
  const dir = path.join(DATA, 's');
  const out = [];
  if (existsSync(dir)) {
    const files = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
    for (const f of files) {
      try {
        const rows = JSON.parse(await readFile(path.join(dir, f), 'utf8'));
        if (Array.isArray(rows)) out.push(...rows);
      } catch (e) { log('shard unreadable', f, e.message); }
    }
  }
  if (!out.length && existsSync(path.join(ROOT, 'books.json'))) {
    /* One-time migration from the old single-file catalogue. */
    try {
      const old = JSON.parse(await readFile(path.join(ROOT, 'books.json'), 'utf8'));
      out.push(...Object.values(old.books || {}));
      log('migrated', out.length, 'books from books.json');
    } catch (e) { log('books.json unreadable', e.message); }
  }
  return out;
}

/* ---------- writing the sharded catalogue ---------- */
async function resetDir(name) {
  const dir = path.join(DATA, name);
  await mkdir(dir, { recursive: true });
  for (const f of await readdir(dir).catch(() => [])) await rm(path.join(dir, f));
  return dir;
}


/* Shards are written into a staging directory and swapped in only when every
   one of them is on disk. A run that is killed halfway leaves the published
   shards untouched and the old manifest still matching them, instead of a
   half-written catalogue the site would read. */
async function writeShards(items, shelfNames) {
  const stage = path.join(DATA, '.s-build');
  await mkdir(stage, { recursive: true });
  for (const f of await readdir(stage).catch(() => [])) await rm(path.join(stage, f));
  const shards = [];
  for (let i = 0; i < items.length; i += cat.SHARD_SIZE) {
    const chunk = items.slice(i, i + cat.SHARD_SIZE);
    const base = pad(i / cat.SHARD_SIZE, 4) + '.json';
    await writeFile(path.join(stage, base), JSON.stringify(chunk));
    shards.push({ f: 'data/s/' + base, n: chunk.length, shelf: shelfNames[i] });
  }
  const live = path.join(DATA, 's');
  const old = path.join(DATA, '.s-old');
  await rm(old, { recursive: true, force: true });
  if (existsSync(live)) await rename(live, old);
  await rename(stage, live);
  await rm(old, { recursive: true, force: true });
  return shards;
}

/* A shelf is a contiguous run, so it is stored as shard offsets: the browser
   fetches one shard and slices it, with no per-shelf id list to download. */
function rangesFor(shelfNames) {
  const out = {};
  let start = 0;
  for (let i = 1; i <= shelfNames.length; i++) {
    if (i === shelfNames.length || shelfNames[i] !== shelfNames[start]) {
      const shelf = shelfNames[start];
      if (!out[shelf]) out[shelf] = [];
      let s = start;
      while (s < i) {
        const shard = cat.shardIndex(s);
        const pos = s - shard * cat.SHARD_SIZE;
        const take = Math.min(i - s, cat.SHARD_SIZE - pos);
        out[shelf].push([shard, pos, take]);
        s += take;
      }
      start = i;
    }
  }
  return out;
}

/* One search-index entry: [title, author, id, readable(0/1), lang('a'|'e'), shelfCode].
   The last three are what the site's filters read, so a search never has to
   download a shard to know a book's language or shelf. */
/* A record has a text source when the archive's own file inventory says so.
   Nothing else counts: an unknown record answers 0, because a listen button on
   a scan is a dead button. */
function hasText(b) {
  if (b.audio) return false;
  if (b.text === true) return true;
  if (!b.fmt) return false;
  return /DjVuTXT|EPUB|Text PDF|Additional Text PDF|DjVu XML|Kindle/i.test(b.fmt);
}

function entryFor(b) {
  /* A metadata-only item (an official text we link to but do not host) is not
     readable here, whatever its shelf. */
  /* An audiobook has no pages: it is playable, not readable. */
  const readable = b.audio ? false : (b.metaOnly ? false : (!b.comic || b.readable === true));
  const pop = Math.min(9, Math.max(0, Math.floor(Math.log10((b.downloads || 0) + 1))));
  const entry = [
    String(b.title || '').slice(0, 60),
    String(b.author || '').slice(0, 28),
    b.id,
    readable ? 1 : 0,
    b.lang === 'en' ? 'e' : 'a',
    cat.shelfCode(shelfOf(b)),
    b.kids ? 'c' : '',
    pop
  ];
  /* Position 8 is the cover flag: "b" when the cover was measured blank, an
     empty string otherwise, so position 9 always lands in the same place.
     Position 9 is the text flag: 1 when this build detected a real readable
     text source (EPUB, DjVu text, or a text-layer PDF in the item's own file
     inventory), 0 otherwise. A listen button may only appear on a 1: reading a
     scan aloud is exactly what cannot be done.

     Both are trailing, so a reader that stops at position 7 is unaffected. */
  entry.push(b.blank ? 'b' : '');
  entry.push(hasText(b) ? 1 : 0);
  /* Position 10 is the verification flag the interface agent gates the listing
     on: 1 only when this record carries a rights verdict with its evidence.
     Absence is 0, and 0 means it does not show. */
  entry.push(b.rights && b.rights.status ? 1 : 0);
  return entry;
}

async function writeIndexes(items) {
  const qdir = await resetDir('q');
  const qadir = await resetDir('qa');
  const titleBuckets = new Map();
  const authorBuckets = new Map();
  const addTo = (map, key, val) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(val);
  };
  for (const b of items) {
    const e = entryFor(b);
    /* Filed under the letter after "ال", so "الروايات" and "روايات" land in the
       same file; the browser asks for both spellings of the query. */
    const bare = cat.stripAl(b.title) || cat.norm(b.title);
    const tb = cat.bucket(bare);
    if (tb !== '_') addTo(titleBuckets, tb, e);
    const an = cat.norm(b.author);
    if (an.length > 2) {
      const ab = cat.bucket(an);
      if (ab !== '_') {
        if (!authorBuckets.has(ab)) authorBuckets.set(ab, {});
        const bucket = authorBuckets.get(ab);
        const key = String(b.author || '').slice(0, 40);
        if (!bucket[key]) bucket[key] = [];
        bucket[key].push(b.id);
      }
    }
  }
  let biggest = { file: '', bytes: 0 };
  let total = 0;
  for (const [k, list] of titleBuckets) {
    const json = JSON.stringify(list);
    total += json.length;
    if (json.length > biggest.bytes) biggest = { file: 'q/' + k, bytes: json.length };
    await writeFile(path.join(qdir, k + '.json'), json);
  }
  let aTotal = 0;
  for (const [k, obj] of authorBuckets) {
    const json = JSON.stringify(obj);
    aTotal += json.length;
    await writeFile(path.join(qadir, k + '.json'), json);
  }
  /* The most-read items are always in the search pool, so a short query still
     finds something even when its letter file is a corner of the catalogue. */
  const top = [...items].sort((a, b) => (b.downloads || 0) - (a.downloads || 0)).slice(0, 6000).map(entryFor);
  const topJson = JSON.stringify(top);
  await writeFile(path.join(qdir, 'top.json'), topJson);
  log('search index', (total / 1048576).toFixed(1) + 'MB title,', (aTotal / 1048576).toFixed(1) + 'MB author, biggest', biggest.file, (biggest.bytes / 1024).toFixed(0) + 'KB');
  return { title: total, author: aTotal, top: topJson.length, biggest };
}

async function writeIdIndex(items) {
  const dir = await resetDir('idx');
  const buckets = Array.from({ length: cat.IDX_BUCKETS }, () => ({}));
  items.forEach((b, i) => { buckets[cat.hashId(b.id)][b.id] = i; });
  let total = 0;
  for (let i = 0; i < buckets.length; i++) {
    const json = JSON.stringify(buckets[i]);
    total += json.length;
    await writeFile(path.join(dir, pad(i, 2) + '.json'), json);
  }
  log('id index', (total / 1048576).toFixed(1) + 'MB in', cat.IDX_BUCKETS, 'files');
}

async function writeManifest(items, shelfNames, shards, extra) {
  const ranges = rangesFor(shelfNames);
  const byShelf = {};
  /* Samples lead a shelf card on the homepage, so a blank cover is skipped
     while there are non-blank items to take its place. */
  for (const pass of [false, true]) {
    items.forEach((b, i) => {
      const shelf = shelfNames[i];
      if (!byShelf[shelf]) byShelf[shelf] = [];
      if (byShelf[shelf].length >= 6) return;
      if (!pass && b.blank) return;
      if (byShelf[shelf].includes(b)) return;
      byShelf[shelf].push(b);
    });
  }
  const shelves = SHELF_META.map(([id, ar, en]) => {
    const list = ranges[id] || [];
    const count = list.reduce((n, r) => n + r[2], 0);
    const sample = (byShelf[id] || []).map((b) => [String(b.title || '').slice(0, 60), b.author || '', b.id]);
    return { id, ar, en, count, ranges: list, sample };
  }).filter((s) => s.count > 0);

  const newest = [...items]
    .filter((b) => (b.downloads || 0) >= 15 && !b.blank)
    .sort((a, b) => String(b.added || '').localeCompare(String(a.added || '')))
    .slice(0, 60)
    .map((b) => [String(b.title || '').slice(0, 70), b.author || '', b.id]);
  const popular = [...items]
    .filter((b) => !b.blank)
    .sort((a, b) => (b.downloads || 0) - (a.downloads || 0))
    .slice(0, 80)
    .map((b) => [String(b.title || '').slice(0, 70), b.author || '', b.id]);
  const feat = items.find((b) => b.ar && !b.comic && b.title && b.author && !b.blank) || items[0];

  const manifest = {
    v: 3,
    generatedAt: new Date().toISOString(),
    total: items.length,
    shardSize: cat.SHARD_SIZE,
    shards: shards.map((s) => ({ f: s.f, n: s.n })),
    shelves,
    newest,
    popular,
    featured: feat ? { t: String(feat.title || '').slice(0, 90), a: feat.author || '', id: feat.id, y: feat.year || null } : null,
    stats: extra,
  };
  await writeFile(path.join(DATA, 'manifest.json'), JSON.stringify(manifest));
  await writeHomeRows(items, shelfNames);
  return manifest;
}

/* The homepage carousels: 18 hand-ordered picks per shelf, small enough that
   the homepage renders without fetching a single 587KB shard. */
const HOME_ROWS = ['religion', 'medicine', 'morocco-law', 'novels', 'stories', 'kids',
  'history', 'comics', 'science', 'poetry', 'literature', 'philosophy', 'language', 'en-all'];
async function writeHomeRows(items, shelfNames) {
  /* Two passes, so a row fills with covers a visitor can actually see: the
     items whose cover was measured as blank only get a slot when the shelf has
     nothing else to offer. */
  const per = {};
  const taken = new Set();
  for (const pass of [false, true]) {
    for (let i = 0; i < items.length; i++) {
      const shelf = shelfNames[i];
      const b = items[i];
      if (!b.title || taken.has(b.id)) continue;
      if (!pass && b.blank) continue;
      if (!per[shelf]) per[shelf] = [];
      if (per[shelf].length >= 18) continue;
      per[shelf].push([String(b.title).slice(0, 70), b.author || '', b.id]);
      taken.add(b.id);
    }
  }
  const rows = HOME_ROWS.filter((id) => per[id] && per[id].length).map((id) => {
    const meta = SHELF_META.find((m) => m[0] === id) || [id, id, id];
    return { id, ar: meta[1], en: meta[2], items: per[id] };
  });

  /* The curated rows (famous novels, Arabic classics, prize winners) come from
     scripts/curate.mjs: they lead the homepage, because the user asked for
     famous works first, and they are the same shape as a shelf row so the site
     renders them without knowing where they came from. */
  /* The curation layer runs here, after the shelves are settled, so the rows
     match what this build actually wrote. */
  try {
    const curated = buildRows(items);
    await writeFile(path.join(DATA, 'curated.json'), JSON.stringify(curated));
    log('curated', curated.matched, 'of', curated.canon, 'found,', curated.missing.length, 'missing');
  } catch (e) { log('curate failed', e.message); }

  const curatedPath = path.join(DATA, 'curated.json');
  if (existsSync(curatedPath)) {
    try {
      const curated = JSON.parse(await readFile(curatedPath, 'utf8'));
      for (const r of (curated.rows || []).slice().reverse()) {
        if (!r || !r.items || !r.items.length) continue;
        const at = rows.findIndex((x) => x.id === r.id);
        const row = { id: r.id, ar: r.ar, en: r.en, items: r.items, curated: true };
        if (at >= 0) rows[at] = row; else rows.unshift(row);
      }
      log('curated rows', (curated.rows || []).length, 'missing', (curated.missing || []).length);
    } catch (e) { log('curated rows unreadable', e.message); }
  }
  /* The six novel rows, tagged from Library of Congress subject headings in
     Gutenberg's own RDF catalogue, never from a title. Only records that pass
     both rights conditions are considered, and a row is left out entirely when
     it cannot reach five titles, rather than padded with generic fiction. */
  try {
    const rcPath = path.join(DATA, 'rdf-credits.json');
    if (existsSync(rcPath)) {
      const rdf = JSON.parse(require('node:fs').readFileSync(rcPath, 'utf8'));
      const GENRES = [
        ['novel-action', 'أكشن', 'Action', ['war stories', 'action and adventure']],
        ['novel-mystery', 'غموض', 'Mystery', ['detective and mystery', 'mystery']],
        ['novel-thriller', 'إثارة', 'Thriller', ['suspense', 'thriller', 'spy stories']],
        ['novel-fantasy', 'فانتازيا', 'Fantasy', ['fantasy']],
        ['novel-adventure', 'مغامرات', 'Adventure', ['adventure', 'sea stories']],
        ['novel-scifi', 'خيال علمي', 'Sci-fi', ['science fiction']],
        ['novel-horror', 'رعب', 'Horror', ['horror tales', 'horror fiction', 'ghost stories', 'horror']],
        ['novel-romance', 'رومانسية', 'Romance', ['love stories', 'romance fiction', 'romance']],
      ];
      const picked = {};
      items.forEach((b) => {
        if (!b.rights || !b.rights.status) return;
        const m = String(b.ident || b.id || '').match(/(\d+)gut$/);
        if (!m) return;
        const rec = rdf[String(parseInt(m[1], 10))];
        if (!rec) return;
        const subj = (rec.subjects || []).join(' || ').toLowerCase();
        for (const [id, , , pats] of GENRES) {
          if (!pats.some((p) => subj.includes(p))) continue;
          (picked[id] = picked[id] || []).push(b);
          break;
        }
      });
      const genreRows = [];
      for (const [id, ar, en] of GENRES) {
        const list = (picked[id] || [])
          .sort((a, b) => (b.downloads || 0) - (a.downloads || 0))
          .slice(0, 24)
          .map((b) => [String(b.title || '').slice(0, 70), b.author || '', b.id]);
        if (list.length >= 5) genreRows.push({ id, ar, en, items: list, verified: true });
      }
      const at = rows.findIndex((r) => r.id === 'curated-legends');
      rows.splice(at >= 0 ? at + 1 : 0, 0, ...genreRows);
      log('novel rows', genreRows.map((r) => r.id + ':' + r.items.length).join(' ') || 'none');
    }
  } catch (e) { log('novel rows failed', e.message); }

  const json = JSON.stringify({ generatedAt: new Date().toISOString(), rows });
  await writeFile(path.join(DATA, 'home.json'), json);
  log('home rows', rows.length, 'shelves,', (json.length / 1024).toFixed(0) + 'KB');
}

/* ---------- main ---------- */
async function main() {
  const today = new Date().toISOString().slice(0, 10);
  await mkdir(DATA, { recursive: true });
  const haveManifest = existsSync(path.join(DATA, 'manifest.json'));
  const mode = MODE === 'auto' ? (haveManifest ? 'climb' : 'full') : MODE;
  log('mode', mode, 'target', TARGET);

  const existing = await loadExisting();
  const byId = new Map(existing.map((b) => [b.id, b]));
  log('existing records', existing.length);

  /* --- comics keep their stored rights verdict; the list is refreshed on a full build --- */
  let comicDocs = [];
  if (mode === 'full') {
    try {
      comicDocs = await advancedSearch(Q_COMICS, { rows: 200, page: 1 });
      log('comic docs', comicDocs.length);
    } catch (e) { log('comics failed', e.message); }
  }
  const comics = existing.filter((b) => b.comic);
  for (const doc of comicDocs) {
    if (!doc || !doc.identifier || !doc.title) continue;
    const b = bookFromDoc(doc, today, 'en');
    b.comic = true;
    if (byId.has(b.id)) Object.assign(byId.get(b.id), b);
    else { comics.push(b); byId.set(b.id, b); }
  }

  /* --- Arabic: the whole freely-readable set, best-loved first --- */
  let arabicNew = [];
  if (mode === 'full') {
    const acc = [];
    await scrape(Q_ARABIC, (rows) => {
      for (const doc of rows) {
        if (!doc || !doc.identifier || !doc.title) continue;
        const b = bookFromDoc(doc, today);
        if (b.ar) acc.push(b);
      }
    }, 'arabic');
    log('arabic candidates', acc.length);
    arabicNew = dedupe(acc).sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
    log('arabic after dedupe', arabicNew.length);
  } else if (mode === 'climb') {
    arabicNew = await climbArabic(today, byId, NEW_PER_RUN);
  } else {
    const fresh = [];
    for (let p = 1; p <= 3; p++) {
      try {
        fresh.push(...(await advancedSearch(Q_ARABIC, { rows: 1000, page: p, sort: 'publicdate desc' })));
      } catch (e) { log('fresh page', p, 'failed', e.message); }
    }
    const mapped = fresh.map((d) => bookFromDoc(d, today)).filter((b) => b.ar && usable(b) && !byId.has(b.id));
    arabicNew = dedupe(mapped).slice(0, NEW_PER_RUN);
    log('fresh arabic', fresh.length, 'new', arabicNew.length);
  }

  /* --- English: Project Gutenberg through the archive, freely readable --- */
  let englishNew = [];
  if (mode === 'full') {
    const acc = [];
    await scrape(Q_ENGLISH, (rows) => {
      for (const doc of rows) {
        if (!doc || !doc.identifier || !doc.title) continue;
        acc.push(bookFromDoc(doc, today, 'en'));
      }
    }, 'english');
    englishNew = dedupe(acc).sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
    log('english candidates', englishNew.length);
  }

  /* --- assemble --- */
  const kept = mode === 'full' ? [] : existing.filter((b) => !b.comic);
  const fresh = [...arabicNew, ...englishNew].filter((b) => mode === 'full' || !byId.has(b.id));
  const all = [...kept, ...fresh, ...comics];
  const unique = dedupe(all);
  log('assembled', unique.length, '(arabic new', arabicNew.length, 'english new', englishNew.length, 'comics', comics.length + ')');

  /* Budget: Arabic first, then English, then the comics shelf. */
  let arabic = unique.filter((b) => !b.comic && b.lang !== 'en').sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
  let english = unique.filter((b) => !b.comic && b.lang === 'en').sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
  const comicList = unique.filter((b) => b.comic);
  const budgetAr = Math.max(0, TARGET + (mode === 'full' ? 0 : 2000) - comicList.length - english.length);
  /* Over budget: keep the most-read and drop the tail. Deliberately no
     "keep the newest" rule, so a run at the target produces the same
     catalogue and the repository does not grow by a full rewrite every day. */
  if (arabic.length > budgetAr) arabic = arabic.slice(0, budgetAr);
  let items = [...arabic, ...english, ...comicList];
  if (items.length < TARGET) log('short of target by', TARGET - items.length, '(no more free items on the archive)');

  /* Re-check the comics every run: a stale verdict must not keep a reader. */
  log('re-checking comic rights', comicList.length);
  if (!SKIP_COMICS) await pool(comicList, async (b) => { await applyComicRights(b, today); }, 6);
  log('comics with a reader', comicList.filter((b) => b.readable === true).length);

  /* A sample of the rest, so a dead item is found and dropped. */
  /* Spot-check a sample against the item's own metadata on a full build only:
     the import query already guarantees page scans or a text layer, and a
     daily re-check of random items would rewrite every shard for nothing. */
  const sample = mode === 'full' ? items.filter((b) => !b.comic && !b.verified) : [];
  for (let i = sample.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [sample[i], sample[j]] = [sample[j], sample[i]]; }
  const toCheck = SKIP_VERIFY ? [] : sample.slice(0, 200);
  log('verifying sample', toCheck.length);
  const dead = new Set();
  await pool(toCheck, async (b) => {
    try {
      const m = await getJson(`${IA}/metadata/${b.ident}`);
      const meta = (m && m.metadata) || {};
      const coll = Array.isArray(meta.collection) ? meta.collection : [meta.collection].filter(Boolean);
      const restricted = String(meta['access-restricted-item'] || '').toLowerCase() === 'true' || coll.includes('inlibrary') || coll.includes('printdisabled');
      const hasPages = (parseInt(meta.imagecount, 10) || 0) >= 2;
      const hasText = (m.files || []).some((f) => /djvu\.txt$|_djvu\.xml$/i.test(f.name));
      if (restricted || (!hasPages && !hasText)) dead.add(b.id);
      b.verified = true;
    } catch (e) { /* network error is not evidence of anything */ }
  }, 8);
  if (dead.size) log('dropped unreadable', dead.size);
  items = items.filter((b) => !dead.has(b.id));

  /* --- Moroccan law: the curated shelf, added after the budget so a cap on
         the harvest can never squeeze it out --- */
  /* The Moroccan law shelf does not ship: that is his call on presentation. The
     loader and data/law-morocco.json stay in the tree so it can come back with
     one flag, but nothing from it reaches the catalogue while this is false. */
  const SHIP_LAW_SHELF = false;
  const lawItems = SHIP_LAW_SHELF ? await loadLawItems(today) : [];
  const curatedLawIds = new Set(lawItems.map((b) => b.id));
  const lawById = new Map(items.map((b) => [b.id, b]));
  for (const b of lawItems) {
    const cur = lawById.get(b.id);
    if (cur) {
      /* Already in the catalogue from an earlier harvest: keep its download
         count and cover, take the curated licence evidence and shelf. */
      cur.law = true;
      cur.licence = b.licence;
      cur.evidence = b.evidence;
      if (b.details) cur.details = b.details;
      if (!cur.sub && b.sub) cur.sub = b.sub;
      continue;
    }
    items.push(b);
    lawById.set(b.id, b);
  }
  lawItems.forEach((b, i) => { b.__order = i; });

  /* --- canonical works with no edition in the catalogue: pull in the
         public-domain original where one exists, with its licence evidence --- */
  /* Bounded: resolution is network work, and the cache means a run that stops
     early is picked up by the next one instead of being repeated. */
  const resolved = await resolveMissing(items, { root: ROOT, max: 8 }).catch((e) => { log('curate resolve failed', e.message); return []; });
  const haveIds = new Set(items.map((b) => b.id));
  for (const b of resolved) {
    if (haveIds.has(b.id)) continue;
    items.push(b);
    haveIds.add(b.id);
  }
  if (resolved.length) log('resolved public-domain editions', resolved.length);

  /* --- the Arabic legends: curated, readable, licence evidence per record --- */
  const legendItems = await loadArabicLegends(today);
  for (const b of legendItems) {
    const cur = items.find((x) => x.id === b.id);
    if (cur) {
      /* The curated list is the authority for these twelve: it carries the clean
         title, the author and the licence evidence. */
      cur.title = b.title;
      cur.author = b.author;
      cur.desc = b.desc || cur.desc;
      cur.descSrc = b.descSrc || cur.descSrc;
      cur.legend = true;
      cur.readable = true;
      /* The renderer flag has to survive the merge: a title whose only image is
         a scanned title page must not fall back to that page. */
      if (b.blank) cur.blank = true;
      if (b.coverRender) cur.coverRender = true;
      /* The licence evidence travels with the record: without it the rights
         pass below has nothing to stand on and the record fails closed. */
      if (b.licence) cur.licence = b.licence;
      if (!cur.cover) cur.cover = b.cover;
      continue;
    }
    items.push(b);
  }

  /* --- audiobooks: their own shelf, played from the archive's own nodes --- */
  const audioItems = await loadAudioItems(today);
  const audioIds = new Set(items.map((b) => b.id));
  for (const b of audioItems) {
    const cur = items.find((x) => x.id === b.id);
    if (cur) {
      /* The store keeps an older shape of this record; the fresh harvest is the
         truth, including the narrator and review fields. */
      cur.audio = b.audio;
      cur.cover = b.cover || cur.cover;
      cur.lang = b.lang;
      cur.ar = b.ar;
      continue;
    }
    items.push(b);
    audioIds.add(b.id);
  }

  /* --- Arabic Collections Online: page-on-demand scans, their own shelf --- */
  const acoItems = await loadAcoItems(today);
  if (acoItems.length) {
    const seen = new Set(items.map((b) => b.id));
    for (const b of acoItems) {
      if (seen.has(b.id)) continue;
      items.push(b);
      seen.add(b.id);
    }
  }

  /* --- Arabic Wikisource: classical narrative, GFDL with credit --- */
  const wsWorks = await loadWikisource(today);
  if (wsWorks.length) {
    const seenWs = new Set(items.map((b) => b.id));
    for (const b of wsWorks) {
      if (seenWs.has(b.id)) continue;
      items.push(b);
      seenWs.add(b.id);
    }
  }

  /* --- his own channel: the posts he published himself --- */
  const ownPosts = await loadOwnChannel(today);
  if (ownPosts.length) {
    const seenOwn = new Set(items.map((b) => b.id));
    for (const b of ownPosts) {
      if (seenOwn.has(b.id)) continue;
      items.push(b);
      seenOwn.add(b.id);
    }
  }

  /* --- archive.org fiction that cleared the verifier --- */
  const iaFiction = await loadArchiveFiction(today);
  if (iaFiction.length) {
    const seenIa = new Set(items.map((b) => b.id));
    for (const b of iaFiction) {
      if (seenIa.has(b.id)) continue;
      items.push(b);
      seenIa.add(b.id);
    }
  }

  /* --- the user's Telegram channel: books only, metadata-only, real covers --- */
  const tgItems = await loadTelegramItems(today);
  const tgIds = new Set(items.map((b) => b.id));
  for (const b of tgItems) {
    if (tgIds.has(b.id)) continue;
    items.push(b);
    tgIds.add(b.id);
  }

  /* Re-classify every record from its own title, author and subject text, so a
     rule fixed today applies to the 100,000 items already in the catalogue and
     not only to the ones imported today. A legacy record with no subject text
     keeps the genres it was given: there is no evidence on it to overturn. */
  for (const b of items) {
    const c = classify(b);
    b.__scores = c.scores;
    /* The Moroccan-law shelf is exactly the curated list: a record that was
       filed there by an earlier run and is not in the list loses the flag. */
    if (!curatedLawIds.has(b.id)) b.law = false;
    if (c.genres.length || c.kids) { b.genres = c.genres; b.kids = c.kids; }
    else if (b.sub) { b.genres = []; b.kids = false; }
  }

  /* Cover gate: mark the records whose cover is a blank or flat rectangle. */
  const coverFlags = loadCoverFlags();
  let blankCount = 0;
  for (const b of items) {
    const v = coverFlags[b.ident || b.id];
    if (v && v.s === 'blank') { b.blank = true; blankCount++; }
    else if (b.blank && !b.coverRender) delete b.blank;
  }
  if (blankCount) log('cover gate: marked', blankCount, 'records with a blank cover');

  /* Real cover art for the curated rows, fetched once by scripts/olcovers.py and
     hosted here like any other cover. It replaces the archive's plain text card
     and clears the blank flag, so the card is drawn as an image again. */
  const olPath = path.join(DATA, 'ol-covers.json');
  if (existsSync(olPath)) {
    let ol = {};
    try { ol = JSON.parse(require('node:fs').readFileSync(olPath, 'utf8')); } catch (e) { ol = {}; }
    let replaced = 0;
    for (const b of items) {
      const v = ol[b.id];
      if (v && v.s === 'ok' && v.cover) {
        b.cover = v.cover;
        if (!b.coverRender) delete b.blank;
        replaced++;
      }
    }
    if (replaced) log('open library covers applied to', replaced, 'records');
  }

  /* Descriptions from scripts/descriptions.py: only text that came with a source
     URL is applied. A record with nothing found stays without a description. */
  const descPath = path.join(DATA, 'descriptions.json');
  if (existsSync(descPath)) {
    let desc = {};
    try { desc = JSON.parse(require('node:fs').readFileSync(descPath, 'utf8')); } catch (e) { desc = {}; }
    let filled = 0;
    for (const b of items) {
      const v = desc[b.id];
      if (v && v.d && v.src) { b.desc = String(v.d).slice(0, 600); b.descSrc = v.src; filled++; }
    }
    if (filled) log('descriptions applied to', filled, 'records');
  }

  /* --- rights purge, before anything else is decided about a record ---

     These are authors and titles whose works are in copyright: published within
     the last fifty years, or the author is alive. They were reachable from the
     site and that is not something a metadata note can fix, so the records are
     removed from the served catalogue entirely, not just marked unreadable.

     The rule behind the list, not just the list: Morocco protects a work for 50
     years after the author's death (law 2-00). Anyone who died in 1976 or later
     is still in copyright here, and so is anyone living. */
  const DENY_AUTHORS = [
    'نجيب محفوظ', 'توفيق الحكيم', 'يحيى حقي', 'إحسان عبد القدوس', 'يوسف السباعي',
    'أحمد مراد', 'عمرو عبد الحميد', 'محمد صادق', 'أحلام مستغانمي', 'علاء الأسواني',
    'محمد شكري', 'عبد الرحمن منيف', 'أحمد خالد توفيق', 'منى المرشود',
  ];
  const DENY_TITLES = ['أرض زيكولا', 'هيبتا', 'الفيل الأزرق', 'تراب الماس', 'أنت لي'];
  const DENY_IDS = new Set(['aliadnanzoom_2345555432']);
  const before = items.length;
  const purged = [];
  items = items.filter((b) => {
    const a = String(b.author || '');
    const t = String(b.title || '');
    const hit = DENY_IDS.has(b.id)
      || DENY_AUTHORS.some((x) => a.includes(x) || t.includes(x))
      || DENY_TITLES.some((x) => t.includes(x));
    if (hit) purged.push({ id: b.id, title: t.slice(0, 60), author: a.slice(0, 40), src: b.src });
    return !hit;
  });
  if (purged.length) log('rights purge: removed', purged.length, 'records known to be in copyright');

  /* Telegram imports: books scraped from sharing channels. A channel being
     public proves nothing about the right to serve the book, and there is no
     licence evidence for any of them, so they leave the served catalogue until
     a real basis exists for a specific record. */
  const tgBefore = items.length;
  items = items.filter((b) => b.src !== 'tg');
  const tgDropped = tgBefore - items.length;
  if (tgDropped) log('rights purge: removed', tgDropped, 'Telegram imports with no licence basis');

  /* Every remaining record gets a verdict or nothing. The shape the reader gate
     reads: rights { status: 'pd' | 'cc' | 'licensed', evidence: the specific
     basis that was checked }. A record without it is not readable, and readable
     is only ever set here, next to the evidence. */
  /* Author-death verdicts, written by scripts/author-death.py: one verdict per
     author, applied to all of that author's records. Only an author whose death
     year two sources agree on earns anything here. */
  /* The edition's own credits, from Gutenberg's RDF catalogue dump: translators,
     editors and adapters, as named agents. A record is only readable when this
     has been checked for that edition and all three are empty, or a named one
     has its own term verified. Empty-after-checking is not the same as unchecked,
     so a record missing from this map stays closed. */
  let EDITION_CREDITS = {};
  try {
    const rcPath = path.join(DATA, 'rdf-credits.json');
    if (existsSync(rcPath)) EDITION_CREDITS = JSON.parse(require('node:fs').readFileSync(rcPath, 'utf8'));
  } catch (e) { log('edition credits unreadable', e.message); }

  function gutenbergNumberOf(b) {
    /* The identifier pads the number: 'lesmiserables00135gut' is eBook 135. */
    const m = String(b.ident || b.id || '').match(/(\d+)gut$/);
    return m ? String(parseInt(m[1], 10)) : null;
  }

  let AUTHOR_CONFIRMED = {};
  try {
    const acPath = path.join(DATA, 'author-confirmed.json');
    if (existsSync(acPath)) {
      const st = JSON.parse(require('node:fs').readFileSync(acPath, 'utf8'));
      AUTHOR_CONFIRMED = st.authors || {};
    }
  } catch (e) { log('confirmed authors unreadable', e.message); }

  /* Gutenberg writes the author as "Dickens, Charles, 1812-1870". The verifier
     keys on the bare name, so the same normalisation has to happen here. */
  function normAuthor(raw) {
    let a = String(raw || '').trim();
    const m = a.match(/(\d{4})\s*-\s*(\d{4})/);
    if (m) a = a.slice(0, m.index).trim().replace(/,$/, '').trim();
    if (a.indexOf(',') >= 0) {
      const parts = a.split(',');
      const last = parts[0].trim();
      const first = parts[1].trim();
      a = (first + ' ' + last).trim();
    }
    return a.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  }

  let AUTHOR_DEATH = {};
  try {
    const adPath = path.join(DATA, 'author-death.json');
    if (existsSync(adPath)) AUTHOR_DEATH = JSON.parse(require('node:fs').readFileSync(adPath, 'utf8'));
  } catch (e) { log('author verdicts unreadable', e.message); }

  /* Licence evidence from an earlier build is not evidence: the legends list is
     the only thing allowed to put a death-year basis on a record in this build,
     and law texts keep theirs. Anything else that still says "died" is stale and
     goes, or a purged title comes back on an old sentence. */
  const currentLegendIds = new Set(legendItems.map((b) => b.id));
  for (const b of items) {
    if (b.law) continue;
    if (b.licence && /died/i.test(String(b.licence)) && !currentLegendIds.has(b.id)) {
      delete b.licence;
      delete b.legend;
    }
  }

  function rightsVerdict(b) {
    /* One rule, applied the same way to every record: a work is out of term in
       Morocco when its author died at least 70 years ago, counted to the end of
       the calendar year (law 2-00, article 25 as amended by law 34-05, 2006).

       Nothing else is accepted. Not a Gutenberg prefix: that is a United States
       clearance and he is in Morocco. Not "the archive lets you read it". Not an
       assumed collection membership. A record with no verified death year stays
       unreadable, however obvious it looks. */
    if (/gut$/i.test(String(b.ident || b.id))) {
      /* Two conditions, both required: the author's term, confirmed by two
         agreeing sources, and the edition's credits checked with nobody named. */
      const c = AUTHOR_CONFIRMED[normAuthor(b.author)];
      if (!(c && c.verdict === 'pd' && c.evidence && c.death && c.death + 70 < TERM_NOW)) return null;
      const num = gutenbergNumberOf(b);
      const cred = num ? EDITION_CREDITS[num] : null;
      if (!cred) return null;
      const named = []
        .concat(cred.translators || [])
        .concat(cred.editors || [])
        .concat(cred.adapters || []);
      if (named.length) return null;
      return {
        status: 'pd',
        evidence: `${String(c.evidence).slice(0, 160)}; edition credits checked in Gutenberg's RDF catalogue: no translator, editor or adapter named`,
      };
    }
    if (b.src === 'wikisource') {
      /* GFDL: free to copy and redistribute, and the licence travels with every
         copy. That is not public domain and the evidence says so. */
      return {
        status: 'licensed',
        evidence: `${b.wsLicence || 'GFDL'}: the transcription is from Arabic Wikisource (${b.wsSource}) and is licensed under the GNU Free Documentation License, which requires this credit and the same licence on any copy; the underlying work is separately out of copyright, its author having died more than 70 years ago`,
      };
    }
    if (b.src === 'tg-own') {
      /* Published by the site's owner in his own channel, on his instruction. That
         is a publication decision, not a licence, and the evidence line says so
         rather than dressing it up as public domain. */
      const t = b.tgOwn || {};
      return {
        status: 'licensed',
        evidence: `Published by the site's owner in his own channel @EncyclopediaofSDB (post ${t.post_id || '?'}${t.url ? ', ' + t.url : ''}); the site publishes it on his instruction, not under a public-domain or open licence`,
      };
    }
    if (b.src === 'ia-fiction') {
      /* The item's own record gave the author's life span and a second source
         agreed on the death year; the same record named no translator, editor
         or adapter. scripts/archive-fiction.py only writes a cleared item. */
      const r = b.iaRights;
      if (r && r.status === 'pd' && r.evidence) return { status: 'pd', evidence: String(r.evidence).slice(0, 420) };
      return null;
    }
    if (b.src === 'aco') {
      /* The volume's own record gave the author's life span, and a second source
         agreed on the death year; the same record named no translator, editor or
         adapter. scripts/aco-confirm.py only writes a volume when both hold. */
      const r = b.acoRights;
      if (r && r.status === 'pd' && r.evidence) return { status: 'pd', evidence: String(r.evidence).slice(0, 420) };
      return null;
    }
    const ad = AUTHOR_DEATH[String(b.author || '').trim()];
    if (ad && ad.verdict === 'pd' && ad.evidence && ad.death && ad.death + 70 < TERM_NOW) {
      return { status: 'pd', evidence: String(ad.evidence).slice(0, 240) };
    }
    if ((b.legend || b.law) && b.licence && /died \d{4}/.test(String(b.licence))) {
      return { status: 'pd', evidence: String(b.licence).slice(0, 240) };
    }
    if (b.law && b.licence && /official text/i.test(String(b.licence))) {
      /* An official text of a Moroccan law is not a protected work: law 2-00
         excludes official texts from copyright. Recorded with the statute named
         rather than an article number I have not read myself. */
      return { status: 'pd', evidence: String(b.licence).slice(0, 240) };
    }
    return null;
  }
  let verified = 0;
  for (const b of items) {
    const v = rightsVerdict(b);
    if (v) {
      b.rights = v;
      b.readable = true;
      verified++;
      if (b.legend) b.rightsReviewed = true;
    } else {
      /* A stale verdict from an earlier build must not survive: the store keeps
         whatever the last run wrote, and a rights claim no longer backed by
         evidence has to disappear with the evidence. */
      delete b.rights;
      delete b.rightsReviewed;
      b.readable = false;
    }
  }
  log('rights: ', verified, 'records with a verified basis,', items.length - verified, 'without');

  /* Narration grants, written by scripts/narration.py: the exact text file and
     the verified rights evidence, per record. A record without a grant simply
     carries none, so the site never offers a narration it cannot honour. */
  const narrPath = path.join(DATA, 'narration.json');
  if (existsSync(narrPath)) {
    try {
      const narr = JSON.parse(await readFile(narrPath, 'utf8'));
      let granted = 0;
      for (const b of items) {
        const g = narr[b.ident || b.id];
        if (g && g.text && g.rights) { b.narration = g; granted++; }
      }
      if (granted) log('narration grants applied to', granted, 'records');
    } catch (e) { log('narration grants unreadable', e.message); }
  }

  /* Formats: the archive's own file inventory, written by scripts/formats.py.
     This is what lets the index say whether a record really has a text layer,
     so the site offers a listen button only where a machine can read it. */
  const fmtPath = path.join(DATA, 'formats.json');
  if (existsSync(fmtPath)) {
    try {
      const fmts = JSON.parse(await readFile(fmtPath, 'utf8'));
      let stamped = 0;
      for (const b of items) {
        const f = fmts[b.ident || b.id];
        if (f) { b.fmt = f; stamped++; }
      }
      if (stamped) log('formats applied to', stamped, 'records');
    } catch (e) { log('formats unreadable', e.message); }
  }

  /* Shelf assignment and order: shelves are contiguous, best-loved first. */
  items.forEach((b) => { b.__shelf = shelfOf(b); });
  items.sort((a, b) => {
    const sa = SHELF_IDS.indexOf(a.__shelf), sb = SHELF_IDS.indexOf(b.__shelf);
    if (sa !== sb) return sa - sb;
    /* The curated law shelf keeps the order the list gives it, so the
       constitution is not sorted under whatever has the most downloads. */
    if (a.law && b.law) return (a.__order || 0) - (b.__order || 0);
    return (b.downloads || 0) - (a.downloads || 0);
  });
  const shelfNames = items.map((b) => b.__shelf);
  for (const b of items) { delete b.__shelf; delete b.__scores; delete b.__order; }

  const counts = {};
  for (const name of shelfNames) counts[name] = (counts[name] || 0) + 1;

  const shards = await writeShards(items, shelfNames);
  const indexes = await writeIndexes(items);
  await writeIdIndex(items);

  const videoCount = SKIP_VIDEOS ? 0 : await buildVideos(today).catch((e) => { log('videos failed', e.message); return 0; });

  /* The hero on the audio shelf needs about two dozen cards to paint, not a
     whole shard: a small front file with the fields a card shows and no track
     URLs, so the first screen stays light while the library grows. Arabic
     first, because that is the side he asked about, then the rest. */
  const audioAll = items.filter((b) => b.audio);
  const front = audioAll
    .slice()
    .sort((a, b) => (b.ar ? 1 : 0) - (a.ar ? 1 : 0) || (b.downloads || 0) - (a.downloads || 0))
    .slice(0, 24)
    .map((b) => ({
      id: b.id,
      title: String(b.title || '').slice(0, 90),
      author: String(b.author || '').slice(0, 60),
      cover: b.cover || '',
      lang: b.lang || 'other',
      duration: b.audio.d,
      trackCount: b.audio.tc,
      arHumanNarration: !!(b.ar && b.audio.narrator === 'human'),
      qualityReview: b.audio.qualityReview,
    }));
  await writeFile(path.join(DATA, 'audio-front.json'), JSON.stringify({
    generatedAt: new Date().toISOString(),
    total: audioAll.length,
    arabic: audioAll.filter((b) => b.ar).length,
    items: front,
  }));
  log('audio front', front.length, 'cards of', audioAll.length);

  /* Counts per shelf of the records that actually carry a rights verdict, so the
     app can tell an empty shelf from a full one without pulling a shard. */
  const verifiedShelves = {};
  let verifiedTotal = 0;
  for (let i = 0; i < items.length; i++) {
    if (items[i].rights && items[i].rights.status) {
      verifiedTotal++;
      const sh = shelfNames[i];
      verifiedShelves[sh] = (verifiedShelves[sh] || 0) + 1;
    }
  }

  try {
    const picks = {};
    for (let i = 0; i < items.length; i++) {
      const b = items[i];
      if (!b || !b.rights || !b.rights.status) continue;
      const sh = shelfNames[i];
      const arr = (picks[sh] = picks[sh] || []);
      if (arr.length >= 60) continue;
      arr.push({ id: b.id, title: b.title || '', author: b.author || '', cover: b.cover || '', src: b.src || '', pages: b.pages || 0, iiif: b.iiif || null, ar: !!b.ar });
    }
    await writeFile(path.join(DATA, 'shelf-picks.json'), JSON.stringify({ generatedAt: new Date().toISOString(), shelves: picks }));
    log('shelf picks', Object.keys(picks).length, 'shelves');
  } catch (e) { log('shelf picks failed', e.message); }

  const manifest = await writeManifest(items, shelfNames, shards, {
    verifiedShelves,
    verifiedTotal,
    arabic: arabic.length,
    english: english.length,
    comics: comicList.length,
    shelves: Object.keys(counts).length,
  });
  await writeFile(META_PATH, JSON.stringify({
    lastRun: manifest.generatedAt,
    mode,
    books: items.length,
    shelves: manifest.shelves.length,
    shards: shards.length,
    counts,
    searchIndexBytes: indexes.title,
    videos: videoCount,
    audiobooks: items.filter((b) => b.audio).length,
    narrationGrants: items.filter((b) => b.narration).length,
    sources: [
      'Internet Archive — Arabic texts (free to read, no lending)',
      'Project Gutenberg on the Internet Archive',
      'Official Moroccan legal texts, curated in data/law-morocco.json',
    ],
  }, null, 1));
  log('done:', items.length, 'books in', shards.length, 'shards,', manifest.shelves.length, 'shelves');
}

main().catch((e) => { console.error(e); process.exit(1); });
