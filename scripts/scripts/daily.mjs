#!/usr/bin/env node
/* RSM4U catalogue builder.
   Readable books:  Internet Archive — collection "gutenberg" (public domain,
                    ~56,000 items), each with a cover image and a plain-text
                    file the site can read in the browser (CORS enabled).
   Wider catalogue: Open Library (trending + subjects), metadata and cover only.
   No API key is used anywhere.

   Usage: node scripts/daily.mjs [--root .] [--target 2500] [--new 60]
*/
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const argOf = (name, dflt) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const ROOT = path.resolve(argOf('root', '.'));
const TARGET = Number(argOf('target', '2500'));
const NEW_PER_RUN = Number(argOf('new', '60'));
const BOOKS_PATH = path.join(ROOT, 'books.json');
const META_PATH = path.join(ROOT, 'meta.json');

const UA = 'RSM4U-catalogue-builder/1.0 (+https://darkcp0.github.io/rsm4u/)';
const IA = 'https://archive.org';
const OL = 'https://openlibrary.org';

const log = (...a) => console.log('[rsm4u]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow' });
      if (res.status === 429 || res.status >= 500) throw new Error('HTTP ' + res.status);
      if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
      return res;
    } catch (err) {
      if (i === tries - 1) throw err;
      await sleep(500 * (i + 1));
    }
  }
}
const getJson = async (url) => (await get(url)).json();

const clean = (s, n = 900) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

/* "Dudeney, Henry Ernest, 1857-1930" -> "Henry Ernest Dudeney" */
function tidyAuthor(raw) {
  let v = raw;
  if (Array.isArray(v)) v = v[0];
  const parts = String(v || '').split(';')[0].trim();
  if (!parts) return '';
  const m = parts.match(/^([^,]+),\s*([^,]+?)(?:,\s*[\d\-–?]+)?$/);
  return (m ? `${m[2]} ${m[1]}` : parts).replace(/\s+/g, ' ').replace(/,\s*[\d\-–?]+$/, '').trim();
}

const GENRES = [
  ['romance', /\bromance|love stor|marriage|romantic\b/i],
  ['mystery', /\bmystery|detective|crime|murder|sherlock\b/i],
  ['scifi', /\bscience fiction|sci-fi|space|alien|future|robot\b/i],
  ['fantasy', /\bfantasy|fairy|magic|dragon|myth\b/i],
  ['horror', /\bhorror|ghost|gothic|vampire|supernatural\b/i],
  ['philosophy', /\bphilosoph|ethic|metaphysic|logic\b/i],
  ['poetry', /\bpoetry|poems|poet|verse\b/i],
  ['adventure', /\badventure|voyage|travel|pirate|sea tales\b/i],
  ['history', /\bhistory|historical|war|biography|memoir\b/i],
  ['children', /\bjuvenile|children|fairy tales|nursery\b/i],
  ['fiction', /\bfiction|novel|short stories|literature\b/i],
];
function genresFor(haystack) {
  const out = [];
  for (const [id, re] of GENRES) if (re.test(haystack) && !out.includes(id)) out.push(id);
  return out.slice(0, 3);
}

async function pool(items, worker, size = 8) {
  const queue = items.slice();
  let done = 0;
  const runners = Array.from({ length: Math.min(size, queue.length || 1) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      await worker(item);
      done++;
      if (done % 250 === 0) log('  …', done, 'of', items.length);
    }
  });
  await Promise.all(runners);
}

/* ---------------- Internet Archive ---------------- */
async function iaSearch({ sort = 'downloads desc', rows = 500, page = 1, since } = {}) {
  const q = ['collection:gutenberg', 'mediatype:texts'];
  if (since) q.push(`publicdate:[${since} TO null]`);
  const fields = ['identifier', 'title', 'creator', 'year', 'language', 'downloads', 'publicdate', 'subject'];
  const params = new URLSearchParams();
  params.set('q', q.join(' AND '));
  params.set('rows', String(rows));
  params.set('page', String(page));
  params.set('output', 'json');
  params.set('sort[]', sort);
  fields.forEach((f) => params.append('fl[]', f));
  const data = await getJson(`${IA}/advancedsearch.php?${params.toString()}`);
  return (data && data.response && data.response.docs) || [];
}

