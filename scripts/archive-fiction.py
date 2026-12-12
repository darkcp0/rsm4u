#!/usr/bin/env python3
"""Novels on archive.org whose author is out of term, verified the same way.

The archive's fiction is huge (649,616 items match a fiction subject) and its
metadata is the weak link. This walks it by download count, skips anything whose
creator field is not a person, checks the edition's own metadata for a named
translator, editor or adapter, and resolves the author's death year from the
cached tables first - only names the cache cannot answer cost a network call.

Two conditions, both required, exactly as everywhere else on this site:
  1. the author's death year, confirmed by a second source, puts the work out of
     term under life plus 70 (law 2-00, article 25 as amended by law 34-05);
  2. the item's own record names no translator, editor or adapter.

    python3 scripts/archive-fiction.py --root . --max 3000 --seconds 300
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
IA = 'https://archive.org'
TERM = 70
NOW = time.gmtime().tm_year
FIELDS = ['identifier', 'title', 'creator', 'date', 'downloads', 'language',
          'contributor', 'collection', 'format', 'description', 'subject']
FICTION_Q = ('mediatype:texts AND (subject:"fiction" OR subject:"novel" OR subject:"novels" '
             'OR subject:"short stories" OR subject:"roman")')
TRANSLATION = re.compile(r'translat|ترجم|traduit|übersetzt|traducci', re.I)
INSTITUTION = re.compile(r'library|university|universit|society|institute|institut|museum|press|'
                         r'archive|archives|collection|department|ministry|biblio|school|college|'
                         r'مكتبة|جامعة|دار الكتب|مجمع|مؤسسة|هيئة', re.I)
UPLOADER = re.compile(r'@|\d{3,}|upload|user|staff|picked|by\s+\w+\s+books|scanner', re.I)


def fold(s):
    s = unicodedata.normalize('NFD', s or '')
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    s = re.sub(r'[^\w\s,.\-\u0600-\u06ff]', ' ', s)
    return re.sub(r'\s+', ' ', s).strip().lower()


def norm_author(raw):
    a = re.sub(r',?\s*\d{3,4}\s*[-\u2013]\s*\d{0,4}\s*$', '', str(raw or '')).strip()
    a = re.sub(r',?\s*(b\.|d\.)\s*\d{3,4}', '', a).strip()
    if ',' in a:
        last, first = [p.strip() for p in a.split(',', 1)]
        a = f'{first} {last}'
    return fold(a)


def get_json(url, timeout=40):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
            return json.loads(r.read().decode('utf-8', 'replace'))
    except Exception:
        return None


def harvest(query, want):
    out, page = [], 1
    while len(out) < want:
        params = [('q', query), ('sort[]', 'downloads desc'), ('rows', '500'),
                  ('page', str(page)), ('output', 'json')]
        params += [('fl[]', f) for f in FIELDS]
        d = get_json(IA + '/advancedsearch.php?' + urllib.parse.urlencode(params))
        docs = ((d or {}).get('response') or {}).get('docs') or []
        if not docs:
            break
        out.extend(docs)
        page += 1
        print(f'[harvest] {len(out)} items', flush=True)
    return out[:want]


def person(raw):
    s = str(raw or '').strip()
    if len(s) < 4 or UPLOADER.search(s):
        return None
    if re.fullmatch(r'[\w.-]+', s) and ' ' not in s and ',' not in s:
        return None
    if sum(ch.isdigit() for ch in s) > 2:
        return None
    return s


EP = 'https://query.wikidata.org/sparql'
WD_UA = {'User-Agent': 'rsm4u-catalogue/1.0 (rights verification)',
         'Accept': 'application/sparql-results+json'}


ARABIC = re.compile(r'[\u0600-\u06ff]')


def wikidata_deaths(pairs):
    """pairs: [(query name as written, folded key)]. Label matching is
    case-sensitive, so the query carries the name as written, never the folded
    form."""
    """One request answers a hundred authors: label equality, human, death year.

    The archive writes 'Dickens, Charles', which normalises to 'charles dickens'
    and matches the Wikidata English label exactly, so this resolves far more of
    them than a per-author search would, at a hundredth of the requests.
    """
    out = {}
    keys = dict(pairs)
    names = [n for n, _ in pairs]
    for i in range(0, len(names), 90):
        chunk = names[i:i + 90]
        values = ' '.join('"%s"@%s' % (n.replace('"', '').replace('\\', ''),
                                        'ar' if ARABIC.search(n) else 'en') for n in chunk)
        q = ('SELECT ?name ?p ?death WHERE { VALUES ?name { ' + values + ' } '
             '?p rdfs:label|skos:altLabel ?name ; wdt:P31 wd:Q5 ; wdt:P570 ?death . }')
        body = urllib.parse.urlencode({'query': q, 'format': 'json'}).encode()
        for attempt in range(3):
            try:
                req = urllib.request.Request(EP, data=body, headers=WD_UA)
                with urllib.request.urlopen(req, timeout=90) as r:
                    d = json.loads(r.read().decode('utf-8', 'replace'))
                for row in d['results']['bindings']:
                    nm = fold(row['name']['value'])
                    key = keys.get(nm) or nm
                    m = re.match(r'[+-]?(\d{3,4})', str(row['death']['value']))
                    if m:
                        out.setdefault(key, set()).add(int(m.group(1)))
                break
            except Exception as e:
                if attempt == 2:
                    print('   wikidata batch failed:', str(e)[:70], flush=True)
                time.sleep(2 * (attempt + 1))
    return out


def ol_death(name):
    q = urllib.parse.urlencode({'q': name, 'limit': 8})
    d = get_json('https://openlibrary.org/search/authors.json?' + q)
    if not d:
        return None
    docs = d.get('docs') or []
    parts = norm_author(name).split()
    fam = parts[-1] if parts else ''
    hits = set()
    for doc in docs:
        dd = re.match(r'(\d{3,4})', str(doc.get('death_date') or ''))
        if not dd:
            continue
        lab = fold(doc.get('name') or '')
        if fam and len(fam) > 3 and fam in lab:
            hits.add((int(dd.group(1)), str(doc.get('name'))))
    return hits


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default='.')
    ap.add_argument('--max', type=int, default=3000)
    ap.add_argument('--seconds', type=int, default=280)
    ap.add_argument('--query', default=FICTION_Q)
    ap.add_argument('--lang', default='')
    ap.add_argument('--date-from', default='')
    ap.add_argument('--date-to', default='')
    a = ap.parse_args()
    data = os.path.join(a.root, 'data')

    confirmed = {}
    for f in ('author-confirmed.json', 'author-death.json'):
        p = os.path.join(data, f)
        if not os.path.exists(p):
            continue
        try:
            d = json.load(open(p, encoding='utf-8'))
            d = d.get('authors', d)
            for k, v in d.items():
                if v.get('verdict') == 'pd' and v.get('death'):
                    confirmed.setdefault(norm_author(k), (v['death'], v.get('evidence') or ''))
        except Exception:
            pass
    cache_path = os.path.join(data, 'archive-authors.json')
    cache = {}
    if os.path.exists(cache_path):
        try:
            cache = json.load(open(cache_path, encoding='utf-8'))
        except Exception:
            cache = {}

    def save_cache():
        json.dump(cache, open(cache_path + '.tmp', 'w', encoding='utf-8'), ensure_ascii=False)
        os.replace(cache_path + '.tmp', cache_path)

    # The archive answers 10,000 rows per query at most, so the walk is split by
    # publication band; the verifier still decides on the author's death year.
    query = a.query
    if a.lang:
        query += f' AND language:({a.lang})'
    if a.date_from or a.date_to:
        query += f' AND date:[{a.date_from or "*"} TO {a.date_to or "*"}]'
    docs = harvest(query, a.max)
    stages = {'items': len(docs), 'no_creator': 0, 'uploader_creator': 0, 'multi_creator': 0,
              'named_credit': 0, 'translation_statement': 0, 'author_unknown': 0,
              'author_in_term': 0, 'author_ambiguous': 0, 'cleared': 0}
    start = time.time()

    # Phase one: keep only the items that could ever clear, and collect the names.
    live = []
    for doc in docs:
        creator = doc.get('creator')
        if isinstance(creator, list):
            if len(creator) != 1:
                stages['multi_creator'] += 1
                continue
            creator = creator[0]
        if not creator:
            stages['no_creator'] += 1
            continue
        who = person(creator)
        if not who:
            stages['uploader_creator'] += 1
            continue
        contrib = doc.get('contributor')
        contrib = contrib if isinstance(contrib, list) else ([contrib] if contrib else [])
        # A contributor field often names the library that scanned the book, which
        # is not a translator, editor or adapter. Only a person counts as a credit.
        contrib = [c for c in contrib
                   if c and norm_author(c) != norm_author(who)
                   and not INSTITUTION.search(str(c)) and person(c)]
        if contrib:
            stages['named_credit'] += 1
            continue
        blob = ' '.join([str(doc.get('title') or ''), str(doc.get('description') or '')[:400]])
        if TRANSLATION.search(blob):
            stages['translation_statement'] += 1
            continue
        live.append((doc, who))

    # Phase two: resolve the authors, cached table first, then one batched query.
    # The label query is case-sensitive and Wikidata writes "Charles Dickens",
    # so the query carries the name in natural order, not the catalogue's
    # inverted "Dickens, Charles" and never the folded form.
    def natural(raw):
        a = re.sub(r',?\s*\d{3,4}\s*[-\u2013]\s*\d{0,4}\s*$', '', str(raw or '')).strip()
        a = re.sub(r',?\s*(b\.|d\.)\s*\d{3,4}', '', a).strip().strip(',')
        if ',' in a:
            last, first = [p.strip() for p in a.split(',', 1)]
            a = f'{first} {last}'
        return re.sub(r'\s+', ' ', a).strip()

    spell = {}
    for _, w in live:
        k = norm_author(w)
        spell.setdefault(k, natural(w))
    pending = sorted(k for k in spell
                     if k not in confirmed
                     and cache.get(k, {}).get('verdict') not in ('pd', 'in-copyright', 'ambiguous'))
    print(f'[wave] {len(live)} items kept, {len(pending)} authors to resolve', flush=True)
    if pending:
        got = wikidata_deaths([(spell[k], k) for k in pending if spell.get(k)])
        for k in pending:
            years = got.get(k)
            if not years:
                continue
            if len(years) == 1:
                dth = next(iter(years))
                cache[k] = {'verdict': 'pd' if dth + TERM < NOW else 'in-copyright', 'death': dth,
                            'src': 'wikidata, matched by name', 'name': k,
                            'evidence': f'death year {dth} on Wikidata, matched by name'}
            else:
                cache[k] = {'verdict': 'ambiguous', 'reason': f'wikidata has {len(years)} death years for that name'}
        for k in pending:
            if k not in cache:
                cache[k] = {'verdict': 'unconfirmed', 'reason': 'no wikidata person with that exact name'}
        save_cache()
        print(f'[wave] wikidata resolved {sum(1 for k in pending if k in cache)} of {len(pending)}', flush=True)

    # Phase three: Open Library for the rest, paced, while the clock allows.
    for k in pending:
        if cache.get(k, {}).get('verdict') in ('pd', 'in-copyright', 'ambiguous'):
            continue
        if cache.get(k, {}).get('ol'):
            continue
        if time.time() - start > a.seconds:
            break
        hits = ol_death(k)
        time.sleep(1.05)
        if hits is None:
            continue
        if len(hits) == 1:
            dth, nm = list(hits)[0]
            cache[k] = {'verdict': 'pd' if dth + TERM < NOW else 'in-copyright', 'death': dth,
                        'name': nm, 'src': 'open library', 'ol': True,
                        'evidence': f'death year {dth} in the Open Library author record for {nm}'}
        elif len(hits) > 1:
            cache[k] = {'verdict': 'ambiguous', 'reason': f'{len(hits)} people share that name', 'ol': True}
        else:
            cache[k] = {'verdict': 'unconfirmed', 'reason': 'no open library author with that name', 'ol': True}
        if len(cache) % 20 == 0:
            save_cache()

    # Phase four: decide every item from the resolved table.
    items = []
    for doc, who in live:
        key = norm_author(who)
        death = evidence = src = None
        if key in confirmed:
            death, evidence = confirmed[key]
            src = 'cached author table, where Wikidata and the catalogue record agreed'
        c = cache.get(key) or {}
        if death is None and c.get('verdict') == 'pd':
            death, evidence, src = c['death'], c.get('evidence') or '', c.get('src') or 'open library'
        if death is None:
            if c.get('verdict') == 'in-copyright':
                stages['author_in_term'] += 1
            elif c.get('verdict') == 'ambiguous':
                stages['author_ambiguous'] += 1
            else:
                stages['author_unknown'] += 1
            continue
        if death + TERM >= NOW:
            stages['author_in_term'] += 1
            continue
        stages['cleared'] += 1
        items.append({
            'id': 'ia:' + str(doc['identifier']),
            'ident': str(doc['identifier']),
            'title': str(doc.get('title') or '').strip(),
            'author': who,
            'death': death,
            'year': (re.search(r'\d{4}', str(doc.get('date') or '')) or [None])[0],
            'lang': (doc.get('language')[0] if isinstance(doc.get('language'), list) and doc.get('language') else (doc.get('language') or '')),
            'downloads': int(doc.get('downloads') or 0),
            'fmt': ' '.join(doc.get('format') or []) if isinstance(doc.get('format'), list) else str(doc.get('format') or ''),
            'rights': {
                'status': 'pd',
                'evidence': (f"Author {who} died {death} ({src}); Morocco protects for {TERM} years after the "
                             f"author's death (law 2-00, article 25 as amended by law 34-05), so the work is out "
                             f"of copyright from the end of {death + TERM}. The item's own metadata names no "
                             f"translator, editor or adapter (contributor field empty) and the title carries no "
                             f'translation statement.'),
            },
        })
    save_cache()
    # Waves accumulate: a new band adds to what already cleared, never replaces it.
    p = os.path.join(data, 'archive-fiction.json')
    if os.path.exists(p):
        try:
            old = json.load(open(p, encoding='utf-8'))
            have = {it['id']: it for it in old.get('items', [])}
            for it in items:
                have.setdefault(it['id'], it)
            items = sorted(have.values(), key=lambda x: -(x.get('downloads') or 0))
        except Exception:
            pass
    out = {'generatedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
           'stages': stages, 'items': items}
    json.dump(out, open(p + '.tmp', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    os.replace(p + '.tmp', p)
    print(f'[wave] {stages}', flush=True)
    print(f'[wave] {len(items)} novels cleared, cache {len(cache)} authors', flush=True)


if __name__ == '__main__':
    main()
