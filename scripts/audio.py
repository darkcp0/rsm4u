#!/usr/bin/env python3
"""Harvest public-domain audiobooks from the Internet Archive.

LibriVox recordings are all public domain, and the archive also carries other
open audio. For each item we keep what a player needs: the tracks with a direct
file URL, the duration of each track, and the total. Nothing is stored that the
site cannot actually play.

The URL has to be the storage node the archive's metadata names, not the
/download/ path: /download/ answers with a 302 to another host, and a browser
playing a range request through that redirect is what breaks. The node URL
answers 200 with Access-Control-Allow-Origin: * (verified), so it plays from the
site directly. The identifier and file name are kept beside it so a URL can be
rebuilt if the archive moves the item to another node.

Resumable: every item it has decided is in the store, so a run that stops early
loses nothing. --limit caps the items it looks up in one run.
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

IA = 'https://archive.org'
UA = 'rsm4u-catalogue/1.0 (catalogue builder)'

# One recording per book: prefer the 64 kbps files, which are smaller and
# consistent, then the VBR originals. Both play in a browser.
FORMAT_RANK = {'64Kbps MP3': 0, 'VBR MP3': 1, '128Kbps MP3': 2, 'MP3': 3}

LANG_NAMES = {'ara': 'ar', 'eng': 'en', 'fre': 'fr', 'fra': 'fr', 'ger': 'de', 'deu': 'de',
              'spa': 'es', 'ita': 'it', 'rus': 'ru', 'por': 'pt', 'dut': 'nl', 'nld': 'nl',
              'hin': 'hi', 'urd': 'ur', 'tur': 'tr', 'chi': 'zh', 'jpn': 'ja', 'heb': 'he',
              'lat': 'la', 'gre': 'el', 'ell': 'el', 'swe': 'sv', 'pol': 'pl', 'per': 'fa',
              'fas': 'fa', 'cat': 'ca', 'dan': 'da', 'nor': 'no', 'fin': 'fi', 'cze': 'cs',
              'ces': 'cs', 'hun': 'hu', 'rum': 'ro', 'ron': 'ro', 'ukr': 'uk', 'vie': 'vi',
              'ind': 'id', 'tgl': 'tl', 'ben': 'bn', 'tam': 'ta', 'mal': 'ml', 'kor': 'ko'}


def get_json(url, tries=6):
    """The archive answers 507 when too many lookups arrive at once. Back off and
    retry: a 507 is not a missing item, and dropping the item would lose a book
    the collection does have."""
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode('utf-8', 'replace'))
        except Exception as e:
            last = e
            time.sleep(min(20, 2 * (i + 1)))
    raise last


def seconds(v):
    """A track length as the archive reports it: 990.71, or 16:30, or 1:02:03."""
    if v is None:
        return 0
    s = str(v).strip()
    if not s:
        return 0
    if ':' in s:
        total = 0
        for part in s.split(':'):
            try:
                total = total * 60 + float(part)
            except ValueError:
                return 0
        return int(total)
    try:
        return int(float(s))
    except ValueError:
        return 0


def clean(s, n=200):
    s = re.sub(r'\s+', ' ', str(s or '')).strip()
    return s[:n]


def lang_of(meta, doc):
    raw = meta.get('language') or doc.get('language') or ''
    vals = raw if isinstance(raw, list) else [raw]
    codes = []
    for v in vals:
        for part in re.split(r'[;,/]', str(v)):
            p = part.strip()
            if not p:
                continue
            key = p.lower()[:3]
            codes.append(LANG_NAMES.get(key, LANG_NAMES.get(p.lower(), None)))
    codes = [c for c in codes if c]
    if not codes:
        return 'other'
    if 'ar' in codes:
        return 'ar'
    return codes[0]


def tracks_of(meta_obj):
    """The playable files of one item, in order, with direct node URLs."""
    files = meta_obj.get('files') or []
    server = meta_obj.get('server') or ''
    directory = meta_obj.get('dir') or ''
    by_name = {}
    for f in files:
        fmt = f.get('format') or ''
        if fmt not in FORMAT_RANK:
            continue
        if not str(f.get('name', '')).lower().endswith('.mp3'):
            continue
        rank = FORMAT_RANK[fmt]
        prev = by_name.get(f['name'])
        if prev is None or rank < prev[0]:
            by_name[f['name']] = (rank, f)

    # One format for the whole book: mixing 64k and VBR files in one player is
    # fine, but a book read from two different source sets is not.
    best_rank = min((r for r, _ in by_name.values()), default=None)
    chosen = [(n, f) for n, (r, f) in by_name.items() if r == best_rank]

    def order(item):
        f = item[1]
        tr = str(f.get('track') or '')
        m = re.match(r'(\d+)', tr)
        if m:
            return (0, int(m.group(1)), item[0])
        return (1, 0, item[0])

    chosen.sort(key=order)
    out = []
    for i, (name, f) in enumerate(chosen, 1):
        out.append({
            'n': i,
            't': clean(f.get('title') or name.rsplit('/', 1)[-1].replace('.mp3', ''), 160),
            'u': f'https://{server}{directory}/{urllib.parse.quote(name)}' if server else '',
            'l': seconds(f.get('length')),
        })
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default='.')
    ap.add_argument('--limit', type=int, default=300, help='items to look up this run')
    ap.add_argument('--rows', type=int, default=20000, help='search page size')
    ap.add_argument('--workers', type=int, default=2)
    ap.add_argument('--rebuild-urls', action='store_true', help='refresh node URLs from metadata')
    a = ap.parse_args()

    data_dir = os.path.join(a.root, 'data')
    store_path = os.path.join(data_dir, 'audio.json')
    state_path = os.path.join(data_dir, 'audio-state.json')
    store = {'version': 1, 'generatedAt': '', 'items': {}}
    if os.path.exists(store_path):
        try:
            prev = json.load(open(store_path, encoding='utf-8'))
            if isinstance(prev.get('items'), dict):
                store = prev
        except Exception:
            pass
    state = {'cursor': 0, 'done': []}
    if os.path.exists(state_path):
        try:
            state = json.load(open(state_path, encoding='utf-8'))
        except Exception:
            pass

    # LibriVox is the backbone: every recording is public domain, the metadata
    # is per-track, and it is the only audio collection with reliable language
    # codes. The search is paged at 1,000 rows: a single 20,000-row request is
    # heavy enough that the archive answers 507.
    query = 'collection:librivoxaudio'
    skip = set(state.get('done') or [])
    page = int(state.get('page') or 1)
    # Arabic recordings are the thin side of LibriVox: there are four. They are
    # seeded by identifier every run so the Arabic shelf is never empty and does
    # not depend on where they fall in the paging order.
    SEED_IDS = [
        'kalilawadimna_2608_librivox',
        'tabai_al-istibdad_wa-masari_al-istibad_1903_librivox',
        'almawakib_2612_librivox',
        'kitab_adab_dunya_1107_librivox',
    ]
    todo = [{'identifier': i} for i in SEED_IDS if (i not in skip or a.rebuild_urls)]
    total_found = 0
    while len(todo) < a.limit and page <= 30:
        params = [('q', query), ('rows', '1000'), ('page', str(page)),
                  ('output', 'json'), ('sort[]', 'downloads desc')]
        for f in ('identifier', 'title', 'creator', 'year', 'language', 'downloads'):
            params.append(('fl[]', f))
        resp = get_json(f'{IA}/advancedsearch.php?' + urllib.parse.urlencode(params))
        docs = (resp.get('response') or {}).get('docs') or []
        total_found = (resp.get('response') or {}).get('numFound') or 0
        if not docs:
            break
        print(f'[audio] page {page}: {len(docs)} docs of {total_found}', flush=True)
        for d in docs:
            if not d.get('identifier'):
                continue
            if not a.rebuild_urls and d['identifier'] in skip:
                continue
            if any(t['identifier'] == d['identifier'] for t in todo):
                continue
            todo.append(d)
            if len(todo) >= a.limit:
                break
        page += 1
    state['page'] = page if len(todo) >= a.limit else 1
    todo = todo[: a.limit]
    print(f'[audio] looking up {len(todo)} this run ({len(skip)} already done)', flush=True)

    lock_added = []

    def work(doc):
        ident = doc['identifier']
        try:
            m = get_json(f'{IA}/metadata/{ident}')
        except Exception:
            return
        if not m or 'metadata' not in m:
            return
        meta = m.get('metadata') or {}
        tr = tracks_of(m)
        if not tr:
            return
        lang = lang_of(meta, doc)
        creator = meta.get('creator') or doc.get('creator') or ''
        if isinstance(creator, list):
            creator = creator[0] if creator else ''
        store['items'][ident] = {
            'id': 'ia-audio:' + ident,
            'ident': ident,
            'title': clean(meta.get('title') or doc.get('title'), 200),
            'author': clean(creator, 120),
            'year': str(doc.get('year') or meta.get('date') or '')[:4] or None,
            'lang': lang,
            'cover': f'{IA}/services/img/{ident}',
            'details': f'{IA}/details/{ident}',
            'tracks': tr,
            'trackCount': len(tr),
            'duration': sum(t['l'] for t in tr),
            'downloads': doc.get('downloads') or 0,
        }
        lock_added.append(ident)

    started = time.time()
    time.sleep(0.2)
    with ThreadPoolExecutor(max_workers=a.workers) as ex:
        list(ex.map(work, todo))

    state['done'] = sorted(skip | set(lock_added))
    store['version'] = 1
    store['generatedAt'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    items = store['items']
    store['counts'] = {
        'items': len(items),
        'tracks': sum(v['trackCount'] for v in items.values()),
        'hours': round(sum(v['duration'] for v in items.values()) / 3600.0, 1),
        'byLang': {},
    }
    for v in items.values():
        store['counts']['byLang'][v['lang']] = store['counts']['byLang'].get(v['lang'], 0) + 1
    os.makedirs(data_dir, exist_ok=True)
    with open(store_path, 'w', encoding='utf-8') as f:
        json.dump(store, f, ensure_ascii=False)
    with open(state_path, 'w', encoding='utf-8') as f:
        json.dump(state, f, ensure_ascii=False)
    print(f'[audio] added {len(lock_added)} in {time.time() - started:.0f}s; '
          f'store {len(items)} items, {store["counts"]["tracks"]} tracks, '
          f'{store["counts"]["hours"]} h; languages {store["counts"]["byLang"]}', flush=True)


if __name__ == '__main__':
    main()
