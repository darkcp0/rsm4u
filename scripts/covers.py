#!/usr/bin/env python3
"""RSM4U — the cover gate.

The site cannot read cover pixels: archive.org serves the images without CORS
headers, so a canvas read throws and the browser has to keep whatever it drew,
which is how a blank white rectangle with a stray "01" ends up as the first card
on a shelf. The build has the bytes and no such limit, so the measuring happens
here.

A cover is rejected when it carries almost no picture:
  - more than 82% of its pixels are near-white (L >= 235), or
  - more than 82% are near-black (L <= 20), or
  - its standard deviation is under 6 (a flat colour, a single bar, a scan of
    an empty page).

Rejected covers are written to data/cover-flags.json as
  { "<id>": { "s": "blank", "why": "white 0.97", "at": "2026-12-12" } }
and the builder copies the verdict onto the record as `blank: true`, so the site
can draw its typographic cover without waiting for an image that will never
arrive.

Coverage is bounded on purpose: a full catalogue is 177,000 items and the
nightly job has a wall clock. Each run spends its budget on the covers a visitor
actually sees first (the homepage rows, then popular and newest), then continues
a resumable sweep through the catalogue from the position it reached last time.
Nothing is re-checked unless --refresh is given.

Usage:
  python3 scripts/covers.py --root . [--limit 3000] [--refresh] [--local-only]
"""
import argparse
import io
import json
import os
import sys
import time
import urllib.request
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

UA = 'RSM4U-catalogue-builder/2.0 (+https://darkcp0.github.io/rsm4u/)'
FLAGS = 'data/cover-flags.json'
STATE = 'data/cover-state.json'
NEAR_WHITE, NEAR_BLACK, MIN_STD = 0.82, 0.82, 6.0


def load_json(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return default


def save_json(path, obj):
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f)
    os.replace(tmp, path)


def measure(data):
    """Fraction near-white, near-black and the standard deviation of a
    greyscale thumbnail. A flat image is the thing we are looking for."""
    from PIL import Image
    im = Image.open(io.BytesIO(data))
    im = im.convert('L').resize((96, 96))
    px = list(im.getdata())
    n = len(px)
    if not n:
        return None
    white = sum(1 for v in px if v >= 235) / n
    black = sum(1 for v in px if v <= 20) / n
    mean = sum(px) / n
    var = sum((v - mean) ** 2 for v in px) / n
    return {'white': white, 'black': black, 'std': var ** 0.5}


def verdict(m):
    if not m:
        return 'unreadable'
    if m['white'] > NEAR_WHITE:
        return 'white %.2f' % m['white']
    if m['black'] > NEAR_BLACK:
        return 'black %.2f' % m['black']
    if m['std'] < MIN_STD:
        return 'flat std %.1f' % m['std']
    return ''