/* The item's own metadata gives the exact plain-text file name and, often,
   a description. */
async function iaMeta(identifier) {
  const d = await getJson(`${IA}/metadata/${identifier}`);
  const files = (d && d.files) || [];
  const meta = (d && d.metadata) || {};
  const txtCandidates = files
    .map((f) => f.name)
    .filter((n) => /\.txt$/i.test(n) && !/_meta\.txt$/i.test(n) && !/_chocr\.txt$/i.test(n));
  const preferred =
    txtCandidates.find((n) => /_djvu\.txt$/i.test(n)) ||
    txtCandidates.find((n) => /^\d+\.txt$/i.test(n)) ||
    txtCandidates[0] || '';
  let desc = meta.description || '';
  if (Array.isArray(desc)) desc = desc.join(' ');
  desc = clean(String(desc).replace(/<[^>]+>/g, ' '), 900);
  return { txt: preferred, desc, subject: meta.subject || '' };
}

/* ---------------- Open Library ---------------- */
const olCover = (id) => (id ? `https://covers.openlibrary.org/b/id/${id}-L.jpg` : '');

function addOlWork(store, w, today, shelfGenres) {
  if (!w || !w.key) return null;
  const id = 'ol' + String(w.key).replace('/works/', '');
  const cover = w.cover_id ? olCover(w.cover_id) : w.cover_edition_key ? `https://covers.openlibrary.org/b/olid/${w.cover_edition_key}-L.jpg` : '';
  if (store[id]) { if (cover) store[id].cover = cover; return id; }
  const first = Array.isArray(w.first_sentence) ? w.first_sentence[0] : w.first_sentence;
  store[id] = {
    id,
    src: 'o',
    key: w.key,
    title: clean(w.title, 200),
    author: tidyAuthor(w.author_name),
    year: w.first_publish_year || null,
    cover,
    first: clean(first, 300),
    access: w.ebook_access || 'unknown',
    genres: shelfGenres || genresFor(`${w.title} ${(w.subject || []).slice(0, 8).join(' ')}`),
    ol: `${OL}${w.key}`,
    added: today,
  };
  return id;
}

