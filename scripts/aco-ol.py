#!/usr/bin/env python3
"""Open Library as the second source for the ACO authors still unconfirmed.

Same rule as everywhere else: a single person whose name matches and whose death
year agrees with the catalogue record, or the author is not confirmed. Open
Library asks for roughly one request a second, so this paces itself and stops on
time; the verdicts are cached in data/aco-wiki.json, so a run that stops early
keeps everything it confirmed and the next run continues where it left off.

    python3 scripts/aco-ol.py --root . --seconds 90
"""
import argparse
import json
import os
import re
import time
import unicodedata
import urllib.parse
import urllib.request

UA = {'User-Agent': 'rsm4u-catalogue/1.0 (rights verification)'}
TERM = 70
NOW = time.gmtime().tm_year


def fold(s):
    s = unicodedata.normalize('NFD', s or '')
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    s = s.replace('ʻ', '').replace('ʼ', '').replace('ʾ', '').replace('ʿ', '').replace("'", '')
    s = s.replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ى', 'ي').replace('ة', 'ه')
    s = re.sub(r'[^\w\s\u0600-\u06ff]', ' ', s)
    return re.sub(r'\s+', ' ', s).strip().lower()


def fam_given(raw):
    a = (raw or '').strip().strip('،').strip(',').strip()
    if '،' in a:
        fam, rest = [p.strip() for p in a.split('،', 1)]
    elif ',' in a:
        fam, rest = [p.strip() for p in a.split(',', 1)]
    else:
        sp = a.split()
        fam, rest = (sp[-1], ' '.join(sp[:-1])) if len(sp) > 1 else (a, '')
    fam, rest = fold(fam), fold(rest)
    if fam.startswith('al '):
        fam = fam.split(' ', 1)[-1]
    elif fam.startswith('ال'):
        fam = fam[2:]
    given = rest.split()[0] if rest else ''
    return fam, given


def ol(name):
    q = urllib.parse.urlencode({'q': name, 'limit': 8})
    try:
        with urllib.request.urlopen(urllib.request.Request(
                'https://openlibrary.org/search/authors.json?' + q, headers=UA), timeout=40) as r:
            return (json.loads(r.read().decode('utf-8', 'replace')).get('docs') or [])
    except Exception as e:
        print('   openlibrary said', str(e)[:60], flush=True)
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default='.')
    ap.add_argument('--seconds', type=int, default=90)
    ap.add_argument('--gap', type=float, default=1.1)
    a = ap.parse_args()
    data = os.path.join(a.root, 'data')
    vols = json.load(open(os.path.join(data, 'aco.json'), encoding='utf-8'))['volumes']
    people, weight = {}, {}
    for v in vols:
        k = v.get('authorAr') or v['author']
        people.setdefault(k, {'ar': v.get('authorAr'), 'en': v['author'], 'death': v['authorDeath']})
        weight[k] = weight.get(k, 0) + 1

    sp = os.path.join(data, 'aco-wiki.json')
    state = {'authors': {}}
    if os.path.exists(sp):
        try:
            state = json.load(open(sp, encoding='utf-8'))
        except Exception:
            pass
    todo = [k for k in sorted(people, key=lambda x: -weight[x])
            if state['authors'].get(k, {}).get('verdict') not in ('pd', 'in-copyright', 'refused')]
    print(f'[ol] {len(todo)} authors to try, {sum(weight[k] for k in todo)} volumes', flush=True)

    start = time.time()
    tried = 0
    for k in todo:
        if time.time() - start > a.seconds:
            print('[ol] time budget reached', flush=True)
            break
        info = people[k]
        name = re.sub(r',\s*$', '', info['en'] or '')
        docs = ol(name)
        tried += 1
        if docs is None:
            break
        fam_en, given_en = fam_given(info['en'])
        fam_ar, given_ar = fam_given(info.get('ar') or '')
        hits = set()
        for d in docs:
            dd = re.match(r'(\d{3,4})', str(d.get('death_date') or ''))
            if not dd or int(dd.group(1)) != info['death']:
                continue
            lab = fold(d.get('name') or '')
            if (fam_en and len(fam_en) > 3 and fam_en in lab) or (fam_ar and fam_ar in lab):
                hits.add((d.get('key'), d.get('name'), d.get('birth_date')))
        if len(hits) == 1:
            key, nm, bd = hits.pop()
            birth = re.match(r'(\d{3,4})', str(bd or ''))
            state['authors'][k] = {
                'verdict': 'pd' if info['death'] + TERM < NOW else 'in-copyright',
                'death': info['death'], 'ol': key, 'birth': int(birth.group(1)) if birth else None,
                'evidence': (f"death year {info['death']} in the volume's catalogue record and in the Open Library "
                             f"author record for {nm} ({key}), matched by name and life span"),
            }
        elif len(hits) > 1:
            state['authors'][k] = {'verdict': 'refused',
                                   'reason': f'{len(hits)} open library authors match that name and death year'}
        else:
            state['authors'][k] = {'verdict': 'unconfirmed',
                                   'reason': 'no open library author with that name and death year'}
        json.dump(state, open(sp + '.tmp', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        os.replace(sp + '.tmp', sp)
        if tried % 25 == 0:
            pdvol = sum(weight[k] for k in people if state['authors'].get(k, {}).get('verdict') == 'pd')
            print(f'[ol] {tried} tried; volumes under confirmed authors {pdvol}', flush=True)
        time.sleep(a.gap)
    pdvol = sum(weight[k] for k in people if state['authors'].get(k, {}).get('verdict') == 'pd')
    print(f'[ol] tried {tried}; volumes under confirmed authors {pdvol}', flush=True)


if __name__ == '__main__':
    main()
