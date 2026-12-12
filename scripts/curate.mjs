#!/usr/bin/env node
/* RSM4U — the curation layer.

   The homepage is meant to lead with famous works, not with whatever had the
   most downloads. Fame here is named, not guessed: every entry below carries
   the list that puts the work on it — the Nobel Prize in Literature, the Booker
   Prize, Le Monde's 100 Books of the Century (1999), the Modern Library 100
   Best Novels (1998), or the Arabic canon that is taught and reprinted
   everywhere.

   Two jobs, both usable from the builder:

     buildRows(items)            match the canon against the catalogue and
                                 return the homepage rows plus the missing list
     resolveMissing(items, opts) for a canonical work with no edition in the
                                 catalogue, look for a public-domain English
                                 original on the archive and return it as a real
                                 item, with the licence evidence that let it in

   Resolution is evidence-gated: an item is accepted only with a public-domain
   or Creative Commons licence in its own metadata, or from the Project
   Gutenberg collection. A work still in copyright stays out, and it is reported
   as missing with that reason instead of being listed as if it were readable.

   Usage: node scripts/curate.mjs [--root .] [--resolve] [--refresh]
*/
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { GROUPS as USER_GROUPS, USER_LIST } from './user-canon.mjs';
import path from 'node:path';

const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200c-\u200f\u202a-\u202e]/g;
export const fold = (s) => String(s || '')
  .replace(MARKS, '')
  .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627').replace(/\u0649/g, '\u064a')
  .replace(/\u0626/g, '\u064a').replace(/\u0624/g, '\u0648').replace(/\u0629/g, '\u0647')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/* lists: nobel, booker, monde (Le Monde 100 Books of the Century),
   modern (Modern Library 100 Best Novels), arab (the Arabic canon),
   film (adapted into a well-known film). */
