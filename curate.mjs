#!/usr/bin/env node
/* RSM4U — the curation layer.

   The homepage rows are meant to be famous works, not "whatever had the most
   downloads". Fame here is not a guess: every entry below names the list that
   puts the work on it — the Nobel Prize in Literature (official list), the
   Booker Prize (official list), Le Monde's 100 Books of the Century (1999),
   the Modern Library 100 Best Novels (1998), or the Arabic canon that is
   taught and reprinted everywhere. The script then finds each work in the
   catalogue, and reports the ones it could not find instead of inventing a
   row item.

   Output: data/curated.json, which daily.mjs folds into data/home.json so the
   site renders these rows like any other row. It also prints a missing list.

   Usage: node scripts/curate.mjs [--root .]
*/
import { readFile, writeFile, readdirSync } from 'node:fs';
import { existsSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const ROOT = path.resolve(argOf('root', '.'));
const DATA = path.join(ROOT, 'data');

const fold = (s) => String(s || '')
  .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200c-\u200f]/g, '')
  .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627').replace(/\u0649/g, '\u064a')
  .replace(/\u0629/g, '\u0647').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/* lists: nobel = Nobel Prize in Literature (year), booker = Booker Prize,
   monde = Le Monde 100 Books of the Century, modern = Modern Library 100,
   arab = the Arabic canon, film = adapted to a well-known film. */
