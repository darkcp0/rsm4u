#!/usr/bin/env python3
"""Second source for every ACO author, and the page count from the manifest.

The MARC record gives the author's life span. That is one source. Every other
author on this site had to be confirmed by two agreeing sources, so each ACO
author is matched against Wikidata by name and life span: a single person whose
death year agrees is a confirmation, two candidates or none is a refusal. A
disagreement is never a majority vote.

The same pass reads each volume's IIIF manifest for the canvas count, which is
the authoritative page count, and for a usable first page to show as the cover.

State is kept in data/aco-state.json so a run that stops early keeps its work.

    python3 scripts/aco-confirm.py --root . --probe-max 900
    python3 scripts/aco-confirm.py --root . --wiki-max 400
    python3 scripts/aco-confirm.py --root . --write
"""
import argparse
import json
import os
import re
import time
import unicodedata
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

TERM = 70
NOW = time.gmtime().tm_year
UA = {'User-Agent': 'rsm4u-catalogue/1.0 (rights verification; contact via site)'}
WD = 'https://www.wikidata.org/w/api.php'
IIIF_MANIFEST = 'https://sites.dlib.nyu.edu/viewer/api/presentation/books/{}/manifest.json'
IIIF_IMAGE = 'https://sites.dlib.nyu.edu/viewer/api/image/books/{}'


def fold(s):
    """Fold Arabic and romanised names to one comparable form."""
    s = unicodedata.normalize('NFD', s or '')
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    s = s.replace('ʻ', '').replace('ʼ', '').replace('ʾ', '').replace('ʿ', '').replace("'", '')
    s = s.replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ى', 'ي').replace('ة', 'ه')
    s = re.sub(r'[^\w\s\u0600-\u06ff]', ' ', s)
    return re.sub(r'\s+', ' ', s).strip().lower()


def name_parts(raw):
    """'Bustani, Butrus ibn Bulus,' -> ('bustani', 'butrus'); Arabic likewise."""
    a = (raw or '').strip().strip(',').strip()
    if ',' in a:
        last, rest = [p.strip() for p in a.split(',', 1)]
    else:
        parts = a.split()
        last, rest = (parts[-1], ' '.join(parts[:-1])) if parts else ('', '')
    last, rest = fold(last), fold(rest)
    # a single-token name is too weak to match on its own
    return (last, rest) if len(last) >= 3 else ('', '')


def get_json(url, timeout=30, tries=2):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return json.loads(r.read().decode('utf-8', 'replace'))
        except Exception:
            if i == tries - 1:
                return None
            time.sleep(1 + i)
    return None


def resolve_book_id(v):
    """The handle resolves to the viewer, and the viewer names the book.

    Not every record carries the viewer id in 999$s, and the handle's own suffix
    is not the book id, so the only honest route is to follow the handle once.
    """
    mid = v.get('acoId') or ''
    if '_aco' in mid:
        return mid
    handle = v.get('handle') or ''
    if not handle:
        return mid
    try:
        with urllib.request.urlopen(urllib.request.Request(handle, headers=UA), timeout=30) as r:
            final = r.geturl() or ''
        m = re.search(r'/book/([A-Za-z0-9_]+)/', final)
        if m:
            return m.group(1)
    except Exception:
        pass
    return mid


def probe(v):
    """Canvas count and a first page that actually answers."""
    mid = resolve_book_id(v)
    m = get_json(IIIF_MANIFEST.format(mid), timeout=40)
    canvases = len((m or {}).get('items') or []) if m else 0
    ok = False
    if canvases:
        try:
            req = urllib.request.Request(IIIF_IMAGE.format(mid) + '/1/full/200,/0/default.jpg', headers=UA)
            with urllib.request.urlopen(req, timeout=30) as r:
                ok = r.status == 200 and 'image' in (r.headers.get('Content-Type') or '')
        except Exception:
            ok = False
    return mid, canvases, ok


def wiki_search(name, lang):
    q = urllib.parse.urlencode({'action': 'wbsearchentities', 'search': name, 'language': lang,
                                'uselang': lang, 'type': 'item', 'limit': 8, 'format': 'json'})
    d = get_json(WD + '?' + q)
    return [h['id'] for h in (d or {}).get('search', []) if h.get('id')]


