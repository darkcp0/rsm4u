/* RSM4U — catalogue data layer, shared by the site and the importer.

   The catalogue is far too big for one books.json: 100,000 items would be a
   25MB download on every visit. So it is stored as:
     data/manifest.json      shelves, counts, samples, newest and popular rows
     data/s/NNNN.json        shards of ~2,000 full records, loaded on demand
     data/q/<letter>.json    search index, one file per first letter
     data/idx/NN.json        identifier -> position in the catalogue

   This file holds the normalisation, the letter bucketing, the shard maths and
   the search scoring, so the importer writes exactly what the site reads.
   Same UMD shape as rights.js: a Node require() and a browser global. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RSMcat = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SHARD_SIZE = 2000;
  var IDX_BUCKETS = 64;
  var ARABIC = /[\u0600-\u06FF]/;
  /* Arabic diacritics, tatweel and the invisible direction marks. */
  var MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200c-\u200f\u202a-\u202e]/g;

  function str(s) { return String(s == null ? '' : s); }

  /* Folding used for search and for de-duplicating near-identical titles. */
  function norm(s) {
    var t = str(s).toLowerCase().replace(MARKS, '');
    t = t.replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627'); /* أ إ آ ٱ -> ا */
    t = t.replace(/\u0649/g, '\u064a');                     /* ى -> ي */
    t = t.replace(/\u0626/g, '\u064a');                     /* ئ -> ي */
    t = t.replace(/\u0624/g, '\u0648');                     /* ؤ -> و */
    t = t.replace(/\u0629/g, '\u0647');                     /* ة -> ه */
    /* Arabic-Indic and Extended Arabic-Indic digits become ASCII digits, so a
       query typed with ٠١٢٣ matches a title stored with 0123. */
    t = t.replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); });
    t = t.replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
    t = t.replace(/[^\p{L}\p{N}]+/gu, ' ');
    return t.replace(/\s+/g, ' ').trim();
  }

  /* "ال" is the Arabic definite article: a reader who searches "روايات" should
     still find "الروايات", so every title is filed under both spellings. */
  function stripAl(s) {
    var t = norm(s);
    return t.indexOf('\u0627\u0644') === 0 && t.length > 3 ? t.slice(2).trim() : t;
  }

  function searchFold(s) {
    return norm(s).split(' ').map(stripAl).filter(Boolean).join(' ');
  }

  /* One file per first letter; ASCII letters keep their own name, everything
     else becomes "u" plus its code point, so a path never needs escaping. */
  function bucket(s) {
    var t = norm(s);
    var ch = t.charAt(0);
    if (!ch) return '_';
    if (/[a-z0-9]/.test(ch)) return ch;
    return 'u' + ch.codePointAt(0).toString(16);
  }

  /* Every file a query needs: the first letter of each word, and the same word
     with a leading "ال" dropped. Capped, because each file is a real download. */
  function bucketsFor(q, max) {
    var t = norm(q);
    if (!t) return [];
    var out = [];
    var push = function (b) { if (b && b !== '_' && out.indexOf(b) < 0) out.push(b); };
    var words = t.split(' ');
    for (var i = 0; i < words.length && i < 3; i++) {
      push(bucket(words[i]));
      var bare = stripAl(words[i]);
      if (bare !== words[i]) push(bucket(bare));
    }
    return out.slice(0, max || 4);
  }

  /* Where an item lives: absolute index -> shard file and position. */
  function shardIndex(abs) { return Math.floor(abs / SHARD_SIZE); }
  function shardName(abs) { return 'data/s/' + pad(shardIndex(abs), 4) + '.json'; }
  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }

  function hashId(id) {
    var h = 0, s = str(id);
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return (h & 0x7fffffff) % IDX_BUCKETS;
  }
  function idxName(id) { return 'data/idx/' + pad(hashId(id), 2) + '.json'; }
  function qName(b) { return 'data/q/' + b + '.json'; }

  function coverUrl(id) {
    return 'https://archive.org/services/img/' + encodeURIComponent(str(id));
  }
  /* The item's own first page: sharp enough for the hero and the detail cover. */
  function pageZeroUrl(id) {
    return 'https://archive.org/download/' + encodeURIComponent(str(id)) + '/page/n0.jpg';
  }

  /* Search over one or more letter files. Entry shape, kept tiny on purpose:
     [title, author, identifier, readableFlag?] */
  function score(entry, needle, words) {
    var nt = searchFold(entry[0]), na = searchFold(entry[1]), aliases = searchFold(entry[12]);
    var all = nt + ' ' + na + ' ' + aliases;
    if (words.length > 1 && !words.every(function (w) { return all.indexOf(w) >= 0; })) return 0;
    var s = 0;
    if (nt === needle) s += 180;
    else if (nt.indexOf(needle) === 0) s += 100;
    else if ((' ' + nt).indexOf(' ' + needle) > 0) s += 70;
    else if (nt.indexOf(needle) > 0) s += 45;
    if (na.indexOf(needle) === 0) s += 60;
    else if (na.indexOf(needle) > 0) s += 35;
    if (aliases.indexOf(needle) === 0) s += 95;
    else if (aliases.indexOf(needle) > 0) s += 24;
    if (!s && words.length > 1) s = 18;
    if (s && entry[3] === 1) s += 3;
    return s;
  }

  function search(query, files) {
    var needle = searchFold(query);
    if (!needle) return [];
    var words = needle.split(' ').filter(function (w) { return w.length > 1; });
    var seen = Object.create(null);
    var out = [];
    for (var f = 0; f < files.length; f++) {
      var entries = files[f] || [];
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (!e || !e[2] || seen[e[2]]) continue;
        var s = score(e, needle, words);
        if (!s) continue;
        seen[e[2]] = 1;
        out.push({ e: e, s: s });
      }
    }
    out.sort(function (a, b) { return b.s - a.s; });
    return out.map(function (o) { return o.e; });
  }

  var SHOW_ENGLISH_BOOKS = false;
  function publicLanguage(b) { return SHOW_ENGLISH_BOOKS || !b || (b.lang !== 'en' && b.lang !== 'eng'); }

  /* One fixed order for the shelves, so the search index can carry a shelf as
     a single number and both the importer and the site decode it the same way. */
  var SHELF_ORDER = ['novels', 'stories', 'kids', 'religion', 'history', 'literature',
    'poetry', 'philosophy', 'selfdev', 'medicine', 'science', 'language', 'economy',
    'politics', 'cooking', 'travel', 'general', 'comics', 'en-all',
    'morocco-law', 'audio', 'aco'];
  function shelfCode(id) { var i = SHELF_ORDER.indexOf(String(id || '')); return i < 0 ? 99 : i; }
  function shelfFromCode(n) { return SHELF_ORDER[n] || ''; }

  return {
    SHELF_ORDER: SHELF_ORDER,
    SHOW_ENGLISH_BOOKS: SHOW_ENGLISH_BOOKS,
    publicLanguage: publicLanguage,
    shelfCode: shelfCode,
    shelfFromCode: shelfFromCode,
    SHARD_SIZE: SHARD_SIZE,
    IDX_BUCKETS: IDX_BUCKETS,
    ARABIC: ARABIC,
    norm: norm,
    searchFold: searchFold,
    stripAl: stripAl,
    bucket: bucket,
    bucketsFor: bucketsFor,
    shardIndex: shardIndex,
    shardName: shardName,
    hashId: hashId,
    idxName: idxName,
    qName: qName,
    coverUrl: coverUrl,
    pageZeroUrl: pageZeroUrl,
    search: search,
    score: score
  };
});