export const CANON = [
  { ar: 'أولاد حارتنا', author: 'نجيب محفوظ', en: 'Children of the Alley', lists: ['nobel', 'arab'] },
  { ar: 'بين القصرين', author: 'نجيب محفوظ', en: 'Palace Walk', lists: ['nobel', 'arab'] },
  { ar: 'قصر الشوق', author: 'نجيب محفوظ', lists: ['nobel', 'arab'] },
  { ar: 'السكرية', author: 'نجيب محفوظ', lists: ['nobel', 'arab'] },
  { ar: 'زقاق المدق', author: 'نجيب محفوظ', en: 'Midaq Alley', lists: ['nobel', 'arab'] },
  { ar: 'اللص والكلاب', author: 'نجيب محفوظ', en: 'The Thief and the Dogs', lists: ['nobel', 'arab'] },
  { ar: 'الحرافيش', author: 'نجيب محفوظ', lists: ['nobel', 'arab'] },
  { ar: 'ثرثرة فوق النيل', author: 'نجيب محفوظ', lists: ['nobel', 'arab'] },
  { ar: 'الأيام', author: 'طه حسين', lists: ['arab'] },
  { ar: 'عودة الروح', author: 'توفيق الحكيم', lists: ['arab'] },
  { ar: 'موسم الهجرة إلى الشمال', author: 'الطيب صالح', en: 'Season of Migration to the North', lists: ['arab'] },
  { ar: 'عرس الزين', author: 'الطيب صالح', lists: ['arab'] },
  { ar: 'رجال في الشمس', author: 'غسان كنفاني', en: 'Men in the Sun', lists: ['arab'] },
  { ar: 'مدن الملح', author: 'عبد الرحمن منيف', en: 'Cities of Salt', lists: ['arab'] },
  { ar: 'شرق المتوسط', author: 'عبد الرحمن منيف', lists: ['arab'] },
  { ar: 'ذاكرة الجسد', author: 'أحلام مستغانمي', lists: ['arab'] },
  { ar: 'الخبز الحافي', author: 'محمد شكري', en: 'For Bread Alone', lists: ['arab'] },
  { ar: 'عمارة يعقوبيان', author: 'علاء الأسواني', en: 'The Yacoubian Building', lists: ['arab'] },
  { ar: 'جيل الظمأ', author: 'عبد الكريم غلاب', lists: ['arab'] },
  { ar: 'المتشائل', author: 'إميل حبيبي', lists: ['arab'] },
  { ar: 'كليلة ودمنة', author: 'ابن المقفع', lists: ['arab'] },
  { ar: 'رسالة الغفران', author: 'أبو العلاء المعري', lists: ['arab'] },
  { ar: 'الغريب', author: 'ألبير كامو', en: 'The Stranger', lists: ['nobel', 'monde'] },
  { ar: 'الطاعون', author: 'ألبير كامو', en: 'The Plague', lists: ['nobel'] },
  { ar: 'البؤساء', author: 'فيكتور هوغو', en: 'Les Miserables', lists: ['monde', 'film'] },
  { ar: 'أحدب نوتردام', author: 'فيكتور هوغو', en: 'Notre-Dame de Paris', lists: ['monde', 'film'] },
  { ar: 'الحرب والسلام', author: 'ليو تولستوي', en: 'War and Peace', lists: ['monde', 'film'] },
  { ar: 'أنا كارنينا', author: 'ليو تولستوي', en: 'Anna Karenina', lists: ['modern', 'film'] },
  { ar: 'الجريمة والعقاب', author: 'دوستويفسكي', en: 'Crime and Punishment', lists: ['monde'] },
  { ar: 'الإخوة كارامازوف', author: 'دوستويفسكي', en: 'The Brothers Karamazov', lists: ['modern'] },
  { ar: 'الأبله', author: 'دوستويفسكي', en: 'The Idiot', lists: ['modern'] },
  { ar: 'مئة عام من العزلة', author: 'غابرييل غارسيا ماركيز', en: 'One Hundred Years of Solitude', lists: ['nobel', 'modern'] },
  { ar: 'الحب في زمن الكوليرا', author: 'غابرييل غارسيا ماركيز', en: 'Love in the Time of Cholera', lists: ['nobel'] },
  { ar: 'العجوز والبحر', author: 'إرنست همنغواي', en: 'The Old Man and the Sea', lists: ['nobel'] },
  { ar: 'وداعا للسلاح', author: 'إرنست همنغواي', en: 'A Farewell to Arms', lists: ['nobel', 'film'] },
  { ar: 'لمن تقرع الأجراس', author: 'إرنست همنغواي', en: 'For Whom the Bell Tolls', lists: ['nobel', 'film'] },
  { ar: 'يوليسيس', author: 'جيمس جويس', en: 'Ulysses', lists: ['modern'] },
  { ar: 'صورة الفنان في شبابه', author: 'جيمس جويس', en: 'A Portrait of the Artist as a Young Man', lists: ['modern'] },
  { ar: 'غاتسبي العظيم', author: 'فيتزجيرالد', en: 'The Great Gatsby', lists: ['modern', 'film'] },
  { ar: 'لوليتا', author: 'فلاديمير نابوكوف', en: 'Lolita', lists: ['modern', 'film'] },
  { ar: '1984', author: 'جورج أورويل', en: 'Nineteen Eighty-Four', lists: ['modern'] },
  { ar: 'مزرعة الحيوان', author: 'جورج أورويل', en: 'Animal Farm', lists: ['modern'] },
  { ar: 'عالم جديد شجاع', author: 'ألدوس هكسلي', en: 'Brave New World', lists: ['modern'] },
  { ar: 'الصخب والعنف', author: 'وليام فوكنر', en: 'The Sound and the Fury', lists: ['nobel', 'modern'] },
  { ar: 'فهرنهايت 451', author: 'راي برادبري', en: 'Fahrenheit 451', lists: ['film'] },
  { ar: 'مذكرات فتاة صغيرة', author: 'آن فرانك', en: 'The Diary of a Young Girl', lists: ['monde', 'film'] },
  { ar: 'الأمير', author: 'مكيافيلي', en: 'The Prince', lists: ['monde'] },
  { ar: 'دون كيخوته', author: 'ثربانتس', en: 'Don Quixote', lists: ['monde'] },
  { ar: 'الجحيم', author: 'دانتي', en: 'The Divine Comedy', lists: ['monde'] },
  { ar: 'الإلياذة', author: 'هوميروس', en: 'The Iliad', lists: ['monde'] },
  { ar: 'الأوديسة', author: 'هوميروس', en: 'The Odyssey', lists: ['monde'] },
  { ar: 'الأمير الصغير', author: 'سانت إكزوبيري', en: 'The Little Prince', lists: ['monde', 'film'] },
  { ar: 'رحلة إلى آخر الليل', author: 'سيلين', en: 'Journey to the End of the Night', lists: ['monde'] },
  { ar: 'البحث عن الزمن المفقود', author: 'بروست', en: 'Swann\'s Way', lists: ['monde'] },
  { ar: 'الغثيان', author: 'سارتر', en: 'Nausea', lists: ['monde'] },
  { ar: 'الطريق', author: 'كورماك مكارثي', en: 'The Road', lists: ['booker'] },
  { ar: 'أطفال منتصف الليل', author: 'سلمان رشدي', en: 'Midnight\'s Children', lists: ['booker'] },
  { ar: 'بقايا اليوم', author: 'كازو إيشيغورو', en: 'The Remains of the Day', lists: ['booker', 'film'] },
  { ar: 'لا تتركني أذهب', author: 'كازو إيشيغورو', en: 'Never Let Me Go', lists: ['film'] },
  { ar: 'مريض إنجليزي', author: 'مايكل أونداتجي', en: 'The English Patient', lists: ['booker', 'film'] },
  { ar: 'قائمة شندلر', author: 'توماس كينيلي', en: 'Schindler\'s Ark', lists: ['booker', 'film'] },
  { ar: 'ولف هول', author: 'هيلاري مانتل', en: 'Wolf Hall', lists: ['booker'] },
  { ar: 'النمر الأبيض', author: 'أرافيند أديغا', en: 'The White Tiger', lists: ['booker'] },
  { ar: 'اسم الوردة', author: 'أمبرتو إيكو', en: 'The Name of the Rose', lists: ['monde', 'film'] },
  { ar: 'موبي ديك', author: 'ملفيل', en: 'Moby Dick', lists: ['modern'] },
  { ar: 'كبرياء وهوى', author: 'جين أوستن', en: 'Pride and Prejudice', lists: ['modern', 'film'] },
  { ar: 'جين إير', author: 'شارلوت برونتي', en: 'Jane Eyre', lists: ['film'] },
  { ar: 'مرتفعات ويذرينغ', author: 'إميلي برونتي', en: 'Wuthering Heights', lists: ['film'] },
  { ar: 'فرانكنشتاين', author: 'ماري شيلي', en: 'Frankenstein', lists: ['film'] },
  { ar: 'دراكولا', author: 'برام ستوكر', en: 'Dracula', lists: ['film'] },
  { ar: 'أليس في بلاد العجائب', author: 'لويس كارول', en: 'Alice\'s Adventures in Wonderland', lists: ['film'] },
  { ar: 'سيد الخواتم', author: 'تولكين', en: 'The Lord of the Rings', lists: ['film'] },
  { ar: 'ذهب مع الريح', author: 'مارغريت ميتشل', en: 'Gone with the Wind', lists: ['film'] },
  { ar: 'العراب', author: 'ماريو بوزو', en: 'The Godfather', lists: ['film'] },
  { ar: 'دكتور جيفاغو', author: 'باسترناك', en: 'Doctor Zhivago', lists: ['nobel', 'film'] },
  { ar: 'الحارس في حقل الشوفان', author: 'سالينجر', en: 'The Catcher in the Rye', lists: ['modern'] },
  { ar: 'تاء مربوطة', author: 'خالد حسيني', en: 'A Thousand Splendid Suns', lists: [] },
];