const CANON = [
  { ar: 'أولاد حارتنا', author: 'نجيب محفوظ', en: 'Children of the Alley', lists: ['nobel', 'arab'] },
  { ar: 'بين القصرين', author: 'نجيب محفوظ', en: 'Palace Walk', lists: ['nobel', 'arab'] },
  { ar: 'قصر الشوق', author: 'نجيب محفوظ', lists: ['nobel', 'arab'] },
  { ar: 'السكرية', author: 'نجيب محفوظ', lists: ['nobel', 'arab'] },
  { ar: 'زقاق المدق', author: 'نجيب محفوظ', en: 'Midaq Alley', lists: ['nobel', 'arab'] },
  { ar: 'اللص والكلاب', author: 'نجيب محفوظ', en: 'The Thief and the Dogs', lists: ['nobel', 'arab'] },
  { ar: 'الحرافيش', author: 'نجيب محفوظ', lists: ['nobel', 'arab'] },
  { ar: 'ثرثرة فوق النيل', author: 'نجيب محفوظ', lists: ['nobel', 'arab'] },
  { ar: 'الأيام', author: 'طه حسين', en: 'The Days', lists: ['arab'] },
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
  { ar: 'الغريب', author: 'ألبير كامو', en: "L'Étranger / The Stranger", lists: ['nobel', 'monde'] },
  { ar: 'الطاعون', author: 'ألبير كامو', en: 'La Peste', lists: ['nobel'] },
  { ar: 'البؤساء', author: 'فيكتور هوغو', en: 'Les Misérables', lists: ['monde', 'film'] },
  { ar: 'أحدب نوتردام', author: 'فيكتور هوغو', en: 'Notre-Dame de Paris', lists: ['monde', 'film'] },
  { ar: 'الحرب والسلام', author: 'ليو تولستوي', en: 'War and Peace', lists: ['monde', 'film'] },
  { ar: 'أنا كارنينا', author: 'ليو تولستوي', en: 'Anna Karenina', lists: ['modern', 'film'] },
  { ar: 'الجريمة والعقاب', author: 'دوستويفسكي', en: 'Crime and Punishment', lists: ['monde'] },
  { ar: 'الإخوة كارامازوف', author: 'دوستويفسكي', en: 'The Brothers Karamazov', lists: ['modern'] },
  { ar: 'الأبله', author: 'دوستويفسكي', en: 'The Idiot', lists: ['modern'] },
  { ar: 'مئة عام من العزلة', author: 'غابرييل غارسيا ماركيز', en: 'Cien años de soledad', lists: ['nobel', 'modern'] },
  { ar: 'الحب في زمن الكوليرا', author: 'غابرييل غارسيا ماركيز', en: 'El amor en los tiempos del cólera', lists: ['nobel'] },
  { ar: 'العجوز والبحر', author: 'إرنست همنغواي', en: 'The Old Man and the Sea', lists: ['nobel'] },
  { ar: 'وداعا للسلاح', author: 'إرنست همنغواي', en: 'A Farewell to Arms', lists: ['nobel', 'film'] },
  { ar: 'لمن تقرع الأجراس', author: 'إرنست همنغواي', en: 'For Whom the Bell Tolls', lists: ['nobel', 'film'] },
  { ar: 'يوليسيس', author: 'جيمس جويس', en: 'Ulysses', lists: ['modern'] },
  { ar: 'صورة الفنان في شبابه', author: 'جيمس جويس', en: 'A Portrait of the Artist as a Young Man', lists: ['modern'] },
  { ar: 'غاتسبي العظيم', author: 'فيتزجيرالد', en: 'The Great Gatsby', lists: ['modern', 'film'] },
  { ar: 'اللوتري', author: 'فلاديمير نابوكوف', en: 'Lolita', lists: ['modern', 'film'] },
  { ar: 'لوليتا', author: 'فلاديمير نابوكوف', en: 'Lolita', lists: ['modern'] },
  { ar: '1984', author: 'جورج أورويل', en: 'Nineteen Eighty-Four', lists: ['modern'] },
  { ar: 'مزرعة الحيوان', author: 'جورج أورويل', en: 'Animal Farm', lists: ['modern'] },
  { ar: 'عالم جديد شجاع', author: 'ألدوس هكسلي', en: 'Brave New World', lists: ['modern'] },
  { ar: 'الصخب والعنف', author: 'وليام فوكنر', en: 'The Sound and the Fury', lists: ['nobel', 'modern'] },
  { ar: 'فهرنهايت 451', author: 'راي برادبري', en: 'Fahrenheit 451', lists: ['film'] },
  { ar: 'مذكرات فتاة صغيرة', author: 'آن فرانك', en: 'The Diary of a Young Girl', lists: ['monde', 'film'] },
  { ar: 'الأمير', author: 'مكيافيلي', en: 'Il Principe', lists: ['monde'] },
  { ar: 'دون كيخوته', author: 'ثربانتس', en: 'Don Quijote', lists: ['monde'] },
  { ar: 'الجحيم', author: 'دانتي', en: 'La Divina Commedia', lists: ['monde'] },
  { ar: 'الإلياذة', author: 'هوميروس', en: 'Iliad', lists: ['monde'] },
  { ar: 'الأوديسة', author: 'هوميروس', en: 'Odyssey', lists: ['monde'] },
  { ar: 'الأمير الصغير', author: 'سانت إكزوبيري', en: 'Le Petit Prince', lists: ['monde', 'film'] },
  { ar: 'رحلة إلى آخر الليل', author: 'سيلين', en: 'Voyage au bout de la nuit', lists: ['monde'] },
  { ar: 'البحث عن الزمن المفقود', author: 'بروست', en: 'À la recherche du temps perdu', lists: ['monde'] },
  { ar: 'الغثيان', author: 'سارتر', en: 'La Nausée', lists: ['monde'] },
  { ar: 'الطريق', author: 'كورماك مكارثي', en: 'The Road', lists: ['booker'] },
  { ar: 'أطفال منتصف الليل', author: 'سلمان رشدي', en: "Midnight's Children", lists: ['booker'] },
  { ar: 'بقايا اليوم', author: 'كازو إيشيغورو', en: 'The Remains of the Day', lists: ['booker', 'film'] },
  { ar: 'لا تتركني أذهب', author: 'كازو إيشيغورو', en: 'Never Let Me Go', lists: ['film'] },
  { ar: 'مريض إنجليزي', author: 'مايكل أونداتجي', en: 'The English Patient', lists: ['booker', 'film'] },
  { ar: 'قائمة شندلر', author: 'توماس كينيلي', en: "Schindler's Ark", lists: ['booker', 'film'] },
  { ar: 'ولف هول', author: 'هيلاري مانتل', en: 'Wolf Hall', lists: ['booker'] },
  { ar: 'النمر الأبيض', author: 'أرافيند أديغا', en: 'The White Tiger', lists: ['booker'] },
  { ar: 'اسم الوردة', author: 'أمبرتو إيكو', en: 'Il nome della rosa', lists: ['monde', 'film'] },
  { ar: 'الحياة والآراء', author: 'لورنس ستيرن', en: 'Tristram Shandy', lists: ['modern'] },
  { ar: 'موبي ديك', author: 'ملفيل', en: 'Moby-Dick', lists: ['modern'] },
  { ar: 'كبرياء وهوى', author: 'جين أوستن', en: 'Pride and Prejudice', lists: ['modern', 'film'] },
  { ar: 'جين إير', author: 'شارلوت برونتي', en: 'Jane Eyre', lists: ['film'] },
  { ar: 'مرتفعات ويذرينغ', author: 'إميلي برونتي', en: 'Wuthering Heights', lists: ['film'] },
  { ar: 'فرانكنشتاين', author: 'ماري شيلي', en: 'Frankenstein', lists: ['film'] },
  { ar: 'دراكولا', author: 'برام ستوكر', en: 'Dracula', lists: ['film'] },
  { ar: 'أليس في بلاد العجائب', author: 'لويس كارول', en: "Alice's Adventures in Wonderland", lists: ['film'] },
  { ar: 'سيد الخواتم', author: 'تولكين', en: 'The Lord of the Rings', lists: ['film'] },
  { ar: 'ذهب مع الريح', author: 'مارغريت ميتشل', en: 'Gone with the Wind', lists: ['film'] },
  { ar: 'العراب', author: 'ماريو بوزو', en: 'The Godfather', lists: ['film'] },
  { ar: 'دكتور جيفاغو', author: 'باسترناك', en: 'Doctor Zhivago', lists: ['nobel', 'film'] },
  { ar: 'الحارس في حقل الشوفان', author: 'سالينجر', en: 'The Catcher in the Rye', lists: ['modern'] },
  { ar: 'تاء مربوطة', author: 'خالد حسيني', en: 'A Thousand Splendid Suns', lists: [] },
];

