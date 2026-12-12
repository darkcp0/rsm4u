#!/usr/bin/env python3
"""Record which catalogue items really carry a text layer.

The index carries a "has text" flag so the site can offer a listen button only
where a machine can actually read the words. That answer comes from the item's
own file inventory on the archive: DjVuTXT, EPUB and a text PDF mean yes, an
Image Container PDF means the pages are pictures. A file name proves nothing,
so nothing here is guessed from one.

The build reads data/formats.json and stamps the flag from it. This script only
fills that file, a slice at a time, so it can run nightly next to the build
without lengthening it.

    python3 scripts/formats.py --root . --limit 6000
"""
import argparse
import glob
import json
import os
import re
import time
import urllib.request
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

IA = 'https://archive.org'
UA = 'rsm4u-catalogue/1.0 (catalogue builder)'

# Formats that mean a machine can read the words.
TEXT_FORMATS = re.compile(r'DjVuTXT|DjVu XML|EPUB|Text PDF|Additional Text PDF|Kindle|Plain Text|TXT$', re.I)


def get_json(url, tries=5):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=45) as r:
                return json.loads(r.read().decode('utf-8', 'replace'))
        except Exception as e:
            last = e
            time.sleep(min(20, 2 * (i + 1)))
    raise last


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default='.')
    ap.add_argument('--limit', type=int, default=6000)
    ap.add_argument('--workers', type=int, default=3)
    a = ap.parse_args()

    data_dir = os.path.join(a.root, 'data')
    out_path = os.path.join(data_dir, 'formats.json')
    known = {}
    if os.path.exists(out_path):
        try:
            known = json.load(open(out_path, encoding='utf-8'))
            if not isinstance(known, dict):
                known = {}
        except Exception:
            known = {}

    # Candidates: records already in the catalogue store that have no verdict.
    ids = []
    seen = set()
    shards = sorted(glob.glob(os.path.join(data_dir, 's', '*.json')))
    if not shards:
        ap.error('No catalogue shards found in data/s')
    for f in shards:
        try:
            d = json.load(open(f, encoding='utf-8'))
        except Exception:
            continue
        rows = d.values() if isinstance(d, dict) else d
        for b in rows:
            if not isinstance(b, dict):
                continue
            ident = b.get('ident') or b.get('id') or ''
            if not ident or ident in seen or ident in known:
                continue
            # Only archive items: a Telegram book has no archive file inventory.
            if b.get('src') not in (None, 'ia'):
                continue
            seen.add(ident)
            ids.append(ident)
            if len(ids) >= a.limit:
                break
        if len(ids) >= a.limit:
            break

    print(f'[formats] {len(ids)} records to look up ({len(known)} already decided)', flush=True)
    added = 0

    def work(ident):
        nonlocal added
        try:
            m = get_json(f'{IA}/metadata/{urllib.parse.quote(ident, safe="")}')
        except Exception:
            return
        files = (m or {}).get('files') or []
        formats = []
        for f in files:
            fmt = f.get('format') or ''
            if fmt and fmt not in formats:
                formats.append(fmt)
        # Nothing recorded means nothing claimed.
        if not formats:
            return
        known[ident] = '|'.join(formats)
        added += 1

    started = time.time()
    with ThreadPoolExecutor(max_workers=a.workers) as ex:
        list(ex.map(work, ids))

    tmp = out_path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(known, f, ensure_ascii=False)
    os.replace(tmp, out_path)
    yes = sum(1 for v in known.values() if TEXT_FORMATS.search(v))
    print(f'[formats] +{added} in {time.time() - started:.0f}s; '
          f'{len(known)} decided, {yes} with a text layer, {len(known) - yes} without', flush=True)


if __name__ == '__main__':
    main()