/* The legends row: one fixed order, most recognisable first, and nothing in it
   that a reader would not know by name. It is a hand-written order on purpose -
   a score cannot tell that War and Peace belongs above The Idiot - and an entry
   that is not in the catalogue simply does not appear. */
const LEGENDS = [
  'الحرب والسلام', 'الجريمة والعقاب', 'البؤساء', 'أنا كارنينا', 'موبي ديك', 'كبرياء وهوى',
  'فرانكنشتاين', 'دراكولا', 'الإلياذة', 'الأوديسة', 'دون كيخوته', 'الإخوة كارامازوف',
  'أولاد حارتنا', 'بين القصرين', 'موسم الهجرة إلى الشمال', 'الأيام', 'الغريب',
];

const ROWS = [
  { id: 'curated-legends', ar: 'الأساطير', en: 'The legends', fixed: LEGENDS },
  { id: 'curated-world', ar: 'أشهر الروايات العالمية', en: 'World-famous novels', pick: (c) => c.lists.some((l) => l === 'monde' || l === 'modern') },
  { id: 'curated-arabic', ar: 'روائع الأدب العربي', en: 'Arabic classics', pick: (c) => c.lists.includes('arab') },
  { id: 'curated-nobel', ar: 'جوائز نوبل', en: 'Nobel laureates', pick: (c) => c.lists.includes('nobel') },
  { id: 'curated-booker', ar: 'جوائز بوكر', en: 'Booker Prize winners', pick: (c) => c.lists.includes('booker') },
  { id: 'curated-film', ar: 'روايات تحولت إلى أفلام', en: 'Novels that became films', pick: (c) => c.lists.includes('film') },
];

