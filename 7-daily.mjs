#!/usr/bin/env node
/* RSM4U catalogue builder — Arabic library.
   Source: Internet Archive, Arabic texts (language:ara), public items only
   (lending/print-disabled collections excluded). Each item has scanned page
   images the site can show in the reader, page by page.
   No API key. No per-item metadata call: the reader asks for the page count.

   Usage: node daily.mjs [--root .] [--target 2000] [--new 60]
*/
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

/* The site and this importer share one rights gate: a comic keeps a full reader
   only with public-domain or Creative Commons evidence in its own archive
   metadata, and never for the publishers and series rights.js blocks. */
const require = createRequire(import.meta.url);
const rights = require('./rights.js');

const args = process.argv.slice(2);
const argOf = (name, dflt) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const ROOT = path.resolve(argOf('root', '.'));
const TARGET = Number(argOf('target', '2000'));
const NEW_PER_RUN = Number(argOf('new', '60'));
const BOOKS_PATH = path.join(ROOT, 'books.json');
const VIDEOS_PATH = path.join(ROOT, 'videos.json');
const META_PATH = path.join(ROOT, 'meta.json');

const UA = 'RSM4U-catalogue-builder/1.0 (+https://darkcp0.github.io/rsm4u/)';
const IA = 'https://archive.org';
const log = (...a) => console.log('[rsm4u]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow' });
      if (res.status === 429 || res.status >= 500) throw new Error('HTTP ' + res.status);
      if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
      return await res.json();
    } catch (e) {
      if (i === tries - 1) throw e;
      await sleep(500 * (i + 1));
    }
  }
}

async function pool(items, worker, size = 20) {
  const queue = items.slice();
  const runners = Array.from({ length: Math.min(size, queue.length || 1) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      await worker(item);
    }
  });
  await Promise.all(runners);
}

const clean = (s, n = 220) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const arabic = /[\u0600-\u06FF]/;

/* ---------- categories ---------- */
const CATS = [
  ['kids', /(طفل|أطفال|اطفال|حكايات|حكاية|ناشئة|ناشئ|مدرسة|مدرسي|قصص مصورة|تلوين|children|juvenile)/i],
  ['novels', /(رواية|روايات|novel)/i],
  ['stories', /(قصة|قصص|حكايات|مقامات|story|stories)/i],
  ['religion', /(إسلام|اسلام|قرآن|قران|تفسير|حديث|فقه|سيرة|دين|ديني|صلاة|توحيد|فتوى|عقيدة|أذكار|islam|quran|religion)/i],
  ['history', /(تاريخ|حضارة|دولة|خلافة|مماليك|عثماني|history)/i],
  ['poetry', /(شعر|ديوان|قصيدة|قصائد|poetry|poems)/i],
  ['literature', /(أدب|ادب|أدبية|نثر|بلاغة|نقد|literature)/i],
  ['philosophy', /(فلسفة|فلسفي|فكر|منطق|تصوف|philosophy)/i],
  ['selfdev', /(تنمية|تطوير الذات|النجاح|السعادة|عادة|عادات|تحفيز|self.?help)/i],
  ['medicine', /(طب|طبي|صحة|مرض|أمراض|دواء|تشريح|medicine|health|medical)/i],
  ['science', /(علوم|علمي|فيزياء|كيمياء|رياضيات|فلك|أحياء|science|physics|math)/i],
  ['language', /(لغة|نحو|صرف|معجم|قاموس|إملاء|بلاغة|dictionary|grammar)/i],
  ['economy', /(اقتصاد|مالية|تجارة|أعمال|business|economy)/i],
  ['politics', /(سياسة|سياسي|حكم|دستور|politics)/i],
  ['cooking', /(طبخ|طعام|مطبخ|حلويات|cooking)/i],
  ['travel', /(رحلات|سفر|جغرافيا|travel)/i],
];
function catsFor(hay) {
  const out = [];
  for (const [id, re] of CATS) if (re.test(hay) && !out.includes(id)) out.push(id);
  return out;
}

