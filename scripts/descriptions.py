#!/usr/bin/env python3
"""RSM4U — description enrichment.

For every catalogue record with no description, look the work up on Open
Library and in the item's own archive metadata, keep only a close match, and
store the text with the URL it came from. Nothing is written when nothing
matches: a blank description is honest, an invented one is not.

A match is close when the folded title is equal, or the Open Library title
starts with ours and the surname of the author agrees when both sides have one.

Output: data/descriptions.json
  { "<record id>": { "d": "text", "src": "url", "at": "2026-12-12" } }

Coverage is bounded per run (--limit) and resumable: records already decided are
in the file and are skipped, and a record with no match is remembered as such so
it is not looked up again.

Usage: python3 scripts/descriptions.py --root . [--limit 400] [--refresh]
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

UA = {'user-agent': 'RSM4U-catalogue-builder/2.0 (+https://darkcp0.github.io/rsm4u/)'}
MARKS = re.compile(r'[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]')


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


def fold(s):
    t = str(s or '')
    t = MARKS.sub('', t)
    t = re.sub('[\u0623\u0625\u0622\u0671]', '\u0627', t)
    t = t.replace('\u0649', '\u064a').replace('\u0626', '\u064a').replace('\u0624', '\u0648').replace('\u0629', '\u0647')
    t = re.sub(r'[^\w\u0600-\u06FF]+', ' ', t.lower(), flags=re.UNICODE)
    return re.sub(r'\s+', ' ', t).strip()


def get(url, timeout=15):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()


def clean_text(s, limit=600):
    if not s:
        return ''
    if isinstance(s, list):
        s = ' '.join(str(x) for x in s)
    t = re.sub(r'<[^>]+>', ' ', str(s))
    t = re.sub(r'\s+', ' ', t).strip()
    return t[:limit]


def close(title, other, author, other_author):
    a, b = fold(title), fold(other)
    if not a or not b:
        return False
    if a == b:
        ok = True
    elif b.startswith(a) and len(a) > 6:
        ok = True
    else:
        return False
    if not ok:
        return False
    if author and other_author:
        fa, fb = fold(author), fold(other_author)
        surname = re.split(r'[ ,;]', fa)[0]
        if len(surname) > 3 and surname not in fb and fb.split(' ')[0] not in fa:
            return False
    return True


def lookup(rec):
    title = rec.get('title') or ''
    author = rec.get('author') or ''
    # 1. the item's own archive metadata
    ident = rec.get('ident') or ''
    if ident:
        try:
            m = json.loads(get('https://archive.org/metadata/' + urllib.parse.quote(ident)))
            md = (m or {}).get('metadata') or {}
            d = clean_text(md.get('description'))
            if len(d) > 40:
                return {'d': d, 'src': 'https://archive.org/details/' + ident}
        except Exception:
            pass
    # 2. Open Library, title and author
    params = {'title': title, 'limit': '5', 'fields': 'key,title,author_name,first_sentence,subtitle'}
    if author and not re.search(r'[\u0600-\u06FF]', author):
        params['author'] = author
    try:
        d = json.loads(get('https://openlibrary.org/search.json?' + urllib.parse.urlencode(params)))
    except Exception:
        return None
    for doc in (d.get('docs') or []):
        oa = (doc.get('author_name') or [''])[0]
        if not close(title, doc.get('title', ''), author, oa):
            continue
        text = clean_text(doc.get('first_sentence'))
        if len(text) > 40 and doc.get('key'):
            return {'d': text, 'src': 'https://openlibrary.org' + doc['key']}
    # 3. the work page itself, which often carries a description
    try:
        u = 'https://openlibrary.org/search.json?' + urllib.parse.urlencode(
            {'title': title, 'limit': '1', 'fields': 'key,title,author_name'})
        d = json.loads(get(u))
        doc = (d.get('docs') or [None])[0]
        if doc and close(title, doc.get('title', ''), author, (doc.get('author_name') or [''])[0]):
            w = json.loads(get('https://openlibrary.org' + doc['key'] + '.json'))
            desc = w.get('description')
            if isinstance(desc, dict):
                desc = desc.get('value')
            text = clean_text(desc)
            if len(text) > 40:
                return {'d': text, 'src': 'https://openlibrary.org' + doc['key']}
    except Exception:
        pass
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default='.')
    ap.add_argument('--limit', type=int, default=400)
    ap.add_argument('--workers', type=int, default=8)
    ap.add_argument('--refresh', action='store_true')
    a = ap.parse_args()
    root = os.path.abspath(a.root)
    out_path = os.path.join(root, 'data', 'descriptions.json')
    store = load(out_path, {})
    items = []
    sdir = os.path.join(root, 'data', 's')
    for name in sorted(os.listdir(sdir)):
        if name.endswith('.json'):
            items.extend(load(os.path.join(sdir, name), []))
    todo = []
    for b in items:
        if b.get('desc') or b.get('description'):
            continue
        if not a.refresh and b['id'] in store:
            continue
        todo.append(b)
    todo = todo[:a.limit]

    def work(b):
        return b['id'], lookup(b)

    found = 0
    with ThreadPoolExecutor(max_workers=a.workers) as ex:
        for rid, v in ex.map(work, todo):
            if v:
                v['at'] = time.strftime('%Y-%m-%d')
                store[rid] = v
                found += 1
            else:
                store[rid] = {'d': '', 'src': '', 'at': time.strftime('%Y-%m-%d')}
            if len(store) % 100 == 0:
                save(out_path, store)
    save(out_path, store)
    have = sum(1 for v in store.values() if v.get('d'))
    print('[descriptions] looked at %d, found %d (%.0f%%), %d of %d records now carry a description'
          % (len(todo), found, 100.0 * found / max(1, len(todo)), have, len(items)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