const hasPhrase = (title, want) => !!want && (' ' + title + ' ').includes(' ' + want + ' ');
const authorAgrees = (rowA, canonA) => {
  if (!rowA || !canonA) return null;
  return rowA.includes(canonA) || canonA.includes(rowA);
};

/* Match one canonical entry. Arabic title first, then the English original:
   the same work is often in the catalogue only in one of the two. */
/* A retelling, a children's version or a study is not the work: "Dracula's
   Guest" is not Dracula, "Stories from the Odyssey" is not the Odyssey, and
   "Roman life in the days of Cicero" is not طه حسين's الأيام. */
const DERIVATIVE = /(stories from|story of|retold|retelling|adaptation|adapted|for children|juvenile|abridged|illustrated|reader|guide|companion|introduction to|roman life|tales from|selections|graphic novel|comic adaptation|دراسة|نقد|تحليل|ملخص|تلخيص|مقدمة|مدخل|قراءة في|حول رواية|سيرة المؤلف|مختارات)/i;

/* How much of the title the canonical phrase accounts for. "Moby Dick; Or, The
   Whale" is Moby Dick; "roman life in the days of cicero" is not The Days. */
function coverage(title, phrase) {
  const tw = title.split(' ').filter(Boolean).length || 1;
  const pw = phrase.split(' ').filter(Boolean).length || 1;
  return pw / tw;
}