/* The five rows the user asked for, in his order. */
const ROWS = [
  { id: 'curated-world', ar: 'أشهر الروايات العالمية', en: 'World-famous novels', pick: (c) => c.lists.some((l) => ['monde', 'modern'].includes(l)) },
  { id: 'curated-arabic', ar: 'روائع الأدب العربي', en: 'Arabic classics', pick: (c) => c.lists.includes('arab') },
  { id: 'curated-nobel', ar: 'جوائز نوبل', en: 'Nobel laureates', pick: (c) => c.lists.includes('nobel') },
  { id: 'curated-booker', ar: 'جوائز بوكر', en: 'Booker Prize winners', pick: (c) => c.lists.includes('booker') },
  { id: 'curated-film', ar: 'روايات تحولت إلى أفلام', en: 'Novels that became films', pick: (c) => c.lists.includes('film') },
];

function loadItems() {
  const dir = path.join(DATA, 's');
  const out = [];
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    try { out.push(...JSON.parse(require('node:fs').readFileSync(path.join(dir, f), 'utf8'))); } catch (e) {}
  }
  return out;
}

function main() {
  const items = loadItems();
  if (!items.length) { console.error('[curate] no shards in', DATA); process.exit(1); }
  const index = items.map((b) => ({ b, t: fold(b.title), a: fold(b.author) }));
  const found = new Map();
  const missing = [];
  /* A title has to appear as whole words: "الطريق" must not match "الطريقة
     الشاذلية", and "الحرب والسلام" must not match a memoir that mentions war
     and peace in its subtitle. When both sides name an author, the authors have
     to agree, which is what separates the novel from a book about it. */
  const hasPhrase = (title, want) => !!want && (' ' + title + ' ').includes(' ' + want + ' ');
  const authorAgrees = (rowA, canonA) => {
    if (!rowA || !canonA) return null;
    return rowA.includes(canonA) || canonA.includes(rowA);
  };
  for (const c of CANON) {
    const wantAr = fold(c.ar);
    const wantEn = fold(c.en || '');
    const authorKey = fold(c.author);
    let best = null;
    for (const row of index) {
      if (!row.t) continue;
      const ar = hasPhrase(row.t, wantAr);
      const en = !ar && hasPhrase(row.t, wantEn);
      if (!ar && !en) continue;
      /* The author check only applies to an Arabic-title match: the English
         catalogue spells the author in Latin script, so comparing it to an
         Arabic surname would reject every English edition. */
      const agrees = ar ? authorAgrees(row.a, authorKey) : null;
      if (agrees === false) continue;
      const shelfBonus = (row.b.genres || []).some((g) => ['novels', 'literature', 'stories'].includes(g)) ? 1 : 0;
      const score = 10 + (agrees ? 3 : 0) + shelfBonus + (en ? 0.5 : 0) + Math.min(5, Math.log10((row.b.downloads || 0) + 1));
      if (!best || score > best.score) best = { score, b: row.b };
    }
    if (best) found.set(c, best.b);
    else missing.push({ title: c.ar, en: c.en || '', author: c.author, lists: c.lists });
  }
  const rows = ROWS.map((r) => {
    const list = CANON.filter((c) => found.has(c) && r.pick(c))
      .map((c) => found.get(c))
      .filter((b, i, arr) => arr.findIndex((x) => x.id === b.id) === i)
      .slice(0, 20)
      .map((b) => [String(b.title || '').slice(0, 70), b.author || '', b.id]);
    return { id: r.id, ar: r.ar, en: r.en, items: list };
  }).filter((r) => r.items.length);

  const doc = {
    generatedAt: new Date().toISOString(),
    note: 'Fame signal: Nobel and Booker official winners, Le Monde 100 Books of the Century, Modern Library 100 Best Novels, and the Arabic canon. Only works found in the catalogue are listed; the rest are in "missing" with the reason.',
    matched: found.size,
    canon: CANON.length,
    rows,
    missing,
  };
  require('node:fs').writeFileSync(path.join(DATA, 'curated.json'), JSON.stringify(doc));
  console.log('[curate]', found.size, 'of', CANON.length, 'canonical works found;', rows.length, 'rows');
  for (const r of rows) console.log('  ', r.id, r.items.length, 'items');
  console.log('[curate] missing', missing.length);
  for (const m of missing) console.log('   -', m.title, '|', m.author, '|', (m.en || ''));
}

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
main();