/* ---------- Internet Archive search ---------- */
const BASE_Q = 'language:ara AND mediatype:texts AND -collection:inlibrary AND -collection:printdisabled';
async function iaSearch({ sort = 'downloads desc', rows = 500, page = 1, extra = '' }) {
  const params = new URLSearchParams();
  params.set('q', extra ? `${BASE_Q} AND (${extra})` : BASE_Q);
  params.set('rows', String(rows));
  params.set('page', String(page));
  params.set('output', 'json');
  params.set('sort[]', sort);
  ['identifier', 'title', 'creator', 'year', 'subject', 'downloads', 'publicdate', 'collection'].forEach((f) => params.append('fl[]', f));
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

function bookFromDoc(doc, today) {
  const subjectText = Array.isArray(doc.subject) ? doc.subject.join(' ') : String(doc.subject || '');
  const title = cleanTitle(clean(doc.title, 200));
  const creator = Array.isArray(doc.creator) ? doc.creator[0] : (doc.creator || '');
  const cats = catsFor(`${title} ${subjectText}`);
  const added = /^\d{4}-\d{2}-\d{2}/.test(String(doc.publicdate || '')) ? String(doc.publicdate).slice(0, 10) : today;
  return {
    id: doc.identifier,
    src: 'ia',
    ident: doc.identifier,
    title,
    author: clean(creator, 120),
    year: doc.year || null,
    ar: arabic.test(title),
    genres: cats.filter((c) => c !== 'kids'),
    kids: cats.includes('kids'),

    downloads: doc.downloads || 0,
    added,
  };
}

/* Comics are metadata-only unless the item itself carries public-domain or
   Creative Commons licence evidence, and never for a blocked publisher, series
   or item. The verdict is stored on the entry so the site can gate the reader
   without another request, and so rights-check.mjs can audit it.
   A failed metadata call counts as no evidence: the comic stays metadata-only. */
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

/* A book only enters the catalogue if it can really be read in the browser:
   no lending restriction, and real page images. */
async function verifyReadable(b) {
  let m;
  try {
    m = await getJson(`${IA}/metadata/${b.ident}`);
  } catch (e) {
    /* A network or rate-limit error is not evidence that the book is unreadable:
       keep it and try again next run. */
    return 'unknown';
  }
  const meta = (m && m.metadata) || {};
  const n = parseInt(meta.imagecount, 10) || 0;
  const coll = Array.isArray(meta.collection) ? meta.collection : [meta.collection].filter(Boolean);
  const restricted = String(meta['access-restricted-item'] || '').toLowerCase() === 'true' || coll.includes('inlibrary') || coll.includes('printdisabled');
  if (restricted) return false;
  if (n >= 2) { b.pages = n; b.verified = true; return true; }
  /* No page count in metadata: the reader can still find the pages through the
     IIIF manifest, so keep the book unless it is explicitly restricted. */
  b.verified = true;
  return true;
}

/* ---------- animation (openly licensed only) ---------- */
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

  /* keep the 500 most-watched */
  const list = Object.values(store.videos).sort((a, b) => (b.downloads || 0) - (a.downloads || 0)).slice(0, 500);
  store.videos = Object.fromEntries(list.map((v) => [v.id, v]));
  store.version = 1;
  store.generatedAt = new Date().toISOString();
  store.counts = { videos: list.length };
  await writeFile(VIDEOS_PATH, JSON.stringify(store));
  log('videos', list.length, 'added', added);
  return list.length;
}