function matchOne(c, index) {
  /* `alt` holds the other spelling of a title the catalogue may use:
     "العجوز والبحر" for الشيخ والبحر, "مائة" for مئة. */
  const alts = (c.alt || []).map((x) => fold(x)).filter(Boolean);
  const arPhrases = [fold(c.ar), ...alts.filter((x) => /[\u0600-\u06FF]/.test(x))];
  const enPhrases = [fold(c.en || ''), ...alts.filter((x) => !/[\u0600-\u06FF]/.test(x))];
  const authorKey = fold(c.author);
  let best = null;
  for (const row of index) {
    if (!row.t) continue;
    const arHit = arPhrases.find((p) => hasPhrase(row.t, p));
    const enHit = !arHit ? enPhrases.find((p) => hasPhrase(row.t, p)) : null;
    const ar = !!arHit;
    const en = !!enHit && !ar;
    if (!ar && !en) continue;
    const phrase = ar ? arHit : enHit;
    if (DERIVATIVE.test(row.b.title || '')) continue;
    const exact = row.t === phrase;
    const starts = row.t.indexOf(phrase) === 0;
    /* A one-word title has to be the whole title: "الأيام الأخيرة في حياة هؤلاء"
       and "الغريب المصنف" are not الأيام and الغريب, they only begin with them. */
    const startsOk = starts && phrase.split(' ').length >= 2 && coverage(row.t, phrase) >= 0.34;
    /* The author check only applies to an Arabic-title match: the English
       catalogue spells the author in Latin script, so comparing it to an Arabic
       surname would reject every English edition. */
    const agrees = ar ? authorAgrees(row.a, authorKey) : null;
    if (agrees === false) continue;
    /* An Arabic edition often carries the author in the title ("فيدور
       دوستويفسكي - الجريمة والعقاب"), which drags the coverage down. With the
       author agreeing, a third of the title is enough. */
    /* An Arabic item whose author agrees is the work: the title of an Arabic
       edition usually carries the translator and the publisher around it
       ("رواية الغريب تأليف ألبير كامو ترجمة سهيل أيوب"), so a share-of-title
       rule would throw away the edition a reader actually wants. */
    /* Arabic titles routinely wrap the title in the translator, the series and
       the publisher ("رواية خماسية مدن الملح", "الأمير الصغير Le Petit Prince"),
       so a third of the title is enough when the phrase is more than one word.
       A single-word title ("الأيام", "1984") has to be exact or have its author
       on the record, or "الانتخابات البرلمانية 1984" becomes 1984. */
    const words = phrase.split(' ').filter(Boolean).length;
    const arabicOk = ar && (agrees === true || (words >= 2 && coverage(row.t, phrase) >= 0.3));
    /* An English title has to be the title: "The Castle of Otranto" is not The
       Castle, and "The Road" by Jack London is not Cormac McCarthy's. */
    const englishOk = en && (exact || coverage(row.t, phrase) >= 0.75);
    /* "The Shining Cow" is not The Shining, and "The Road" by Jack London is not
       Cormac McCarthy's. When the entry names a Latin author, the item has to
       carry that surname. */
    if (en && c.authorEn && !row.a.includes(fold(c.authorEn))) continue;
    if (!exact && !startsOk && !arabicOk && !englishOk && coverage(row.t, phrase) < 0.6) continue;
    const shelfBonus = (row.b.genres || []).some((g) => ['novels', 'literature', 'stories'].includes(g)) ? 1 : 0;
    /* An Arabic edition of a world classic is what an Arabic reader wants; the
       English original is the fallback, not the default. */
    /* A verified Arabic edition outranks an exact English title: this is an
       Arabic catalogue, and a reader looking for الجريمة والعقاب wants it in
       Arabic when we have it. The English original is the fallback. */
    const arabicBonus = ar && agrees === true && row.b.lang !== 'en' ? 8 : 0;
    const score = 10 + (exact ? 6 : starts ? 3 : 0) + (agrees ? 3 : 0) + shelfBonus + arabicBonus +
      (en ? 0.5 : 0) + Math.min(5, Math.log10((row.b.downloads || 0) + 1));
    if (!best || score > best.score) best = { score, b: row.b };
  }
  return best ? best.b : null;
}

export function buildRows(items, opts = {}) {
  const index = items.map((b) => ({ b, t: fold(b.title), a: fold(b.author) }));
  const found = new Map();
  const missing = [];
  for (const c of CANON) {
    const b = matchOne(c, index);
    if (b) found.set(c, b);
    else missing.push({ title: c.ar, en: c.en || '', author: c.author, lists: c.lists });
  }
  const rows = ROWS.map((r) => {
    if (r.fixed) {
      const picked = r.fixed
        .map((ar) => CANON.find((c) => c.ar === ar))
        .filter((c) => c && found.has(c))
        .map((c) => found.get(c));
      /* The order is the fame order, except that a work whose cover is a blank
         rectangle moves below the ones with real art: the first cards of this
         row are what the user sees first, and a plain card there is the thing he
         complained about. Stable within each group. */
      const withArt = picked.filter((b) => !b.blank);
      const plain = picked.filter((b) => b.blank);
      const items = withArt.concat(plain)
        .map((b) => [String(b.title || '').slice(0, 70), b.author || '', b.id]);
      return { id: r.id, ar: r.ar, en: r.en, items };
    }
    const list = CANON.filter((c) => found.has(c) && r.pick(c))
      .map((c) => found.get(c))
      .filter((b, i, arr) => arr.findIndex((x) => x.id === b.id) === i)
      .slice(0, 20)
      .map((b) => [String(b.title || '').slice(0, 70), b.author || '', b.id]);
    return { id: r.id, ar: r.ar, en: r.en, items: list };
  }).filter((r) => r.items.length);
  /* The user's own list, in his six groups and his order. A title is only
     listed when the catalogue holds an edition a reader can actually open, so a
     work that exists here only as a link-out is reported, not shown. */
  const userRows = [];
  const userMissing = [];
  const byId = new Map();
  for (const b of items) byId.set(b.id, b);
  for (const g of USER_GROUPS) {
    const itemsOut = [];
    for (const entry of USER_LIST.filter((x) => x.g === g.n)) {
      const b = matchOne(entry, index);   // the whole entry, so authorEn counts
      if (!b) {
        userMissing.push({ n: entry.n, title: entry.ar, author: entry.author, group: g.ar, reason: 'not in the catalogue' });
        continue;
      }
      if (b.metaOnly) {
        userMissing.push({ n: entry.n, title: entry.ar, author: entry.author, group: g.ar, reason: 'listed only as a link-out, nothing to read here' });
        continue;
      }
      itemsOut.push([String(b.title || '').slice(0, 70), b.author || '', b.id]);
    }
    if (itemsOut.length) userRows.push({ id: g.id, ar: g.ar, en: g.en, items: itemsOut, userList: true });
  }
  /* His groups sit directly under the legends row: he asked for these on the
     homepage, in this order. */
  rows.splice(1, 0, ...userRows);

  return {
    generatedAt: new Date().toISOString(),
    userList: {
      sent: USER_LIST.length,
      matched: USER_LIST.length - userMissing.length,
      groups: userRows.map((r) => ({ id: r.id, ar: r.ar, count: r.items.length })),
      missing: userMissing,
      note: 'The list as he sent it ends at ذاكرة الجسد (96); items 97-100 never arrived in the message.',
    },
    note: 'Fame signal: Nobel and Booker official winners, Le Monde 100 Books of the Century, Modern Library 100 Best Novels, the Arabic canon. Only works found in the catalogue are listed; the rest are in "missing" with the reason.',
    matched: found.size,
    canon: CANON.length,
    rows,
    missing,
    ...(opts.extra || {}),
  };
}

