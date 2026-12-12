#!/usr/bin/env python3
"""Harvest the classical narrative on Arabic Wikisource as readable texts.

The transcription there is GFDL, so every record carries the credit and the
licence with it: the source page, the author named on it, and a note that our copy
of that transcription is under the GNU Free Documentation Licence. The underlying
works are centuries out of copyright, which is a separate fact and is recorded as
such.

A work on Wikisource is one page plus a subpage per chapter or maqama, so this
walks the work page and its subpages, strips the wiki markup, and writes one text
file per work.

    python3 scripts/wikisource-harvest.py --root .
"""
import argparse
import json
import os
import re
import time
import urllib.parse
import urllib.request

API = 'https://ar.wikisource.org/w/api.php'
UA = {'User-Agent': 'rsm4u-catalogue/1.0 (rights verification)'}
WORKS = [
    ('كليلة ودمنة', 'ابن المقفع', 756, 'khalila-wa-dimna'),
    ('ألف ليلة وليلة', '', 0, 'alf-layla-wa-layla'),
    ('البخلاء', 'الجاحظ', 868, 'al-bukhala'),
    ('حي بن يقظان', 'ابن طفيل', 1185, 'hayy-ibn-yaqzan'),
    ('مقامات الحريري', 'القاسم الحريري', 1122, 'maqamat-al-hariri'),
    ('مقامات السيوطي', 'جلال الدين السيوطي', 1505, 'maqamat-al-suyuti'),
    ('مقامات بديع الزمان الهمذاني', 'بديع الزمان الهمذاني', 1008, 'maqamat-al-hamadhani'),
    ('الشاهنامة', 'الفردوسي', 1020, 'shahnameh'),
    ('الزير سالم', '', 0, 'al-zir-salim'),
]


def api(**p):
    p.setdefault('format', 'json')
    q = urllib.parse.urlencode(p)
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(API + '?' + q, headers=UA), timeout=40) as r:
                return json.loads(r.read().decode('utf-8', 'replace'))
        except Exception:
            time.sleep(1 + i)
    return {}


def subpages(title):
    """The work's own pages: the subpage prefix where it has one, and the work's
    category where the chapters are filed there instead (maqamat and كليلة ودمنة
    are filed by category, not by a prefix)."""
    out, cont = [], None
    while True:
        p = dict(action='query', list='allpages', apprefix=title + '/', aplimit='500')
        if cont:
            p['apcontinue'] = cont
        d = api(**p)
        out += [x['title'] for x in (d.get('query', {}) or {}).get('allpages', [])]
        cont = (d.get('continue') or {}).get('apcontinue')
        if not cont:
            break
    if not out:
        cont = None
        while True:
            p = dict(action='query', list='categorymembers', cmtitle='تصنيف:' + title,
                     cmlimit='500', cmnamespace='0')
            if cont:
                p['cmcontinue'] = cont
            d = api(**p)
            out += [x['title'] for x in (d.get('query', {}) or {}).get('categorymembers', [])]
            cont = (d.get('continue') or {}).get('cmcontinue')
            if not cont:
                break
    return out


def wikitext(titles):
    out = {}
    for i in range(0, len(titles), 20):
        d = api(action='query', prop='revisions', rvprop='content', rvslots='main',
                titles='|'.join(titles[i:i + 20]))
        for pg in ((d.get('query', {}) or {}).get('pages', {}) or {}).values():
            rev = (pg.get('revisions') or [{}])[0]
            out[pg.get('title')] = ((rev.get('slots') or {}).get('main') or {}).get('*', '') or ''
        time.sleep(0.3)
    # A batch can come back short when the API throttles; an empty page is retried
    # on its own rather than being recorded as a work with no text.
    for t in titles:
        if not out.get(t):
            d = api(action='query', prop='revisions', rvprop='content', rvslots='main', titles=t)
            for pg in ((d.get('query', {}) or {}).get('pages', {}) or {}).values():
                rev = (pg.get('revisions') or [{}])[0]
                out[t] = ((rev.get('slots') or {}).get('main') or {}).get('*', '') or ''
            time.sleep(0.4)
    return out


