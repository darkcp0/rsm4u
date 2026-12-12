/* RSM4U — shelf classification.

   Every catalogue item gets exactly one shelf, and the shelves are contiguous
   runs of the catalogue (see catalog.js), so a wrong verdict is visible to a
   reader on the shelf page: a Quran filed under روايات is the bug this module
   exists to stop.

   Why it is not one regex per category any more: the old rules matched
   substrings, so "برواية ورش عن نافع" (a Quran in the Warsh transmission)
   matched رواية and became a novel. Here the text is folded and split into
   words, and a word has to *be* the term, after only the article "ال" and the
   conjunction "و" are peeled off. "برواية" keeps its ب and therefore stays a
   Quran.

   Evidence, in order of strength: the title, the author (a known hadith
   scholar or physician is a strong signal), and the item's own subject
   metadata when the archive gave us any.

   Nothing here reads the network, so it is safe to run over the whole
   catalogue on every build: existing records are re-classified from their
   stored title and author, which is how a shelf fix reaches the 100,000 items
   already in the catalogue and not only the ones imported today.
*/

/* Arabic diacritics, tatweel, the invisible direction marks. Mirrors
   catalog.js so a term and a title are folded the same way. */
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200c-\u200f\u202a-\u202e]/g;

export function fold(s) {
  let t = String(s == null ? '' : s).toLowerCase().replace(MARKS, '');
  t = t.replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627'); /* أ إ آ ٱ -> ا */
  t = t.replace(/\u0649/g, '\u064a');                     /* ى -> ي */
  t = t.replace(/\u0626/g, '\u064a');                     /* ئ -> ي */
  t = t.replace(/\u0624/g, '\u0648');                     /* ؤ -> و */
  t = t.replace(/\u0629/g, '\u0647');                     /* ة -> ه */
  t = t.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  t = t.replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
  t = t.replace(/[^\p{L}\p{N}]+/gu, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

/* A word, plus the same word without a leading "و" or "ال": "والروايات" is
   "روايات". Nothing else is stripped, so "برواية" stays "برواية". */
function variants(word) {
  const out = new Set([word]);
  let w = word;
  for (let pass = 0; pass < 2; pass++) {
    if (w.length > 4 && w[0] === '\u0648') w = w.slice(1);
    if (w.length > 3 && w.startsWith('\u0627\u0644')) w = w.slice(2);
    if (w.length > 4 && w.startsWith('\u0644\u0644')) w = w.slice(2);
    out.add(w);
  }
  return out;
}

function words(text) {
  const t = fold(text);
  return t ? t.split(' ') : [];
}

/* Every folded form of a lexicon phrase, so a multi-word term matches the
   same way a single word does. */
function terms(list) {
  const out = new Set();
  for (const raw of list) {
    const f = fold(raw);
    if (!f) continue;
    for (const v of variants(f)) out.add(v);
  }
  return out;
}

/* weight: 3 = the word is the subject on its own (قرآن, تشريح),
   1 = it hints at the subject and needs company (شرح, رسالة). */
const LEX = {
  religion: terms([
    'قرآن', 'القرآن', 'قران', 'مصحف', 'المصحف', 'تفسير', 'حديث', 'الحديث', 'فقه', 'الفقه',
    'أصول الفقه', 'سيرة', 'السيرة النبوية', 'صلاة', 'الصلاة', 'توحيد', 'عقيدة', 'العقيدة',
    'فتوى', 'فتاوى', 'أذكار', 'إسلام', 'الإسلام', 'مسلم', 'البخاري', 'بخاري', 'صحيح مسلم',
    'سنن', 'السنن', 'مسند', 'الموطأ', 'موطأ', 'تجويد', 'التجويد', 'قراءات', 'القراءات',
    'دين', 'ديني', 'شريعة', 'الشريعة', 'دعاء', 'أدعية', 'زكاة', 'الزكاة', 'صيام', 'حج',
    'عمرة', 'رمضان', 'تصوف', 'التصوف', 'زهد', 'إمام', 'الإمام', 'خطبة', 'خطب', 'منبر',
    'بدعة', 'البدعة', 'سنة النبي', 'مولد', 'المولد النبوي', 'صحابة', 'الصحابة', 'آل البيت',
    'خلافة', 'الخلافة', 'إيمان', 'الإيمان', 'جنة', 'جهنم', 'توبة', 'استغفار', 'تكفير',
    'quran', 'koran', 'islam', 'islamic', 'hadith', 'fiqh', 'sunnah', 'tafsir', 'religion',
    'theology', 'prophet', 'mosque', 'prayer', 'ramadan', 'sharia',
    'شرح', 'حاشية', 'متن', 'رسالة', 'مختصر', 'تحفة', 'نزهة', 'الفوائد', 'فوائد',
    'مجموع', 'الجامع', 'السنية', 'الشرعية', 'الشرعي',
  ]),
  medicine: terms([
    'طب', 'الطب', 'طبي', 'طبية', 'صحة', 'الصحة', 'صحي', 'مرض', 'المرض', 'أمراض', 'الامراض',
    'دواء', 'أدوية', 'الادوية', 'تشريح', 'جراحة', 'تمريض', 'أعشاب', 'الاعشاب', 'علاج',
    'العلاج', 'تغذية', 'التغذية', 'مناعة', 'المناعة', 'وباء', 'أوبئة', 'لقاح', 'التلقيح',
    'تخدير', 'أشعة', 'تشخيص', 'مستشفى', 'صيدلة', 'الصيدلة', 'فيتامين', 'فيتامينات', 'سكري',
    'ضغط الدم', 'سرطان', 'السرطان', 'حمية', 'رجيم', 'حجامة', 'الطب النبوي', 'الطب العربي',
    'medicine', 'medical', 'health', 'surgery', 'anatomy', 'pharmacy', 'nursing', 'disease',
    'clinical', 'diagnosis', 'nutrition', 'therapy', 'physiology', 'pathology',
  ]),
  law: terms([
    'قانون', 'القانون', 'قانوني', 'مدونة', 'المدونة', 'تشريع', 'التشريع', 'تشريعي', 'قضاء',
    'القضاء', 'محكمة', 'محاكم', 'دستور', 'الدستور', 'ظهير', 'مرسوم', 'قرار وزاري',
    'الجريدة الرسمية', 'محاماة', 'المحاماة', 'قاضي', 'قضاة', 'جنائي', 'الجنائي', 'مدني',
    'تجاري', 'عقاري', 'التحفيظ العقاري', 'الشغل', 'الالتزامات', 'العقود', 'المسطرة',
    'التحكيم', 'اجتهاد قضائي', 'نقض', 'قرار قضائي', 'أحكام قضائية', 'فقه قضائي',
    'law', 'laws', 'legal', 'legislation', 'code', 'droit', 'juridique', 'jurisprudence',
    'tribunal', 'court', 'constitution', 'notaire', 'contrat', 'loi', 'arret', 'penal',
  ]),
  history: terms([
    'تاريخ', 'التاريخ', 'حضارة', 'الحضارة', 'دولة', 'الدولة', 'خلافة إسلامية', 'مماليك',
    'عثماني', 'العثمانيين', 'المرابطين', 'الموحدين', 'الأندلس', 'الاندلس', 'استعمار',
    'حرب', 'معركة', 'ثورة', 'سلالة', 'history', 'historical', 'empire', 'dynasty', 'war',
  ]),
  novels: terms(['رواية', 'روايات', 'الروايات', 'novel', 'novels', 'roman']),
  stories: terms(['قصة', 'قصص', 'حكاية', 'حكايات', 'مقامات', 'story', 'stories', 'tales']),
  poetry: terms(['شعر', 'الشعر', 'ديوان', 'الدواوين', 'قصيدة', 'قصائد', 'poetry', 'poems', 'poem']),
  literature: terms(['أدب', 'الادب', 'أدبية', 'نثر', 'بلاغة', 'نقد', 'literature', 'literary', 'essays']),
  philosophy: terms(['فلسفة', 'الفلسفة', 'فلسفي', 'فكر', 'منطق', 'المنطق', 'philosophy', 'logic', 'metaphysics']),
  selfdev: terms(['تنمية ذاتية', 'تطوير الذات', 'النجاح', 'السعادة', 'عادة', 'عادات', 'تحفيز', 'self help', 'selfhelp', 'motivation']),
  science: terms(['علوم', 'العلوم', 'علمي', 'فيزياء', 'كيمياء', 'رياضيات', 'فلك', 'أحياء', 'جيولوجيا', 'science', 'physics', 'chemistry', 'mathematics', 'astronomy', 'biology']),
  language: terms(['لغة', 'اللغة', 'نحو', 'صرف', 'معجم', 'قاموس', 'إملاء', 'بلاغة لغوية', 'dictionary', 'grammar', 'linguistics']),
  economy: terms(['اقتصاد', 'الاقتصاد', 'اقتصادي', 'مالية', 'المالية', 'تجارة', 'أعمال', 'محاسبة', 'بنوك', 'business', 'economy', 'economics', 'finance', 'accounting', 'marketing']),
  politics: terms(['سياسة', 'السياسة', 'سياسي', 'حكم', 'حكومة', 'انتخابات', 'أحزاب', 'politics', 'political', 'government', 'election']),
  cooking: terms(['طبخ', 'الطبخ', 'طعام', 'مطبخ', 'حلويات', 'وصفات', 'cooking', 'cookbook', 'recipes', 'cuisine']),
  travel: terms(['رحلات', 'رحلة', 'سفر', 'جغرافيا', 'خرائط', 'travel', 'geography', 'journey', 'atlas']),
  kids: terms(['أطفال', 'اطفال', 'طفل', 'حكايات أطفال', 'ناشئة', 'ناشئ', 'مدرسي', 'المدرسة', 'تلوين', 'children', 'juvenile', 'kids']),
};

/* A word has to be the term to count; these are the words that carry the
   subject on their own. Everything else in a lexicon is a hint. */
const STRONG = new Set(terms([
  'قرآن', 'مصحف', 'تفسير', 'حديث', 'فقه', 'فتاوى', 'فتوى', 'عقيدة', 'توحيد', 'تجويد',
  'طب', 'تشريح', 'جراحة', 'تمريض', 'صيدلة', 'أمراض', 'دواء', 'أدوية', 'تغذية', 'مناعة',
  'قانون', 'مدونة', 'تشريع', 'دستور', 'قضاء', 'محكمة', 'محاكم', 'ظهير', 'مرسوم',
  'رواية', 'روايات', 'ديوان', 'شعر', 'قصائد', 'فلسفة', 'اقتصاد', 'سياسة',
  'quran', 'islam', 'hadith', 'fiqh', 'medicine', 'surgery', 'anatomy', 'law', 'droit',
  'legislation', 'novel', 'novels', 'poetry', 'philosophy', 'economics',
]));

/* Classical authors: the author of صحيح ابن خزيمة is a hadith scholar even
   when the title is only a name. Folded once at load. */
const AUTHORS = {
  religion: terms([
    'البخاري', 'مسلم', 'ابن ماجه', 'أبو داود', 'الترمذي', 'النسائي', 'ابن حبان',
    'ابن أبي حاتم', 'الذهبي', 'ابن كثير', 'السيوطي', 'ابن حجر', 'النووي', 'ابن تيمية',
    'ابن القيم', 'الشوكاني', 'الصنعاني', 'ابن عبد البر', 'البيهقي', 'الطبري', 'القرطبي',
    'ابن الجوزي', 'الغزالي', 'الرازي', 'ابن خزيمة', 'الدارمي', 'مالك', 'الشافعي',
    'أحمد بن حنبل', 'أبو حنيفة', 'ابن عثيمين', 'ابن باز', 'الألباني', 'الشعراني',
    'ابن عربي', 'الجنيد', 'القشيري', 'ابن رجب', 'ابن قدامة', 'الماوردي', 'ابن حزم',
    'محمد بن سعيد رسلان', 'ابن أبي العز', 'الآجري', 'اللالكائي', 'ابن بطة',
  ]),
  medicine: terms([
    'ابن سينا', 'الرازي', 'ابن النفيس', 'داود الأنطاكي', 'ابن البيطار', 'جابر بن حيان',
    'ابن زهر', 'الزهراوي', 'ابن رشد', 'حنين بن إسحاق', 'ابن جلجل',
  ]),
};

/* Moroccan-law detection needs the country, not only the subject: "القانون في
   الطب" is Avicenna's medical canon, not legislation. */
const MOROCCO = terms([
  'المغرب', 'المغربي', 'المغربية', 'مغربي', 'مغربية', 'maroc', 'marocain', 'marocaine',
  'marocains', 'marocaines', 'morocco', 'moroccan', 'maghreb', 'maghrib',
]);

const CAT_IDS = ['religion', 'medicine', 'law', 'history', 'novels', 'stories', 'poetry',
  'literature', 'philosophy', 'selfdev', 'science', 'language', 'economy', 'politics',
  'cooking', 'travel', 'kids'];

function hits(wordList, set) {
  let n = 0;
  for (const w of wordList) {
    for (const v of variants(w)) {
      if (set.has(v)) { n++; break; }
    }
  }
  return n;
}

/* Title words, subject words and author words are kept apart: a subject tag is
   weaker evidence than a title, and an author is a different kind of claim. */
export function classify(item) {
  const title = words(item && item.title);
  const subject = words(item && (item.sub || item.subjects || item.subject || ''));
  const author = words(item && item.author);
  const all = title.concat(subject);
  const scores = {};
  for (const id of CAT_IDS) {
    const lex = LEX[id];
    if (!lex) continue;
    let s = 0;
    for (const w of title) for (const v of variants(w)) if (lex.has(v)) { s += STRONG.has(v) ? 6 : 3; break; }
    for (const w of subject) for (const v of variants(w)) if (lex.has(v)) { s += STRONG.has(v) ? 4 : 2; break; }
    if (s) scores[id] = s;
  }
  for (const id of ['religion', 'medicine']) {
    const a = AUTHORS[id];
    if (a && hits(author, a)) scores[id] = (scores[id] || 0) + 5;
  }
  /* Moroccan law: legislation vocabulary and the country in the same item, or
     an explicit flag from the curated list. */
  const lawScore = scores.law || 0;
  const isMorocco = hits(all.concat(author), MOROCCO) > 0;
  const law = item && item.law === true
    ? true
    : lawScore > 0 && isMorocco;

  const genres = Object.keys(scores)
    .filter((id) => id !== 'law' && id !== 'kids')
    .filter((id) => scores[id] >= 3)
    .sort((a, b) => scores[b] - scores[a] || CAT_IDS.indexOf(a) - CAT_IDS.indexOf(b));

  return {
    genres,
    kids: !!(scores.kids && scores.kids >= 3),
    law,
    scores,
  };
}