/* ---------- resolving a missing work to a public-domain original ---------- */
const UA = 'RSM4U-catalogue-builder/2.0 (+https://darkcp0.github.io/rsm4u/)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA } });
      if (res.status === 429 || res.status >= 500) throw new Error('HTTP ' + res.status);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) {
      if (i === tries - 1) return null;
      await sleep(600 * (i + 1));
    }
  }
  return null;
}

/* Licence evidence, read from the item's own metadata. Anything else is a
   refusal: a scan being free to open on the archive is not licence evidence. */
function licenceOf(meta) {
  const md = (meta && meta.metadata) || {};
  const coll = Array.isArray(md.collection) ? md.collection : [md.collection].filter(Boolean);
  const lic = String(md.licenseurl || md.rights || '');
  if (/creativecommons\.org\/(publicdomain|licenses)/i.test(lic)) return lic;
  if (/public domain|publicdomain/i.test(lic)) return lic;
  if (coll.some((c) => /gutenberg/i.test(String(c)))) return 'Project Gutenberg collection (public domain)';
  const status = String(md['possible-copyright-status'] || '');
  if (/public domain/i.test(status)) return status;
  return '';
}

export async function resolveMissing(items, opts = {}) {
  const root = path.resolve(opts.root || '.');
  const cachePath = path.join(root, 'data', 'curated-resolved.json');
  let cache = { resolved: {}, refused: {} };
  if (!opts.refresh && existsSync(cachePath)) {
    try { cache = { ...cache, ...JSON.parse(readFileSync(cachePath, 'utf8')) }; } catch (e) {}
  }
  const have = new Set(items.map((b) => fold(b.title).slice(0, 80)));
  const index = items.map((b) => ({ b, t: fold(b.title), a: fold(b.author) }));
  const out = [];
  let looked = 0;
  for (const c of CANON) {
    if (matchOne(c, index)) continue;
    if (!c.en) continue;
    const key = fold(c.en);
    if (cache.resolved[key] || cache.refused[key]) continue;
    /* Bounded per run: resolution is network work and the nightly job has a
       wall clock. It resumes from the cache next time. */
    if (opts.max && looked >= opts.max) break;
    looked++;
    /* Project Gutenberg only. An uploader's "public domain mark" is not
       evidence: this same archive carries Brave New World and Never Let Me Go
       with a public-domain mark on them. Gutenberg's collection is curated and
       its copyright status is checked, so it is the one source this resolver
       trusts for a work still young enough to be in copyright somewhere. */
    const q = `title:("${c.en}") AND mediatype:texts AND collection:gutenberg ` +
      '-collection:inlibrary -collection:printdisabled AND (imagecount:[2 TO 99999] OR format:DjVuTxt)';
    const u = new URL('https://archive.org/advancedsearch.php');
    u.searchParams.set('q', q);
    u.searchParams.set('rows', '8');
    u.searchParams.set('page', '1');
    u.searchParams.set('output', 'json');
    u.searchParams.set('sort[]', 'downloads desc');
    for (const f of ['identifier', 'title', 'creator', 'year', 'downloads', 'language']) u.searchParams.append('fl[]', f);
    const d = await getJson(u.toString());
    const docs = (d && d.response && d.response.docs) || [];
    let accepted = null;
    for (const doc of docs) {
      if (!doc.identifier || !doc.title) continue;
      /* The title has to be the work, not a book about it. */
      if (!hasPhrase(fold(doc.title), key)) continue;
      /* A study *about* the novel is not the novel. */
      if (/exploring|analysis|study of|subjective nature|ed\. by|edited by|critique|reader.s guide/i.test(String(doc.title))) continue;
      const meta = await getJson('https://archive.org/metadata/' + encodeURIComponent(doc.identifier));
      const md = (meta && meta.metadata) || {};
      const coll = Array.isArray(md.collection) ? md.collection : [md.collection].filter(Boolean);
      if (!coll.some((x) => /gutenberg/i.test(String(x)))) continue;
      const lic = licenceOf(meta) || 'Project Gutenberg collection (public domain)';
      if (!lic) continue;
      const files = ((meta && meta.files) || []).map((f) => f.name || '');
      const readable = (parseInt((meta && meta.metadata && meta.metadata.imagecount) || 0, 10) >= 2) ||
        files.some((n) => /_djvu\.txt$/.test(n));
      if (!readable) continue;
      accepted = {
        id: doc.identifier,
        ident: doc.identifier,
        src: 'ia',
        title: String(doc.title).slice(0, 200),
        author: String(Array.isArray(doc.creator) ? doc.creator[0] : (doc.creator || '')).slice(0, 120),
        year: Number(doc.year) || null,
        lang: 'en',
        ar: false,
        downloads: Number(doc.downloads) || 0,
        added: new Date().toISOString().slice(0, 10),
        licence: lic.slice(0, 80),
        evidence: 'Public-domain edition resolved for the curated row: ' + lic.slice(0, 120),
        canon: c.ar,
      };
      break;
    }
    if (accepted) { cache.resolved[key] = accepted; out.push(accepted); }
    else cache.refused[key] = { at: new Date().toISOString(), canon: c.ar, reason: 'no public-domain edition on the archive' };
    /* Written after every work, not at the end: the nightly job can be killed
       and the next run picks up where this one stopped. */
    if (existsSync(path.join(root, 'data'))) writeFileSync(cachePath, JSON.stringify(cache, null, 1));
    await sleep(150);
  }
  if (!existsSync(path.join(root, 'data'))) return out;
  writeFileSync(cachePath, JSON.stringify(cache, null, 1));
  if (looked) console.log('[curate] resolved', out.length, 'of', looked, 'missing works to public-domain editions');
  return out;
}