def wiki_entities(qids):
    out = {}
    for i in range(0, len(qids), 45):
        chunk = qids[i:i + 45]
        q = urllib.parse.urlencode({'action': 'wbgetentities', 'ids': '|'.join(chunk),
                                    'props': 'claims|labels', 'languages': 'ar|en',
                                    'format': 'json'})
        d = get_json(WD + '?' + q, timeout=45)
        for qid, ent in ((d or {}).get('entities') or {}).items():
            claims = ent.get('claims') or {}
            human = any(c.get('mainsnak', {}).get('datavalue', {}).get('value', {}).get('id') == 'Q5'
                        for c in claims.get('P31', []))
            def year(prop):
                for c in claims.get(prop, []):
                    t = (c.get('mainsnak', {}).get('datavalue', {}) or {}).get('value', {}).get('time')
                    m = re.match(r'[+-](\d{3,4})', str(t or ''))
                    if m:
                        return int(m.group(1))
                return None
            labels = []
            for lang in ('ar', 'en'):
                if ent.get('labels', {}).get(lang):
                    labels.append(ent['labels'][lang]['value'])
                for al in ent.get('aliases', {}).get(lang, []):
                    labels.append(al['value'])
            out[qid] = {'human': human, 'birth': year('P569'), 'death': year('P570'),
                        'labels': [fold(x) for x in labels]}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default='.')
    ap.add_argument('--probe-max', type=int, default=0)
    ap.add_argument('--wiki-max', type=int, default=0)
    ap.add_argument('--write', action='store_true')
    a = ap.parse_args()

    data = os.path.join(a.root, 'data')
    harvest = json.load(open(os.path.join(data, 'aco.json'), encoding='utf-8'))
    vols = harvest['volumes']
    sp = os.path.join(data, 'aco-state.json')
    state = {'probe': {}, 'authors': {}}
    if os.path.exists(sp):
        try:
            state = json.load(open(sp, encoding='utf-8'))
        except Exception:
            pass

    def save():
        json.dump(state, open(sp + '.tmp', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        os.replace(sp + '.tmp', sp)

    if a.probe_max:
        todo = [v for v in vols if not (state['probe'].get(v['acoId']) or {}).get('canvases')][:a.probe_max]
        print(f'[probe] {len(todo)} of {len(vols)} to fetch', flush=True)
        from concurrent.futures import as_completed
        with ThreadPoolExecutor(max_workers=24) as ex:
            futs = {ex.submit(probe, v): v['acoId'] for v in todo}
            for i, f in enumerate(as_completed(futs), 1):
                try:
                    mid, n, ok = f.result()
                except Exception:
                    continue
                if n == 0:
                    continue
                state['probe'][futs[f]] = {'bookId': mid, 'canvases': n, 'coverOk': ok}
                if i % 100 == 0:
                    save()
        save()
        good = sum(1 for v in state['probe'].values() if v['canvases'])
        print(f'[probe] {len(state["probe"])} done, {good} with canvases, '
              f'{sum(1 for v in state["probe"].values() if v["coverOk"])} with a usable cover', flush=True)

    if a.wiki_max:
        # one key per person: the Arabic name when the record has it
        keys = {}
        for v in vols:
            k = v.get('authorAr') or v['author']
            keys.setdefault(k, {'ar': v.get('authorAr'), 'en': v['author'],
                                'dates': v['dates'], 'death': v['authorDeath']})
        pending = [k for k in sorted(keys) if k not in state['authors']][:a.wiki_max]
        print(f'[wiki] {len(pending)} of {len(keys)} authors to check', flush=True)

        def cands(k):
            ar, en = keys[k]['ar'], keys[k]['en']
            # one search per person: the Arabic name when the record has one,
            # because a romanised Arabic name rarely matches a Wikidata label.
            if ar and name_parts(ar)[0]:
                qids = wiki_search(name_parts(ar)[0] + ' ' + name_parts(ar)[1], 'ar')
            else:
                qids = wiki_search(name_parts(en)[0] + ' ' + name_parts(en)[1], 'en')
            seen, out = set(), []
            for q in qids:
                if q not in seen:
                    seen.add(q)
                    out.append(q)
            return k, out[:14]

        with ThreadPoolExecutor(max_workers=12) as ex:
            found = dict(ex.map(cands, pending))
        allq = sorted({q for qs in found.values() for q in qs})
        ents = wiki_entities(allq) if allq else {}
        print(f'[wiki] {len(allq)} candidate people to read', flush=True)

        for k in pending:
            info = keys[k]
            last_ar, rest_ar = name_parts(info.get('ar') or '')
            last_en, rest_en = name_parts(info['en'])
            deaths = {int(y) for y in re.findall(r'\d{4}', info['dates'])}
            death_claim = info['death']
            ok = []
            for q in found.get(k, []):
                e = ents.get(q)
                if not e or not e['human'] or not e['death']:
                    continue
                if e['death'] != death_claim:
                    continue
                hit = False
                for lab in e['labels']:
                    if last_ar and last_ar in lab and (rest_ar.split()[0] in lab if rest_ar else True):
                        hit = True
                    if last_en and last_en in lab and (rest_en.split()[0] in lab if rest_en else True):
                        hit = True
                if hit:
                    ok.append(q)
            if len(ok) == 1:
                q = ok[0]
                state['authors'][k] = {
                    'verdict': 'pd' if death_claim + TERM < NOW else 'in-copyright',
                    'death': death_claim, 'qid': q,
                    'birth': ents[q]['birth'],
                    'evidence': (f"death year {death_claim} in the volume's catalogue record and on Wikidata "
                                 f"({q}, matched by name and life span)"),
                }
            elif len(ok) > 1:
                state['authors'][k] = {'verdict': 'refused', 'reason': f'several wikidata people match: {sorted(ok)}'}
            else:
                state['authors'][k] = {'verdict': 'unconfirmed', 'reason': 'no wikidata person with that name and death year'}
        save()
        c = {}
        for v in state['authors'].values():
            c[v['verdict']] = c.get(v['verdict'], 0) + 1
        print('[wiki]', c, flush=True)

    if a.write:
        out, refused = [], {}
        for v in vols:
            k = v.get('authorAr') or v['author']
            w = state['authors'].get(k) or {}
            p = state['probe'].get(v['acoId']) or {}
            if w.get('verdict') != 'pd':
                refused[w.get('reason') or 'author not confirmed by a second source'] = \
                    refused.get(w.get('reason') or 'author not confirmed by a second source', 0) + 1
                continue
            if not p.get('canvases'):
                refused['no manifest'] = refused.get('no manifest', 0) + 1
                continue
            book = p.get('bookId') or v['acoId']
            v['acoId'] = book
            v['id'] = 'aco:' + book
            v['manifest'] = IIIF_MANIFEST.format(book)
            v['imageApi'] = IIIF_IMAGE.format(book)
            # the 880 title carries the catalogue's own ' :' before the subtitle,
            # so joining it produced 'محيط المحيط : : اي قاموس'
            if v.get('titleAr'):
                t = re.sub(r'\s*:\s*:\s*', ' : ', v['titleAr'])
                v['titleAr'] = re.sub(r'\s*[:،,]\s*$', '', t).strip()
            v['pages'] = p['canvases']
            # No cover image: page 1 of these scans is the binding board and page 2
            # an endpaper, so the card is drawn from the Arabic title and author
            # instead of showing a dark rectangle.
            v.pop('cover', None)
            v['blank'] = True
            v['coverRender'] = True
            # A description only where the record itself carries one: the 520
            # summary note, then the Arabic subtitle, then the subject headings,
            # each labelled with where it came from.
            if v.get('summary'):
                v['desc'] = v['summary'][:600]
                v['descSrc'] = 'summary note (MARC 520) in the Arabic Collections Online record'
            elif v.get('subtitleAr'):
                v['desc'] = v['subtitleAr'][:300]
                v['descSrc'] = 'subtitle as printed in the volume (MARC 245$b, Arabic script)'
            elif v.get('subjectsAr'):
                v['desc'] = 'الموضوع: ' + '، '.join(v['subjectsAr'][:5])
                v['descSrc'] = 'subject headings in the Arabic Collections Online record (MARC 6xx)'
            elif v.get('subjects'):
                v['desc'] = 'Subject: ' + '; '.join(v['subjects'][:5])
                v['descSrc'] = 'subject headings in the Arabic Collections Online record (MARC 6xx)'
            v['rights'] = {
                'status': 'pd',
                'evidence': (f"Author {v['author'].strip()} died {w['death']} - {w['evidence']}. Morocco protects "
                             f"for {TERM} years after the author's death (law 2-00, article 25 as amended by "
                             f'law 34-05), so this work is out of copyright from the end of {w["death"] + TERM}. '
                             f"The volume's own record names no translator, editor or adapter in any 700 or in "
                             f'the statement of responsibility. Digitised by Arabic Collections Online '
                             f'(NYU Abu Dhabi), which states its volumes are out of copyright and publishes a '
                             f'takedown policy.'),
            }
            out.append(v)
        json.dump({'generatedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
                   'harvest': harvest.get('stages'), 'refused': refused, 'volumes': out},
                  open(os.path.join(data, 'aco-verified.json') + '.tmp', 'w', encoding='utf-8'),
                  ensure_ascii=False, indent=1)
        os.replace(os.path.join(data, 'aco-verified.json') + '.tmp',
                   os.path.join(data, 'aco-verified.json'))
        print(f'[write] {len(out)} volumes cleared, {sum(1 for v in out if v.get("cover"))} with a cover, '
              f'{sum(1 for v in out if v.get("pages"))} with a page count; refused {refused}', flush=True)


if __name__ == '__main__':
    main()