async function main() {
  let store = { version: 2, generatedAt: '', books: {}, shelves: [] };
  if (existsSync(BOOKS_PATH)) {
    try {
      const prev = JSON.parse(await readFile(BOOKS_PATH, 'utf8'));
      if (prev && prev.books && prev.version === 2) store = prev;
    } catch (e) { log('existing books.json unreadable, starting fresh'); }
  }
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);

  const have = new Set(Object.keys(store.books));
  const docs = [];
  const pages = Math.max(6, Math.ceil(TARGET / 500) * 2);
  for (let p = 1; p <= pages; p++) {
    try {
      const got = await iaSearch({ sort: 'downloads desc', rows: 500, page: p });
      docs.push(...got);
      log('popular page', p, got.length);
      if (got.length < 500) break;
      await sleep(400);
    } catch (e) { log('search failed page', p, e.message); }
  }
  /* targeted pulls so the fiction and children shelves are real, not leftovers */
  const FOCUS = [
    'title:رواية OR title:روايات OR subject:روايات',
    'subject:"قصص أطفال" OR subject:"أدب الأطفال" OR title:حكايات OR title:"قصص للأطفال"',
    'title:قصص OR subject:"قصص قصيرة"',
    'subject:"أدب عربي" OR subject:"الأدب العربي"',
  ];
  for (const extra of FOCUS) {
    try {
      const got = await iaSearch({ sort: 'downloads desc', rows: 200, page: 1, extra });
      docs.push(...got);
      log('focus', extra.slice(0, 30), got.length);
    } catch (e) { log('focus failed', e.message); }
  }

  /* English section: same rules, its own shelves */
  let enDocs = [];
  try {
    const params = new URLSearchParams();
    params.set('q', 'language:eng AND mediatype:texts AND collection:gutenberg');
    params.set('rows', '1500'); params.set('page', '1'); params.set('output', 'json');
    params.set('sort[]', 'downloads desc');
    ['identifier', 'title', 'creator', 'year', 'subject', 'downloads', 'publicdate'].forEach((f) => params.append('fl[]', f));
    const d = await getJson(`${IA}/advancedsearch.php?${params.toString()}`);
    enDocs = (d && d.response && d.response.docs) || [];
    log('english', enDocs.length);
  } catch (e) { log('english failed', e.message); }

  /* Comics & illustrated stories */
  let comicDocs = [];
  try {
    const params = new URLSearchParams();
    params.set('q', 'mediatype:texts AND collection:(comics OR comics_in_manga) AND -collection:inlibrary');
    params.set('rows', '200'); params.set('page', '1'); params.set('output', 'json');
    params.set('sort[]', 'downloads desc');
    ['identifier', 'title', 'creator', 'year', 'subject', 'downloads', 'publicdate'].forEach((f) => params.append('fl[]', f));
    const d = await getJson(`${IA}/advancedsearch.php?${params.toString()}`);
    comicDocs = (d && d.response && d.response.docs) || [];
    log('comics', comicDocs.length);
  } catch (e) { log('comics failed', e.message); }

  /* fresh Arabic items, for the daily additions */
  let fresh = [];
  try {
    fresh = await iaSearch({ sort: 'publicdate desc', rows: 200, page: 1 });
    log('fresh', fresh.length);
  } catch (e) { log('fresh failed', e.message); }

  let added = 0;
  const addDoc = (doc) => {
    if (!doc || !doc.identifier || !doc.title) return;
    if (store.books[doc.identifier]) return;
    if (added >= TARGET && !have.size) return;
    const b = bookFromDoc(doc, today);
    if (!b.ar) return; /* Arabic titles only */
    store.books[b.id] = b;
    added++;
  };
  docs.forEach(addDoc);
  fresh.forEach((d) => {
    if (!store.books[d.identifier] && added < TARGET + NEW_PER_RUN) addDoc(d);
  });
  let addedEn = 0;
  enDocs.forEach((doc) => {
    if (!doc || !doc.identifier || !doc.title || store.books[doc.identifier]) return;
    const b = bookFromDoc(doc, today);
    b.lang = 'en'; b.ar = false;
    b.kids = /child|juvenile|fairy|nursery/i.test(`${doc.title} ${Array.isArray(doc.subject) ? doc.subject.join(' ') : doc.subject || ''}`);
    store.books[b.id] = b;
    addedEn++;
  });
  let addedComics = 0;
  await pool(comicDocs, async (doc) => {
    if (!doc || !doc.identifier || !doc.title || store.books[doc.identifier]) return;
    const b = bookFromDoc(doc, today);
    b.lang = 'en'; b.ar = false; b.comic = true;
    await applyComicRights(b, today);
    store.books[b.id] = b;
    addedComics++;
  }, 6);
  log('books in catalogue', Object.keys(store.books).length, 'added this run', added, 'en', addedEn, 'comics', addedComics);

  /* Re-check every comic already in the catalogue, so a stale entry, a hand
     edit or a changed item cannot keep a reader it no longer earns. */
  const comicsInStore = Object.values(store.books).filter((b) => b.comic);
  log('re-checking comic rights', comicsInStore.length);
  await pool(comicsInStore, async (b) => { await applyComicRights(b, today); }, 6);
  log('comics with a reader', comicsInStore.filter((b) => b.readable === true).length);

  /* Verify readability, so nothing in the catalogue can dead-end. */
  /* Verify in batches: the archive rate-limits bulk metadata calls, so each run
     checks a slice and the rest are checked on following runs. */
  const unverified = Object.values(store.books).filter((b) => !b.verified).slice(0, 2500);
  log('verifying', unverified.length);
  await pool(unverified, async (b) => {
    const ok = await verifyReadable(b);
    if (ok === false) delete store.books[b.id];
  }, 12);
  log('after verification', Object.keys(store.books).length);
  try { await writeFile(BOOKS_PATH, JSON.stringify({ ...store, shelves: [] })); } catch (e) {}

  /* shelves */
  const all = Object.values(store.books);
  const ids = (list) => list.map((b) => b.id);
  const arBooks = all.filter((b) => b.lang !== 'en');
  const enBooks = all.filter((b) => b.lang === 'en');
  const byCat = (c) => ids(arBooks.filter((b) => (b.genres || []).includes(c)));
  const byDownloads = [...all].sort((a, b) => (b.downloads || 0) - (a.downloads || 0));

  const shelves = [];
  const push = (id, ar, en, list) => {
    const uniq = [...new Set(list)].filter((x) => store.books[x]);
    if (uniq.length >= 4) shelves.push({ id, ar, en, ids: uniq });
  };
  let newIds = ids(all.filter((b) => b.added >= weekAgo)).sort((a, b) => (store.books[a].added < store.books[b].added ? 1 : -1));
  if (newIds.length < 20) newIds = ids([...all].sort((a, b) => (a.added < b.added ? 1 : -1)).slice(0, 60));

  push('new', 'أحدث الإضافات', 'New this week', newIds.slice(0, 60));
  push('novels', 'روايات', 'Novels', byCat('novels'));
  push('kids', 'كتب وقصص الأطفال', 'Children', ids(all.filter((b) => b.kids)));
  push('stories', 'قصص', 'Stories', byCat('stories'));
  push('religion', 'كتب دينية', 'Religion', byCat('religion'));
  push('history', 'تاريخ وحضارة', 'History', byCat('history'));
  push('literature', 'أدب', 'Literature', byCat('literature'));
  push('poetry', 'شعر ودواوين', 'Poetry', byCat('poetry'));
  push('philosophy', 'فلسفة وفكر', 'Philosophy', byCat('philosophy'));
  push('selfdev', 'تنمية ذاتية', 'Self-development', byCat('selfdev'));
  push('medicine', 'طب وصحة', 'Medicine & health', byCat('medicine'));
  push('science', 'علوم', 'Science', byCat('science'));
  push('language', 'لغة ومعاجم', 'Language', byCat('language'));
  push('economy', 'اقتصاد وأعمال', 'Economy & business', byCat('economy'));
  push('politics', 'سياسة', 'Politics', byCat('politics'));
  push('cooking', 'طبخ', 'Cooking', byCat('cooking'));
  push('travel', 'رحلات وجغرافيا', 'Travel', byCat('travel'));
  push('popular', 'الأكثر قراءة', 'Most read', ids(byDownloads.slice(0, 80)));
  push('adults', 'للناشئة والكبار', 'For teens & adults', ids(arBooks.filter((b) => !b.kids)));
  push('comics', 'قصص مصورة وكوميكس', 'Comics & manga', ids(all.filter((b) => b.comic)));
  push('en-all', 'English books', 'English books', ids(enBooks));
  push('en-novels', 'English novels', 'English novels', ids(enBooks.filter((b) => (b.genres || []).includes('novels') || (b.genres || []).includes('stories'))));
  push('en-kids', 'English for children', 'English for children', ids(enBooks.filter((b) => b.kids)));

  /* prune anything no shelf shows, keep the file lean */
  const used = new Set(shelves.flatMap((s) => s.ids));
  for (const id of Object.keys(store.books)) if (!used.has(id)) delete store.books[id];

  store.version = 2;
  store.generatedAt = new Date().toISOString();
  store.shelves = shelves;
  store.counts = {
    books: Object.keys(store.books).length,
    kids: all.filter((b) => b.kids).length,
    english: enBooks.length,
    shelves: shelves.length,
  };

  const videoCount = await buildVideos(today).catch((e) => { log('videos failed', e.message); return 0; });

  const json = JSON.stringify(store);
  await writeFile(BOOKS_PATH, json);
  await writeFile(META_PATH, JSON.stringify({
    lastRun: store.generatedAt,
    books: store.counts.books,
    kids: store.counts.kids,
    shelves: shelves.length,
    addedThisRun: added,
    videos: videoCount,
    sources: ['Internet Archive — Arabic texts'],
  }, null, 1));
  log('wrote', BOOKS_PATH, 'books', store.counts.books, 'bytes', json.length);
}

main().catch((e) => { console.error(e); process.exit(1); });