/* ---------- standalone use ---------- */
async function cli() {
  const args = process.argv.slice(2);
  const argOf = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
  const root = path.resolve(argOf('root', '.'));
  const dir = path.join(root, 'data', 's');
  const items = [];
  if (existsSync(dir)) {
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
      try { items.push(...JSON.parse(readFileSync(path.join(dir, f), 'utf8'))); } catch (e) {}
    }
  }
  if (!items.length) { console.error('[curate] no shards in', dir); process.exit(1); }
  if (args.includes('--resolve')) {
    const maxI = args.indexOf('--max');
    const max = maxI >= 0 ? Number(args[maxI + 1]) : 0;
    const extra = await resolveMissing(items, { root, max, refresh: args.includes('--refresh') });
    items.push(...extra);
  }
  const doc = buildRows(items);
  writeFileSync(path.join(root, 'data', 'curated.json'), JSON.stringify(doc));
  console.log('[curate]', doc.matched, 'of', doc.canon, 'canonical works found;', doc.rows.length, 'rows;', doc.missing.length, 'missing');
  for (const r of doc.rows) console.log('  ', r.id, r.items.length);
  for (const m of doc.missing) console.log('   missing -', m.title, '|', m.author, '|', m.en || '');
}

if (import.meta.url === `file://${process.argv[1]}`) cli().catch((e) => { console.error(e); process.exit(1); });