def fetch(url, timeout=12):
    req = urllib.request.Request(url, headers={'user-agent': UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def archive_cover(ident):
    """The archive's own cover for an item, small."""
    return fetch('https://archive.org/services/img/' + urllib.parse.quote(ident))


def check_archive(ident):
    try:
        data = archive_cover(ident)
    except Exception as e:
        return {'s': 'unknown', 'why': type(e).__name__}
    try:
        why = verdict(measure(data))
    except Exception as e:
        return {'s': 'unknown', 'why': 'decode ' + type(e).__name__}
    return {'s': 'blank' if why else 'ok', 'why': why}


def check_file(path):
    try:
        with open(path, 'rb') as f:
            why = verdict(measure(f.read()))
    except Exception as e:
        return {'s': 'unknown', 'why': 'decode ' + type(e).__name__}
    return {'s': 'blank' if why else 'ok', 'why': why}


def priority_ids(root):
    """The ids whose covers a visitor sees without searching."""
    out, seen = [], set()

    def add(i):
        if i and i not in seen:
            seen.add(i)
            out.append(i)

    home = load_json(os.path.join(root, 'data/home.json'), {})
    for row in home.get('rows', []):
        for item in row.get('items', []):
            if len(item) > 2:
                add(item[2])
    man = load_json(os.path.join(root, 'data/manifest.json'), {})
    for item in man.get('popular', []) + man.get('newest', []):
        if len(item) > 2:
            add(item[2])
    for shelf in man.get('shelves', []):
        for item in shelf.get('sample', []):
            if len(item) > 2:
                add(item[2])
    if man.get('featured'):
        add(man['featured'].get('id'))
    return out


def catalogue_ids(root):
    """A stable walk over the shards, so the sweep resumes where it stopped."""
    ids = []
    sdir = os.path.join(root, 'data', 's')
    if not os.path.isdir(sdir):
        return ids
    for name in sorted(os.listdir(sdir)):
        if not name.endswith('.json'):
            continue
        for b in load_json(os.path.join(sdir, name), []):
            if b.get('ident'):
                ids.append(b['ident'])
    return ids


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default='.')
    ap.add_argument('--limit', type=int, default=3000, help='archive covers to check this run')
    ap.add_argument('--refresh', action='store_true', help='re-check covers already decided')
    ap.add_argument('--local-only', action='store_true', help='only the covers this repo hosts')
    ap.add_argument('--workers', type=int, default=12)
    a = ap.parse_args()
    root = os.path.abspath(a.root)
    flags_path = os.path.join(root, FLAGS)
    state_path = os.path.join(root, STATE)
    flags = load_json(flags_path, {})
    state = load_json(state_path, {'cursor': 0})
    today = time.strftime('%Y-%m-%d')

    # 1. The covers this repository hosts (the Telegram channel).
    local = 0
    covers_dir = os.path.join(root, 'data', 'covers')
    tg = load_json(os.path.join(root, 'data', 'telegram.json'), {})
    by_cover = {}
    for b in tg.get('items', []):
        if b.get('cover'):
            by_cover[os.path.basename(b['cover'])] = b['id']
    if os.path.isdir(covers_dir):
        for name in sorted(os.listdir(covers_dir)):
            if name.startswith('.') or not name.lower().endswith(('.jpg', '.jpeg', '.png', '.webp')):
                continue
            # Only the channel covers are mapped to records here; the Open
            # Library covers are measured by scripts/olcovers.py when they are
            # fetched, so this pass leaves them alone.
            rid = by_cover.get(name)
            if not rid:
                continue
            if not a.refresh and flags.get(rid, {}).get('s') in ('ok', 'blank'):
                continue
            v = check_file(os.path.join(covers_dir, name))
            v['at'] = today
            flags[rid] = v
            local += 1

    # 2. Archive covers, homepage first, then the resumable sweep.
    checked = 0
    if not a.local_only:
        prio = priority_ids(root)
        todo = [i for i in prio if a.refresh or flags.get(i, {}).get('s') not in ('ok', 'blank')]
        rest = []
        if len(todo) < a.limit:
            allids = catalogue_ids(root)
            start = int(state.get('cursor', 0)) % max(1, len(allids))
            walked = allids[start:] + allids[:start]
            rest = [i for i in walked if (a.refresh or flags.get(i, {}).get('s') not in ('ok', 'blank'))]
            todo += rest[:max(0, a.limit - len(todo))]
        todo = todo[:a.limit]

        def work(ident):
            v = check_archive(ident)
            v['at'] = today
            return ident, v

        with ThreadPoolExecutor(max_workers=a.workers) as ex:
            for ident, v in ex.map(work, todo):
                flags[ident] = v
                checked += 1
                # Saved as it goes: a run that is killed keeps what it decided
                # instead of throwing away the whole sweep.
                if checked % 100 == 0:
                    save_json(flags_path, flags)
        if rest:
            state['cursor'] = int(state.get('cursor', 0)) + len(rest[:max(0, a.limit - len(prio))])
            save_json(state_path, state)

    save_json(flags_path, flags)
    blank = sum(1 for v in flags.values() if v.get('s') == 'blank')
    ok = sum(1 for v in flags.values() if v.get('s') == 'ok')
    unknown = sum(1 for v in flags.values() if v.get('s') == 'unknown')
    print('[covers] checked %d archive + %d local this run; %d decided (%d blank, %d ok, %d unknown)'
          % (checked, local, blank + ok + unknown, blank, ok, unknown))
    return 0


if __name__ == '__main__':
    sys.exit(main())
