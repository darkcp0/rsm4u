/* RSM4U rights gate for comics.

   A comic keeps the in-page reader only when the item's own Internet Archive
   metadata carries public-domain or Creative Commons licence evidence, and the
   item is not from a publisher or a series we refuse outright. Everything else
   is metadata-only: cover, title, description and a link to the archive item.

   The gate fails closed. `allowsReader` reads only the stored verdict, so a
   comic with no evidence record (an older catalogue, or a hand-edited one) is
   metadata-only. `classify` re-derives the verdict from live item metadata.

   Being readable on archive.org is not licence evidence: plenty of items there
   are uploads of in-copyright scans.
*/
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RSMrights = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* Publishers whose comics are in copyright. Matched against the publisher,
     creator, title, subject and collection text of the item. */
  var PUBLISHERS = [
    'image comics', 'marvel', 'dc comics', 'dc entertainment', 'vertigo', 'wildstorm',
    'dark horse', 'idw', 'boom studios', 'boom! studios', 'dynamite entertainment',
    'valiant', 'oni press', 'titan comics', 'archie comic', 'archie comics',
    'fantagraphics', 'scholastic', 'graphix', 'viz media', 'kodansha', 'shueisha',
    'shogakukan', 'yen press', 'seven seas', 'tokyopop', 'del rey', 'square enix',
    'kadokawa', 'hakusensha', 'akita shoten', 'futabasha', 'egmont', 'hachette',
    'moulinsart', 'dupuis', 'dargaud', 'casterman', 'le lombard', 'glenat',
    'panini', 'norma editorial', 'abrams', 'pantheon', 'drawn & quarterly',
    'first second', 'heavy metal', 'gold key', 'harvey comics', 'charlton comics',
    'dell comics', 'king features', 'udon entertainment', 'deagostini', 'bandai'
  ];

  /* Well-known in-copyright series. A licence claim in the metadata does not
     override these: the same uploader sets "public domain mark" on Marvel,
     DC and manga scans that are plainly still sold. */
  var SERIES = [
    'invincible', 'the walking dead', 'x-men', 'avengers', 'spider-man',
    'spiderman', 'batman', 'superman', 'justice league', 'watchmen', 'hellboy',
    'sin city', 'naruto', 'one piece', 'bleach', 'dragon ball', 'attack on titan',
    'my hero academia', 'death note', 'sailor moon', 'berserk',
    'fullmetal alchemist', 'demon slayer', 'jujutsu kaisen', 'chainsaw man',
    'tokyo ghoul', 'one punch man', 'scott pilgrim', 'persepolis', 'asterix',
    'tintin', 'lucky luke', 'cerebus', 'peanuts', 'garfield', 'calvin and hobbes',
    'the sandman', 'fables', 'preacher', 'transmetropolitan', 'judge dredd',
    'transformers', 'g.i. joe', 'teenage mutant ninja turtles',
    'sonic the hedgehog', 'maus', 'fun home', 'the handmaid', 'spawn',
    'the killing joke', 'dark knight', 'captain america', 'daredevil',
    'fantastic four', 'amazing fantasy', 'action comics', 'detective comics',
    'conan the barbarian', 'turok', 'incredible hulk', 'iron man',
    'amazing spider-man', 'spectacular spider-man', 'ultimate spider-man',
    'jojo', "jojo's bizarre", 'mushoku tensei', 'sword art online', 're:zero',
    'rezero', 'no game no life', 'high school dxd', 'evangelion', 'akira',
    'blame!', 'oyasumi punpun', 'battle angel alita', 'barefoot gen', 'astro boy',
    'fairy tail', 'homunculus', 'prison school', 'sun-ken rock', 'kamisama kiss',
    'higurashi', 'goblin slayer', 'date a live', 'danganronpa', 'monogatari',
    'battle royale', 'toaru', 'arifureta', 'ascendance of a bookworm',
    'kimi no na wa', 'apothecary', 'yotsubato', 'dungeon ni deai',
    'ore no imouto', 'hataraku maou', 'bungou stray dogs', 'vinland saga',
    'monstress', 'lumberjanes', 'amulet', 'big nate', 'diary of a wimpy kid',
    'captain underpants', 'dog man', 'gravity falls', 'five nights at freddy',
    'fazbear frights', 'the umbrella academy', 'y: the last man',
    'kajko i kokosz', 'the bellybuttons', 'les nombrils', 'el eternauta',
    'condorito', 'popeye', 'spy vs spy', 'the spirit', 'heavy metal',
    'space odyssey', 'arthur c clarke', 'arthur c. clarke'
  ];

  /* Items whose licence field is contradicted by the work itself: a scan of a
     comic that is still sold, or an aggregator's blanket licence over other
     people's comics. Checked by identifier, with the reason kept here so the
     decision can be reviewed. */
  var ITEMS = {
    'marvel-comics-1939-1949_202204': 'Marvel comics 1939-1949; licence claim is not a rights-holder grant',
    'fables-vol.-22-150-farewell-2015-digital-tpb-nahga-empire': 'Fables (DC/Vertigo); creator public-domain claim is disputed by the publisher',
    'OyasumiPunpunVolumen05': 'Oyasumi Punpun (Shogakukan manga); public-domain mark on a comic still in print',
    'KajkoIKokoszSzkolaLatania1975': 'Kajko i Kokosz (Egmont); public-domain mark on a comic still in print',
    'SpaceOdyssey_819': 'Arthur C Clarke novels; CC0 claim is not a rights-holder grant',
    'bellybuttons-1': 'The Bellybuttons (Dupuis); uploader licence claim on a licensed translation',
    'GraphicHorror': 'Aggregator compilation of third-party horror comics; blanket licence claim',
    'CreepyStories': 'Aggregator compilation of third-party comics; blanket licence claim',
    'HorrorComics': 'Aggregator compilation of third-party comics; blanket licence claim',
    'LovecraftNecro': 'Aggregator compilation; blanket licence claim cannot be traced to a rights holder'
  };

  function str(v) {
    if (v == null) return '';
    if (Array.isArray(v)) return v.join(' ');
    return String(v);
  }
  function lower(v) { return str(v).toLowerCase(); }

  /* Everything the item says about itself, for the publisher/series match. */
  function itemText(book, md) {
    return lower([
      book && book.title, book && book.author,
      md.title, md.creator, md.publisher, md.description, md.subject,
      md.collection, md.collection_added
    ].join(' '));
  }

  function matchIn(list, hay) {
    for (var i = 0; i < list.length; i++) {
      var needle = list[i];
      var at = hay.indexOf(needle);
      if (at < 0) continue;
      /* Word boundaries, so "marvel" does not fire inside "marvellous". */
      var before = at === 0 ? ' ' : hay.charAt(at - 1);
      var after = hay.charAt(at + needle.length) || ' ';
      if (/[a-z0-9]/.test(before) || /[a-z0-9]/.test(after)) continue;
      return needle;
    }
    return null;
  }

  /* The publisher or series refusal, independent of any licence claim. */
  function blockReason(book, md) {
    var hay = itemText(book || {}, md || {});
    var pub = matchIn(PUBLISHERS, hay);
    if (pub) return 'publisher: ' + pub;
    var series = matchIn(SERIES, hay);
    if (series) return 'series: ' + series;
    var id = String((book && (book.ident || book.id)) || (md && md.identifier) || '');
    if (ITEMS[id]) return 'item: ' + ITEMS[id];
    return null;
  }

  /* Public-domain or Creative Commons evidence carried by the item itself.
     Only fields that state a licence or a rights determination count; a
     collection name like "comics" or "folkscanomy" says nothing. */
  function licence(meta) {
    var md = meta && meta.metadata ? meta.metadata : (meta || {});
    var licUrl = lower(md.licenseurl);
    if (/creativecommons\.org\/publicdomain\//.test(licUrl)) {
      return { status: 'pd', evidence: 'licenseurl=' + licUrl.slice(0, 120) };
    }
    if (/creativecommons\.org\/licenses\//.test(licUrl)) {
      return { status: 'cc', evidence: 'licenseurl=' + licUrl.slice(0, 120) };
    }
    var rights = lower([md.rights, md.license, md.usageterms, md.usage].filter(Boolean).join(' '));
    if (/public domain|publicdomain|cc0|creative commons|no known copyright/.test(rights)) {
      return { status: 'pd', evidence: 'rights=' + rights.slice(0, 120) };
    }
    var pcs = lower(md['possible-copyright-status']).replace(/\s+/g, '_');
    if (pcs === 'not_in_copyright' || pcs === 'pd') {
      return { status: 'pd', evidence: 'possible-copyright-status=' + pcs };
    }
    var coll = (Array.isArray(md.collection) ? md.collection : [md.collection]).map(lower);
    for (var i = 0; i < coll.length; i++) {
      if (coll[i] === 'publicdomain') {
        return { status: 'pd', evidence: 'collection=publicdomain' };
      }
    }
    return null;
  }

  /* Verdict for one comic, from the item's live metadata.
     meta is the /metadata/<ident> body (or a bare metadata object). */
  function classify(book, meta) {
    var md = meta && meta.metadata ? meta.metadata : (meta || {});
    var blocked = blockReason(book, md);
    if (blocked) {
      return { status: 'blocked', readable: false, evidence: '', reason: blocked };
    }
    var lic = licence(meta);
    if (lic) {
      return { status: lic.status, readable: true, evidence: lic.evidence, reason: '' };
    }
    return {
      status: 'none',
      readable: false,
      evidence: '',
      reason: 'no public-domain or Creative Commons licence in the item metadata'
    };
  }

  /* Known copyrighted Arabic titles and authors with no grant in this catalogue.
     Keep this small, explicit stop-list consistent across rendered and direct routes. */
  function knownTextBlock(book) {
    if (!book) return false;
    var id = String(book.ident || book.id || '');
    if (id === 'aliadnanzoom_2345555432') return true;
    var name = [book.title, book.author].join(' ').normalize('NFKC').toLowerCase()
      .replace(/[\u0640\u064b-\u065f\u0670]/g, '').replace(/[أإآٱ]/g, 'ا');
    return /نجيب\s+محفوظ|nagui[bp]\s+ma(?:h|ḥ)fou[zẓ]|ارض\s+زيكولا|(?:^|[\s،:()])هيبتا(?:$|[\s،:()])|الفيل\s+الازرق|سلسلة\s+روايات\s+رجل\s+المستحيل|ما\s+وراء\s+الطبيعة/.test(name);
  }

  /* Runtime gate. Comics only: the book shelves keep their current behaviour.
     Fail closed: anything without a stored pd/cc verdict is metadata-only. */
  function allowsReader(book) {
    if (!book || knownTextBlock(book)) return false;
    /* Metadata-only by design: an official text or a linked work we do not host
       has no page scans on the archive, so the reader would show an empty
       panel. It keeps its cover, its description and its link out. */
    if (book.metaOnly === true) return false;
    if (book.src && book.src !== 'ia' && book.src !== 'g' && (book.src !== 'aco' || !(book.iiif && book.iiif.n > 0) && book.iiifVerified !== true)) return false;
    var r = book.rights;
    if (!r || typeof r !== 'object') return false;
    if (['pd', 'cc'].indexOf(r.status) < 0 && (book.comic || r.status !== 'licensed')) return false;
    if (typeof r.evidence !== 'string' || !r.evidence.trim()) return false;
    return book.readable === true;
  }

  function isMetadataOnly(book) {
    return !!(book && book.comic && !allowsReader(book));
  }

  return {
    PUBLISHERS: PUBLISHERS,
    SERIES: SERIES,
    ITEMS: ITEMS,
    classify: classify,
    licence: licence,
    blockReason: blockReason,
    allowsReader: allowsReader,
    knownTextBlock: knownTextBlock,
    isMetadataOnly: isMetadataOnly
  };
});