def plain(text):
    t = re.sub(r'<ref[^>]*>.*?</ref>', '', text, flags=re.S)
    t = re.sub(r'<[^>]+>', '', t)
    t = re.sub(r'\{\{[^{}]*\}\}', '', t)
    t = re.sub(r'\{\|[^|]*\|\}', '', t)
    t = re.sub(r'\[\[([^\]|]*\|)?([^\]]*)\]\]', r'\2', t)
    t = re.sub(r"'''''|'''|''", '', t)
    t = re.sub(r'^=+\s*(.*?)\s*=+\s*$', r'\1', t, flags=re.M)
    t = re.sub(r'^[*#:;]+\s*', '', t, flags=re.M)
    t = re.sub(r'\n{3,}', '\n\n', t)
    return t.strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default='.')
    ap.add_argument('--only', default='')
    a = ap.parse_args()
    data = os.path.join(a.root, 'data')
    outdir = os.path.join(data, 'wikisource')
    os.makedirs(outdir, exist_ok=True)
    storepath = os.path.join(data, 'wikisource.json')
    store, stats = [], {'works': 0, 'pages': 0, 'chars': 0, 'empty': 0}
    if os.path.exists(storepath):
        try:
            old = json.load(open(storepath, encoding='utf-8'))
            store = old.get('works', [])
        except Exception:
            store = []

    def save():
        json.dump({'generatedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
                   'stats': {'works': len(store),
                             'pages': sum(w.get('pages') or 0 for w in store),
                             'chars': sum(w.get('chars') or 0 for w in store)},
                   'works': store},
                  open(storepath + '.tmp', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        os.replace(storepath + '.tmp', storepath)
    works = [w for w in WORKS if not a.only or a.only in w[0]]
    for title, author, death, slug in works:
        pages = subpages(title)
        titles = [title] + pages
        texts = wikitext(titles)
        body = []
        for t in titles:
            raw = texts.get(t, '')
            if not raw.strip():
                continue
            body.append(plain(raw))
        joined = '\n\n'.join(b for b in body if b)
        if len(joined) < 2000:
            # A short fetch is a throttled response, not a work with no text: keep
            # whatever an earlier run already saved rather than overwriting it.
            have = next((w for w in store if w['id'] == 'ws:' + slug), None)
            stats['empty'] += 1
            print(f'[ws] {title}: fetch came back at {len(joined)} chars, '
                  f'{"keeping the saved text" if have else "skipped"}', flush=True)
            continue
        path = os.path.join(outdir, slug + '.txt')
        open(path, 'w', encoding='utf-8').write(joined)
        rel = f'data/wikisource/{slug}.txt'
        store = [w for w in store if w['id'] != 'ws:' + slug]
        store.append({
            'id': 'ws:' + slug,
            'title': title,
            'author': author,
            'authorDeath': death or None,
            'pages': len([t for t in titles if texts.get(t)]),
            'chars': len(joined),
            'file': rel,
            'sourceUrl': 'https://ar.wikisource.org/wiki/' + urllib.parse.quote(title.replace(' ', '_')),
            'licence': 'GFDL',
            'attribution': (f'النص من ويكي مصدر العربي، صفحة «{title}»، مرخَّص بموجب رخصة الوثائق الحرة (GFDL)؛ '
                            f'المؤلف: {author}' if author else
                            f'النص من ويكي مصدر العربي، صفحة «{title}»، مرخَّص بموجب رخصة الوثائق الحرة (GFDL)'),
        })
        save()
        stats['works'] += 1
        stats['pages'] += len([t for t in titles if texts.get(t)])
        stats['chars'] += len(joined)
        print(f'[ws] {title}: {len([t for t in titles if texts.get(t)])} pages, {len(joined)} chars', flush=True)
    save()
    print('[ws]', {'works': len(store), 'pages': sum(w.get('pages') or 0 for w in store),
                   'chars': sum(w.get('chars') or 0 for w in store)}, flush=True)


if __name__ == '__main__':
    main()
