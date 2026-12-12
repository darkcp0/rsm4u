#!/usr/bin/env python3
"""Parse the complete Project Gutenberg RDF catalogue for edition credits."""
import argparse
import json
import re
from pathlib import Path
import tarfile
import xml.etree.ElementTree as ET

D = '{http://purl.org/dc/terms/}'
P = '{http://www.gutenberg.org/2009/pgterms/}'
R = '{http://www.w3.org/1999/02/22-rdf-syntax-ns#}'
M = '{http://id.loc.gov/vocabulary/relators/}'
A = '{http://purl.org/dc/dcam/}'

def parse(raw):
    book = ET.fromstring(raw).find(P+'ebook')
    if book is None: return None
    m = re.fullmatch(r'ebooks/(\d+)', book.get(R+'about',''))
    if not m: return None
    get = lambda e, tag: ' '.join(e.findtext(tag, '').split())
    creators = [{'name': get(a,P+'name'), 'death': get(a,P+'deathdate')} for a in book.findall(D+'creator/'+P+'agent')]
    roles = [e.tag[len(M):] for e in book if e.tag.startswith(M)]
    def subjects(scheme):
        return [get(e,R+'value') for e in book.findall(D+'subject/'+R+'Description') if any(x.get(R+'resource','').endswith('/'+scheme) for x in e.findall(A+'memberOf'))]
    return str(int(m.group(1))), {
        'creditsChecked': True, 'title': get(book,D+'title'), 'creators': creators,
        'languages': [get(e,R+'value') for e in book.findall(D+'language/'+R+'Description')],
        'subjects': subjects('LCSH'), 'classes': subjects('LCC'),
        'namedRoles': sorted(set(roles)),
        'unparsedContributors': bool(book.findall(D+'contributor')),
    }

def main():
    p=argparse.ArgumentParser();p.add_argument('archive');p.add_argument('out');a=p.parse_args(); out=Path(a.out)
    store={};errors=0
    with tarfile.open(a.archive,'r|bz2') as tf:
        for m in tf:
            if not m.isfile() or not m.name.endswith('.rdf') or m.size > 2_000_000: continue
            try: v=parse(tf.extractfile(m).read())
            except (ET.ParseError, ValueError, OSError):errors+=1;continue
            if v: store[v[0]]=v[1]
    if len(store)<50000 or errors>100: raise RuntimeError(f'Incomplete credits: {len(store)} records, {errors} parse failures')
    tmp=out.with_suffix('.tmp');tmp.write_text(json.dumps(store,ensure_ascii=False,separators=(',',':')),encoding='utf-8');tmp.replace(out)
    print(f'Parsed {len(store)} editions; {errors} XML records fail closed')
if __name__=='__main__': main()