/* ---------------- main ---------------- */
async function main() {
  let store = { version: 1, generatedAt: '', books: {}, shelves: [] };
  if (existsSync(BOOKS_PATH)) {
    try {
      const prev = JSON.parse(await readFile(BOOKS_PATH, 'utf8'));
      if (prev && prev.books) store = { ...store, ...prev };
    } catch (e) { log('existing books.json unreadable, starting fresh'); }
  }
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);

  /* 1. Most-downloaded public-domain books on the Internet Archive */
  const popular = [];
  const pages = Math.ceil(TARGET / 500);
  for (let p = 1; p <= pages; p++) {
    try {
      const docs = await iaSearch({ sort: 'downloads desc', rows: 500, page: p });
      popular.push(...docs);
      log('ia popular page', p, docs.length);
      if (docs.length < 500) break;
    } catch (e) { log('ia search failed page', p, e.message); }
  }

  /* 2. Freshly added items: the daily additions */
  let fresh = [];
  try {
    fresh = await iaSearch({ sort: 'publicdate desc', rows: 300, page: 1 });
    log('ia fresh', fresh.length);
  } catch (e) { log('ia fresh failed', e.message); }

  const wanted = new Map();
  const addDoc = (doc) => {
    if (!doc || !doc.identifier || wanted.has(doc.identifier)) return;
    if (!doc.title) return;
    wanted.set(doc.identifier, doc);
  };
  popular.forEach(addDoc);
  fresh.forEach(addDoc);
  /* keep what the previous run had */
  Object.values(store.books).filter((b) => b.src === 'ia').forEach((b) => {
    if (!wanted.has(b.ident)) wanted.set(b.ident, { identifier: b.ident, title: b.title, creator: b.author, year: b.year });
  });
  log('ia candidates', wanted.size);

  /* 3. Keep / refresh the readable entries */
  const existing = Object.values(store.books).filter((b) => b.src === 'ia');
  const newDocs = [...wanted.values()].filter((d) => !store.books[d.identifier]);
  const budget = Math.max(0, TARGET - existing.length);
  const takeNew = newDocs.slice(0, Math.max(budget, NEW_PER_RUN));
  const toFetch = takeNew.map((d) => d.identifier);
  log('new ia items to fetch', toFetch.length, 'budget', budget);

  const fetched = new Map();
  await pool(toFetch, async (ident) => {
    try { fetched.set(ident, await iaMeta(ident)); }
    catch (e) { fetched.set(ident, { txt: '', desc: '', subject: '' }); }
  }, 14);

  /* Save as we go: a long first build resumes where it stopped. */
  try { await writeFile(BOOKS_PATH, JSON.stringify({ ...store, shelves: [] })); } catch (e) {}

  for (const doc of takeNew) {
    const ident = doc.identifier;
    const m = fetched.get(ident) || {};
    const subjectText = Array.isArray(doc.subject) ? doc.subject.join(' ') : String(doc.subject || m.subject || '');
    store.books[ident] = {
      id: ident,
      src: 'ia',
      ident,
      title: clean(doc.title, 220),
      author: tidyAuthor(doc.creator),
      year: doc.year || null,
      lang: Array.isArray(doc.language) ? doc.language[0] : (doc.language || 'en'),
      cover: `${IA}/services/img/${ident}`,
      txt: m.txt ? `${IA}/download/${ident}/${encodeURIComponent(m.txt)}` : '',
      details: `${IA}/details/${ident}`,
      desc: m.desc || '',
      genres: genresFor(`${doc.title} ${subjectText}`),
      added: (doc.publicdate || '').slice(0, 10) >= weekAgo ? (doc.publicdate || '').slice(0, 10) : today,
    };
  }
  /* older entries keep their data; refresh genres of the fresh ones */
  for (const b of Object.values(store.books)) {
    if (b.src === 'ia' && (!b.genres || !b.genres.length)) b.genres = genresFor(b.title);
  }

  /* 4. Open Library: wider catalogue, metadata only */
  let trendingIds = [];
  try {
    const tr = await getJson(`${OL}/trending/daily.json?limit=48`);
    trendingIds = (tr.works || []).map((w) => addOlWork(store.books, w, today)).filter(Boolean);
    log('ol trending', trendingIds.length);
  } catch (e) { log('ol trending failed', e.message); }

  const SUBJECTS = ['romance', 'science_fiction', 'mystery', 'fantasy', 'philosophy', 'poetry', 'adventure', 'history', 'horror', 'short_stories'];
  const subjectShelf = {};
  await pool(SUBJECTS, async (key) => {
    try {
      const d = await getJson(`${OL}/subjects/${key}.json?limit=30`);
      subjectShelf[key] = (d.works || []).map((w) => addOlWork(store.books, w, today, [key])).filter(Boolean);
    } catch (e) { log('subject failed', key, e.message); }
  }, 4);

  let arabicIds = [];
  try {
    const ar = await getJson(`${OL}/search.json?q=${encodeURIComponent('language:ara')}&sort=editions&limit=30&fields=key,title,author_name,first_publish_year,cover_i,ebook_access,first_sentence`);
    const docs = ar.docs || [];
    const arabicScript = /[\u0600-\u06FF]/;
    const native_ = docs.filter((w) => arabicScript.test(String(w.title || '')) || arabicScript.test(String((w.author_name || [''])[0] || '')));
    arabicIds = (native_.length >= 8 ? native_ : docs).map((w) => addOlWork(store.books, {
      key: w.key, title: w.title, author_name: w.author_name, first_publish_year: w.first_publish_year,
      cover_id: w.cover_i, ebook_access: w.ebook_access, first_sentence: w.first_sentence,
    }, today, ['arabic'])).filter(Boolean);
  } catch (e) { log('arabic shelf failed', e.message); }

  /* 5. Shelves */
  const all = Object.values(store.books);
  const iaBooks = all.filter((b) => b.src === 'ia');
  const byGenre = (g) => iaBooks.filter((b) => (b.genres || []).includes(g)).map((b) => b.id);

  const shelves = [];
  const push = (id, en, ar, ids) => {
    const list = [...new Set(ids.filter((x) => x && store.books[x]))];
    if (list.length >= 4) shelves.push({ id, en, ar, ids: list });
  };

  const newIds = all
    .filter((b) => b.added && b.added >= weekAgo)
    .sort((a, b) => (a.added < b.added ? 1 : a.added > b.added ? -1 : 0))
    .map((b) => b.id);

  push('new', 'New this week', 'جديد هذا الأسبوع', newIds.slice(0, 60));
  push('trending', 'Most read classics', 'الأكثر قراءة', popular.map((d) => d.identifier));
  push('popular', 'Popular on Open Library', 'الأكثر شعبية على Open Library', trendingIds);
  push('romance', 'Romance', 'رومانسية', [...byGenre('romance'), ...(subjectShelf.romance || [])]);
  push('mystery', 'Mystery & crime', 'غموض وجريمة', [...byGenre('mystery'), ...(subjectShelf.mystery || [])]);
  push('scifi', 'Science fiction', 'خيال علمي', [...byGenre('scifi'), ...(subjectShelf.science_fiction || [])]);
  push('fantasy', 'Fantasy & fairy tales', 'فانتازيا وحكايات', [...byGenre('fantasy'), ...(subjectShelf.fantasy || [])]);
  push('adventure', 'Adventure', 'مغامرة', [...byGenre('adventure'), ...(subjectShelf.adventure || [])]);
  push('horror', 'Horror & gothic', 'رعب وقوطي', [...byGenre('horror'), ...(subjectShelf.horror || [])]);
  push('philosophy', 'Philosophy', 'فلسفة', [...byGenre('philosophy'), ...(subjectShelf.philosophy || [])]);
  push('poetry', 'Poetry', 'شعر', [...byGenre('poetry'), ...(subjectShelf.poetry || [])]);
  push('history', 'History & biography', 'تاريخ وسير', [...byGenre('history'), ...(subjectShelf.history || [])]);
  push('children', 'Children', 'أطفال', byGenre('children'));
  push('short', 'Stories & short fiction', 'قصص', [...byGenre('fiction'), ...(subjectShelf.short_stories || [])]);
  push('arabic', 'Arabic books', 'كتب بالعربية', arabicIds);

  /* 6. Prune unreferenced books so the file stays lean */
  const used = new Set(shelves.flatMap((s) => s.ids));
  for (const id of Object.keys(store.books)) if (!used.has(id)) delete store.books[id];

  store.version = 1;
  store.generatedAt = new Date().toISOString();
  store.shelves = shelves;
  store.counts = {
    books: Object.keys(store.books).length,
    readable: Object.values(store.books).filter((b) => b.src === 'ia').length,
    shelves: shelves.length,
  };

  const json = JSON.stringify(store);
  await writeFile(BOOKS_PATH, json);
  await writeFile(META_PATH, JSON.stringify({
    lastRun: store.generatedAt,
    books: store.counts.books,
    readable: store.counts.readable,
    shelves: shelves.length,
    addedThisRun: takeNew.length,
    sources: ['Internet Archive (Gutenberg collection)', 'Open Library'],
  }, null, 1));

  log('wrote', BOOKS_PATH, 'books', store.counts.books, 'readable', store.counts.readable, 'bytes', json.length);
}

main().catch((e) => { console.error(e); process.exit(1); });
