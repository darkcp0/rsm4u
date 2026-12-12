#!/usr/bin/env python3
"""RSM4U — real cover art for the curated rows, from Open Library.

The Gutenberg items behind the legends row have no cover of their own: the
archive returns a plain text card for them, the cover gate measures it as blank,
and the site would draw a typographic card in the first six slots of the row the
user looks at first. Open Library has the actual cover art, keyed by OLID or
ISBN, so the build fetches it once, hosts it under data/covers like every other
cover this repo serves, and measures it with the same gate.

What it does:
  - takes the records in the curated rows (data/curated.json) whose cover is
    blank or missing and whose title is in Latin script,
  - looks the work up on Open Library by title and author,
  - downloads the cover, saves it as data/covers/ol-<record id>.jpg,
  - measures it: near-uniform art is deleted rather than hosted,
  - writes data/ol-covers.json: record id -> site path, or {"s": "none"} when
    Open Library has nothing usable.

The cache means a work is looked up once. --refresh re-checks everything.

Usage: python3 scripts/olcovers.py --root . [--refresh] [--limit 200]
"""
import argparse
import io
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

UA = {'user-agent': 'RSM4U-catalogue-builder/2.0 (+https://darkcp0.github.io/rsm4u/)'}
NEAR_WHITE, NEAR_BLACK, MIN_STD = 0.82, 0.82, 6.0
ARABIC = re.compile(r'[\u0600-\u06FF]')


def load(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return default


def save(path, obj):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False)
    os.replace(tmp, path)


def get(url, timeout=20):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()


def measure(data):
    from PIL import Image
    im = Image.open(io.BytesIO(data)).convert('L').resize((96, 96))
    px = list(im.getdata())
    n = len(px) or 1
    white = sum(1 for v in px if v >= 235) / n
    black = sum(1 for v in px if v <= 20) / n
    mean = sum(px) / n
    std = (sum((v - mean) ** 2 for v in px) / n) ** 0.5
    return white, black, std


def usable(data):
    try:
        white, black, std = measure(data)
    except Exception:
        return False
    return not (white > NEAR_WHITE or black > NEAR_BLACK or std < MIN_STD)


def records_by_id(root):
    out = {}
    sdir = os.path.join(root, 'data', 's')
    if not os.path.isdir(sdir):
        return out
    for name in sorted(os.listdir(sdir)):
        if not name.endswith('.json'):
            continue
        for b in load(os.path.join(sdir, name), []):
            out[b.get('id')] = b
    return out


def wanted_ids(root):
    """The ids the curated rows show, in row order, deduplicated."""
    cur = load(os.path.join(root, 'data', 'curated.json'), {})
    ids = []
    for row in cur.get('rows', []):
        for item in row.get('items', []):
            if len(item) > 2 and item[2] not in ids:
                ids.append(item[2])
    return ids


def lookup(rec):
    title = (rec.get('title') or '').strip()
    author = (rec.get('author') or '').strip()
    if not title:
        return None, 'no-title'
    # Arabic titles are looked up too: Open Library has Arabic editions, and the
    # cover gate rejects anything that is not real art.
    # "Tolstoy, Leo Nikolaevich, 1828-1910" -> "Tolstoy"
    author_key = re.split(r'[,;(]', author)[0].strip() if author else ''
    params = {'title': title, 'limit': '5', 'fields': 'key,title,author_name,cover_i,first_publish_year'}
    # The author on an Arabic record is Arabic while the title here is English;
    # sending that pair to Open Library matches nothing.
    if author_key and not ARABIC.search(author_key):
        params['author'] = author_key
    try:
        d = json.loads(get('https://openlibrary.org/search.json?' + urllib.parse.urlencode(params)))
    except Exception as e:
        return None, 'search-failed'
    docs = [x for x in (d.get('docs') or []) if x.get('cover_i')]
    if not docs and 'author' in params:
        # Second try without the author, in case the spelling differs.
        params.pop('author')
        try:
            d = json.loads(get('https://openlibrary.org/search.json?' + urllib.parse.urlencode(params)))
            docs = [x for x in (d.get('docs') or []) if x.get('cover_i')]
        except Exception:
            pass
    if not docs:
        return None, 'no-cover-on-record'
    # Prefer the edition whose title is closest to ours.
    want = re.sub(r'[^a-z0-9 ]', '', title.lower())
    docs.sort(key=lambda x: (0 if re.sub(r'[^a-z0-9 ]', '', str(x.get('title', '')).lower()).startswith(want) else 1,
                             len(str(x.get('title', '')))))
    for doc in docs[:3]:
        cid = doc['cover_i']
        try:
            data = get('https://covers.openlibrary.org/b/id/%d-L.jpg' % cid)
        except Exception:
            continue
        if len(data) < 2000 or not usable(data):
            continue
        return data, 'cover_i %d' % cid
    return None, 'no-usable-cover'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default='.')
    ap.add_argument('--refresh', action='store_true')
    ap.add_argument('--limit', type=int, default=200)
    ap.add_argument('--workers', type=int, default=6)
    a = ap.parse_args()
    root = os.path.abspath(a.root)
    cache_path = os.path.join(root, 'data', 'ol-covers.json')
    cache = load(cache_path, {})
    recs = records_by_id(root)
    ids = wanted_ids(root)
    covers_dir = os.path.join(root, 'data', 'covers')
    os.makedirs(covers_dir, exist_ok=True)

    todo = []
    for i in ids:
        if i in cache and not a.refresh:
            continue
        rec = recs.get(i)
        if not rec:
            continue
        if rec.get('cover') and not rec.get('blank'):
            continue          # already has a cover of its own
        todo.append(rec)
    todo = todo[:a.limit]

    def work(rec):
        data, why = lookup(rec)
        return rec['id'], data, why

    added = 0
    with ThreadPoolExecutor(max_workers=a.workers) as ex:
        for rid, data, why in ex.map(work, todo):
            if not data:
                cache[rid] = {'s': 'none', 'why': why, 'at': time.strftime('%Y-%m-%d')}
                continue
            name = 'ol-%s.jpg' % re.sub(r'[^A-Za-z0-9_-]+', '-', rid)[:60]
            with open(os.path.join(covers_dir, name), 'wb') as f:
                f.write(data)
            cache[rid] = {'s': 'ok', 'cover': 'data/covers/' + name, 'why': why, 'at': time.strftime('%Y-%m-%d')}
            added += 1
    save(cache_path, cache)
    ok = sum(1 for v in cache.values() if v.get('s') == 'ok')
    none = sum(1 for v in cache.values() if v.get('s') == 'none')
    print('[olcovers] looked at %d, added %d this run; %d with a cover, %d without'
          % (len(todo), added, ok, none))
    for rid, v in cache.items():
        if v.get('s') == 'none':
            print('   no cover:', rid, '-', v.get('why'))
    return 0


if __name__ == '__main__':
    sys.exit(main())
