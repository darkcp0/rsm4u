/* RSM4U — English / Arabic strings. Shared by the site, the reader and the admin page. */
(function () {
  'use strict';

  var DICT = {
    en: {
      'brand.tagline': 'Free books & novels',
      'nav.home': 'Home',
      'nav.browse': 'Browse',
      'browse.all': 'All',
      'browse.kids': 'For children',
      'browse.adults': 'For teens & adults',
      'nav.search': 'Search',
      'nav.english': 'English',
      'nav.comics': 'Comics',
      'nav.animation': 'Animation',
      'nav.audio': 'Audiobooks',
      'anim.title': 'Animation & cartoons',
      'anim.note': 'Public-domain cartoons and Creative Commons animation from the Internet Archive. Press a card to watch it here.',
      'theme.toggle': 'Light mode',
      'search.placeholder': 'Search any book or author',
      'search.label': 'Search books and authors',
      'search.clear': 'Clear search',
      'search.title': 'Search results',
      'search.for': 'Results for "{q}"',
      'search.count': '{n} books',
      'search.countOne': '1 book',
      'search.loading': 'Searching…',
      'search.none': 'No books found. Try another title, or an author name.',
      'search.local': 'In the library',
      'search.live': 'Live from Open Library',
      'search.liveNote': 'Results marked "Info only" are still in copyright, so RSM4U shows their cover and details and links you to Open Library; full text is only offered for public-domain books.',
      'search.error': 'The live search could not be reached. Showing what is already in the library.',
      'hero.featured': 'Featured today',
      'hero.read': 'Read now',
      'hero.details': 'More info',
      'hero.info': 'Details',
      'badge.read': 'Read free',
      'badge.info': 'Info only',
      'badge.mine': 'My book',
      'row.count': '{n} books',
      'mine.row': 'My library',
      'mine.note': 'On this device only',
      'mine.add': 'Add your books',
      'mine.addHint': 'PDF or EPUB',
      'detail.back': 'Back',
      'detail.read': 'Read online',
      'detail.epub': 'Download EPUB',
      'detail.txt': 'Plain text',
      'detail.gutenberg': 'Project Gutenberg page',
      'detail.ia': 'Internet Archive page',
      'detail.ol': 'Open Library page',
      'detail.borrow': 'Borrow on Open Library',
      'detail.info': 'Find this book',
      'detail.loading': 'Loading the description…',
      'detail.nodesc': 'No description is available for this book yet.',
      'detail.by': 'by',
      'detail.remove': 'Remove from my library',
      'detail.confirmRemove': 'Remove this book from your device?',
      'detail.mineNote': 'This file is stored in this browser only.',
      'avail.free': 'Read free in the browser',
      'avail.borrow': 'Free to borrow on Open Library',
      'avail.info': 'In copyright — details and cover only',
      'detail.metaOnly': 'This comic is still in copyright. RSM4U shows its cover and details and links to the Internet Archive page; it does not serve a full read here.',
      'footer.about': 'RSM4U is a free library of Arabic books: novels, stories, children books, religion, medicine, history and more, read page by page in the browser. Scans come from the Internet Archive.',
      'footer.sources': 'Source: Internet Archive',
      'footer.admin': 'Admin',
      'footer.top': 'Back to top',
      'reader.back': 'Back to the book',
      'reader.fontDown': 'Smaller text',
      'reader.fontUp': 'Bigger text',
      'reader.sepia': 'Sepia',
      'reader.full': 'Full screen',
      'reader.openTab': 'Open in a new tab',
      'reader.loading': 'Opening the book…',
      'reader.failed': 'This book could not be opened here.',
      'reader.failedHint': 'You can still open it directly:',
      'reader.epubLoading': 'Preparing the EPUB…',
      'reader.epubFailed': 'This EPUB could not be displayed here. You can download it and open it in any reader app.',
      'reader.download': 'Download the file',
      'reader.iaPage': 'Open this book on the Internet Archive',
      'reader.rights': 'This comic is still in copyright, so RSM4U does not serve a full read of it here. Its cover, details and the Internet Archive page are still available.',
      'admin.title': 'RSM4U admin',
      'admin.sub': 'Add books to your device, fix a public entry, check the daily additions.',
      'admin.tab.mine': 'My library',
      'admin.tab.overrides': 'Public catalogue',
      'admin.tab.daily': 'Daily additions',
      'admin.tab.help': 'Help',
      'admin.mine.title': 'My library (this device only)',
      'admin.mine.hint': 'Pick PDF or EPUB files from your device. They are stored in this browser only: never uploaded, never committed to the repository, and no other visitor can see them. The public catalogue stays public-domain only.',
      'admin.mine.hintAr': 'ملفاتك كتتسجل غير فهاد المتصفح: ما كتتعاودش ترفع، ما كتوصلش للمستودع، وحتى واحد ما كيشوفها. الكتالوغ العام كيبقى غير للكتب فالـ public domain.',
      'admin.mine.add': 'Choose files',
      'admin.mine.drop': 'Drop PDF or EPUB files here',
      'admin.mine.dropHint': 'or click to choose them from your device',
      'admin.mine.empty': 'No books on this device yet.',
      'admin.mine.remove': 'Remove',
      'admin.mine.open': 'Open',
      'admin.mine.added': 'Added {n} book(s) to this device.',
      'admin.mine.addedOne': 'Added 1 book to this device.',
      'admin.mine.removed': 'Removed from this device.',
      'admin.mine.bad': 'Only PDF and EPUB files can be added.',
      'admin.mine.tooBig': 'That file is very large ({size}). It stays on this device, but it may be slow to open.',
      'admin.mine.stored': '{n} book(s) on this device · {size}',
      'admin.ov.title': 'Public catalogue fixes',
      'admin.ov.hint': 'Change the title, description or cover of any public entry, or hide it. Saved as overrides.json in the repository, applied everywhere on the site. Needs a GitHub token with Contents: Read and write on this repository.',
      'admin.ov.search': 'Search the catalogue',
      'admin.ov.empty': 'Type a title or author above.',
      'admin.ov.save': 'Save override',
      'admin.ov.clear': 'Remove override',
      'admin.ov.hidden': 'Hidden from the site',
      'admin.ov.titleEn': 'Title',
      'admin.ov.titleAr': 'Title in Arabic (optional)',
      'admin.ov.desc': 'Description',
      'admin.ov.descAr': 'Description in Arabic (optional)',
      'admin.ov.cover': 'Cover image URL',
      'admin.ov.hide': 'Hide this entry from the site',
      'admin.ov.saved': 'Override saved.',
      'admin.ov.removed': 'Override removed.',
      'admin.ov.list': 'Current overrides',
      'admin.daily.title': 'Daily automatic additions',
      'admin.daily.hint': 'A GitHub Action runs every day and adds new public-domain books from the Internet Archive, plus popular titles from Open Library. Nothing to do here; this is the status.',
      'admin.daily.last': 'Last run',
      'admin.daily.books': 'Books in the catalogue',
      'admin.daily.added': 'Added in the last run',
      'admin.daily.runs': 'See the runs on GitHub',
      'admin.daily.never': 'The daily job has not run yet.',
      'admin.token.title': 'GitHub token (for catalogue fixes only)',
      'admin.token.hint': 'The token is kept in memory for this tab only: it disappears when you close or reload the page, so you paste it again next time. It is a write token and every project on darkcp0.github.io shares one origin, so it must never be saved.',
      'admin.token.label': 'Fine-grained token (github_pat_…)',
      'admin.token.connect': 'Connect',
      'admin.token.forget': 'Forget token',
      'admin.token.ok': 'Connected as {user}.',
      'admin.token.bad': 'GitHub refused this token: it needs Contents: Read and write on darkcp0/rsm4u.',
      'admin.token.steps': 'Create it at GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token. Repository access: only darkcp0/rsm4u. Permissions: Contents = Read and write. Nothing else. Never put it in the repository or share it in chat.',
      'admin.help.title': 'How this page works',
      'admin.help.body': 'My library is private to this browser. Public catalogue fixes are committed to the repository with your token, so every visitor sees them. The daily job keeps adding public-domain books on its own.',
      'admin.tokenNeeded': 'Connect a GitHub token first.',
      'admin.saving': 'Saving…',
      'common.loading': 'Loading…',
      'common.error': 'Something went wrong. Reload the page and try again.',
      'common.lang': 'Language',
      'home.title': 'Free books, open in your browser',
      'home.sub': 'Novels, stories, children\u2019s books, religion, history, philosophy and more. Read them page by page, no sign-up and no payment.',
      'home.searchPlaceholder': 'Search a title or an author',
      'home.searchBtn': 'Search',
      'home.statBooks': 'books and stories',
      'home.statShelves': 'shelves',
      'home.statFree': 'to read',
      'home.statFreeValue': 'Free',
      'home.shelves': 'Browse by shelf',
      'home.allShelves': 'All shelves',
      'home.shelfCount': '{n} books',
      'home.newest': 'Newest additions',
      'home.newestNote': 'Recently added to the catalogue',
      'home.popular': 'Most read',
      'home.popularNote': 'What people open most',
      'home.noData': 'The catalogue is being rebuilt. Reload in a few minutes.',
      'browse.more': 'More',
      'detail.pages': '{n} pages'
    },
    ar: {
      'brand.tagline': 'كتب وروايات مجانًا',
      'nav.home': 'الرئيسية',
      'nav.browse': 'تصفح',
      'browse.all': 'الكل',
      'browse.kids': 'للأطفال',
      'browse.adults': 'للناشئة والكبار',
      'nav.search': 'بحث',
      'nav.english': 'English',
      'nav.comics': 'قصص مصورة',
      'nav.animation': 'أنيميشن',
      'nav.audio': 'روايات مسموعة',
      'anim.title': 'أنيميشن ورسوم متحركة',
      'anim.note': 'رسوم متحركة فالـ public domain وأنيميشن برخصة Creative Commons من Internet Archive. كليكي على الكارطة باش تشوفو هنا.',
      'theme.toggle': 'الوضع النهاري',
      'search.placeholder': 'قلب على أي كتاب ولا مؤلف',
      'search.label': 'البحث في الكتب والمؤلفين',
      'search.clear': 'مسح البحث',
      'search.title': 'نتائج البحث',
      'search.for': 'نتائج البحث على "{q}"',
      'search.count': '{n} كتاب',
      'search.countOne': 'كتاب واحد',
      'search.loading': 'كنقلب…',
      'search.none': 'ما لقيت حتى كتاب. جرب عنوان آخر ولا اسم مؤلف.',
      'search.local': 'فالمكتبة',
      'search.live': 'مباشرة من Open Library',
      'search.liveNote': 'الكتب اللي مكتوب عليها "معلومات فقط" مازال فيها حقوق النشر، لهذا RSM4U كيبين الغلاف والتفاصيل وكيوجهك لـ Open Library؛ النص الكامل غير للكتب اللي فالـ public domain.',
      'search.error': 'ما قدرناش نوصلو للبحث المباشر. كنوريك اللي كاين فالمكتبة.',
      'hero.featured': 'مختار اليوم',
      'hero.read': 'قرا دابا',
      'hero.details': 'تفاصيل أكثر',
      'hero.info': 'التفاصيل',
      'badge.read': 'مجاني',
      'badge.info': 'معلومات فقط',
      'badge.mine': 'كتابي',
      'row.count': '{n} كتاب',
      'mine.row': 'مكتبتي',
      'mine.note': 'غير فالجهاز ديالك',
      'mine.add': 'زيد كتبك',
      'mine.addHint': 'PDF ولا EPUB',
      'detail.back': 'رجوع',
      'detail.read': 'قرا هنا',
      'detail.epub': 'تحميل EPUB',
      'detail.txt': 'نص عادي',
      'detail.gutenberg': 'صفحة غوتنبرغ',
      'detail.ia': 'صفحة Internet Archive',
      'detail.ol': 'صفحة Open Library',
      'detail.borrow': 'استعارة من Open Library',
      'detail.info': 'لقى هاد الكتاب',
      'detail.loading': 'كنجيب الوصف…',
      'detail.nodesc': 'مازال ما كاينش وصف لهاد الكتاب.',
      'detail.by': 'بقلم',
      'detail.remove': 'حيد من مكتبتي',
      'detail.confirmRemove': 'تحيد هاد الكتاب من الجهاز ديالك؟',
      'detail.mineNote': 'هاد الملف مسجل غير فهاد المتصفح.',
      'avail.free': 'اقرأه مجانًا فالمتصفح',
      'avail.borrow': 'مجاني للاستعارة على Open Library',
      'avail.info': 'فيه حقوق النشر — الغلاف والتفاصيل فقط',
      'detail.metaOnly': 'هاد الكوميك مازال فيه حقوق النشر. RSM4U كيبين الغلاف والتفاصيل والرابط ديال Internet Archive، ولكن ما كيعرضش القراية الكاملة هنا.',
      'footer.about': 'RSM4U مكتبة مجانية للكتب العربية: روايات وقصص وكتب أطفال ودين وطب وتاريخ وأكثر، تتقرا صفحة بصفحة فالمتصفح. النسخ المصورة من Internet Archive.',
      'footer.sources': 'المصدر: Internet Archive',
      'footer.admin': 'الأدمن',
      'footer.top': 'لفوق',
      'reader.back': 'رجوع للكتاب',
      'reader.fontDown': 'خط أصغر',
      'reader.fontUp': 'خط أكبر',
      'reader.sepia': 'سيبيا',
      'reader.full': 'شاشة كاملة',
      'reader.openTab': 'حل فتبويب جديد',
      'reader.loading': 'كنفتح الكتاب…',
      'reader.failed': 'ما قدرناش نفتحو هاد الكتاب هنا.',
      'reader.failedHint': 'ولكن تقدر تفتحو مباشرة:',
      'reader.epubLoading': 'كنوجد الـ EPUB…',
      'reader.epubFailed': 'ما قدرناش نعرضو هاد الـ EPUB هنا. تقدر تحملو وتفتحو فأي تطبيق قراءة.',
      'reader.download': 'تحميل الملف',
      'reader.iaPage': 'حل هاد الكتاب على Internet Archive',
      'reader.rights': 'هاد الكوميك مازال فيه حقوق النشر، لهذا RSM4U ما كيعرضش القراية الكاملة ديالو هنا. الغلاف والتفاصيل وصفحة Internet Archive مازالين متوفرين.',
      'admin.title': 'أدمن RSM4U',
      'admin.sub': 'زيد كتب فالجهاز ديالك، صلح شي كتاب عمومي، وشوف الإضافات اليومية.',
      'admin.tab.mine': 'مكتبتي',
      'admin.tab.overrides': 'الكتالوغ العام',
      'admin.tab.daily': 'الإضافات اليومية',
      'admin.tab.help': 'مساعدة',
      'admin.mine.title': 'مكتبتي (غير فالجهاز)',
      'admin.mine.hint': 'اختار ملفات PDF ولا EPUB من الجهاز. كتتسجل غير فهاد المتصفح: ما كتترفعش، ما كتوصلش للمستودع، وحتى زائر ما كيشوفها. الكتالوغ العام كيبقى غير للكتب اللي فالـ public domain.',
      'admin.mine.hintAr': 'الكتب اللي كتزيدها هنا كيبقاو غير عندك.',
      'admin.mine.add': 'اختار الملفات',
      'admin.mine.drop': 'دوز ملفات PDF ولا EPUB هنا',
      'admin.mine.dropHint': 'ولا كليكي باش تختارهم من الجهاز',
      'admin.mine.empty': 'مازال ما كاين حتى كتاب فهاد الجهاز.',
      'admin.mine.remove': 'حيد',
      'admin.mine.open': 'حل',
      'admin.mine.added': 'تزادو {n} كتب فهاد الجهاز.',
      'admin.mine.addedOne': 'تزاد كتاب واحد فهاد الجهاز.',
      'admin.mine.removed': 'تحيد من هاد الجهاز.',
      'admin.mine.bad': 'غير ملفات PDF و EPUB',
      'admin.mine.tooBig': 'هاد الملف كبير بزاف ({size}). غادي يبقى فالجهاز، ولكن يقدر ياخد وقت فاش يتحل.',
      'admin.mine.stored': '{n} كتاب فهاد الجهاز · {size}',
      'admin.ov.title': 'تعديل الكتالوغ العام',
      'admin.ov.hint': 'بدل الاسم، الوصف ولا البوستر ديال أي كتاب عمومي، ولا خبيه. كيتسجل فـ overrides.json فالمستودع وكيتطبق فكل بلاصة فالموقع. خاصك token ديال GitHub بصلاحية Contents: Read and write على هاد المستودع.',
      'admin.ov.search': 'قلب فالكتالوغ',
      'admin.ov.empty': 'كتب شي عنوان ولا مؤلف فوق.',
      'admin.ov.save': 'سجل التعديل',
      'admin.ov.clear': 'حيد التعديل',
      'admin.ov.hidden': 'مخبي من الموقع',
      'admin.ov.titleEn': 'الاسم',
      'admin.ov.titleAr': 'الاسم بالعربية (اختياري)',
      'admin.ov.desc': 'الوصف',
      'admin.ov.descAr': 'الوصف بالعربية (اختياري)',
      'admin.ov.cover': 'رابط صورة الغلاف',
      'admin.ov.hide': 'خبي هاد الكتاب من الموقع',
      'admin.ov.saved': 'تسجل التعديل.',
      'admin.ov.removed': 'تحيد التعديل.',
      'admin.ov.list': 'التعديلات الحالية',
      'admin.daily.title': 'الإضافات التلقائية اليومية',
      'admin.daily.hint': 'GitHub Action كيخدم كل نهار وكيزيد كتب جديدة من Internet Archive (public domain) وكتب مشهورة من Open Library. ما خاصك دير والو هنا؛ هادي غير الحالة.',
      'admin.daily.last': 'آخر تشغيل',
      'admin.daily.books': 'عدد الكتب فالكتالوغ',
      'admin.daily.added': 'تزادو فآخر تشغيل',
      'admin.daily.runs': 'شوف التشغيلات فGitHub',
      'admin.daily.never': 'المهمة اليومية مازال ما خدمتش.',
      'admin.token.title': 'توكن GitHub (غير لتعديلات الكتالوغ)',
      'admin.token.hint': 'التوكن كيبقى فالذاكرة غير فهاد التبويب: كيمشي فاش تسد ولا تعاود تحمل الصفحة، وغادي تلصقو من جديد فالمرة الجاية. هو توكن كتابة، وكل المشاريع على darkcp0.github.io كيتشاركو نفس الـ origin، لهذا ما خاصو يتسجل حتى فبلاصة.',
      'admin.token.label': 'Fine-grained token (github_pat_…)',
      'admin.token.connect': 'توصيل',
      'admin.token.forget': 'نسي التوكن',
      'admin.token.ok': 'متصل بحساب {user}.',
      'admin.token.bad': 'GitHub رفض هاد التوكن: خاصو Contents: Read and write على darkcp0/rsm4u.',
      'admin.token.steps': 'ديرو من GitHub ← Settings ← Developer settings ← Personal access tokens ← Fine-grained tokens ← Generate new token. Repository access: غير darkcp0/rsm4u. Permissions: Contents = Read and write. غير هادي. عمرك ما تحطو فالمستودع ولا تشاركو فالشات.',
      'admin.help.title': 'كيفاش كتخدم هاد الصفحة',
      'admin.help.body': 'مكتبتي خاصة بهاد المتصفح. تعديلات الكتالوغ العام كتتسجل فالمستودع بالتوكن ديالك، لهذا كل زائر كيشوفها. المهمة اليومية كتزيد كتب public domain بوحدها.',
      'admin.tokenNeeded': 'وصّل توكن GitHub الأول.',
      'admin.saving': 'كنسجل…',
      'common.loading': 'كنحمل…',
      'common.error': 'وقع شي مشكل. عاود حمل الصفحة وجرب.',
      'home.title': 'كتب مجانية، تتقرا كاملة فالمتصفح',
      'home.sub': 'روايات وقصص وكتب أطفال ودين وتاريخ وفلسفة... بلا تسجيل وبلا فلوس، صفحة بصفحة.',
      'home.searchPlaceholder': 'قلب على عنوان ولا مؤلف',
      'home.searchBtn': 'بحث',
      'home.statBooks': 'كتاب وقصة',
      'home.statShelves': 'قسم',
      'home.statFree': 'للقراءة',
      'home.statFreeValue': 'مجانًا',
      'home.shelves': 'تصفح حسب القسم',
      'home.allShelves': 'كل الأقسام',
      'home.shelfCount': '{n} كتاب',
      'home.newest': 'أحدث الإضافات',
      'home.newestNote': 'تزادو للكتالوغ قريبًا',
      'home.popular': 'الأكثر قراءة',
      'home.popularNote': 'اللي كيتقرا كثر',
      'home.noData': 'الكتالوغ كيتبنى دابا. عاود حمل الصفحة من بعد شي دقائق.',
      'browse.more': 'المزيد',
      'detail.pages': '{n} صفحة',
      'common.lang': 'اللغة'
    }
  };

  var LANG_KEY = 'rsm4u.lang';
  var lang = 'ar';

  function pick(v) {
    return v && String(v).toLowerCase().indexOf('ar') === 0 ? 'ar' : null;
  }

  function detect() {
    try {
      var fromUrl = new URLSearchParams(location.search).get('lang');
      var stored = localStorage.getItem(LANG_KEY);
      var nav = (navigator.languages && navigator.languages[0]) || navigator.language || '';
      return pick(fromUrl) || pick(stored) || pick(nav) || 'ar';
    } catch (e) { return 'ar'; }
  }

  function t(key, vars) {
    var table = DICT[lang] || DICT.en;
    var s = table[key];
    if (s === undefined) s = DICT.en[key];
    if (s === undefined) return key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return s;
  }

  function apply(root) {
    var scope = root || document;
    scope.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
    });
    scope.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
      el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
    });
    scope.querySelectorAll('[data-i18n-title]').forEach(function (el) {
      el.setAttribute('title', t(el.getAttribute('data-i18n-title')));
    });
  }

  function setLang(next, opts) {
    lang = next === 'ar' ? 'ar' : 'en';
    var el = document.documentElement;
    el.setAttribute('lang', lang);
    el.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    el.classList.toggle('is-rtl', lang === 'ar');
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) {}
    if (!opts || opts.apply !== false) apply(document);
    document.querySelectorAll('.lang-btn').forEach(function (b) {
      var on = b.getAttribute('data-lang') === lang;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    document.dispatchEvent(new CustomEvent('rsm4u:lang', { detail: { lang: lang } }));
  }

  lang = detect();

  window.RSMi18n = {
    t: t,
    apply: apply,
    setLang: setLang,
    getLang: function () { return lang; },
    /* localised field of a book: titleAr/descAr when Arabic is on */
    field: function (obj, base) {
      if (!obj) return '';
      if (lang === 'ar' && obj[base + 'Ar']) return obj[base + 'Ar'];
      return obj[base] || '';
    }
  };
})();
