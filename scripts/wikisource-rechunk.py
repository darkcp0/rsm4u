#!/usr/bin/env python3
"""Re-cut the saved Wikisource texts into upload-sized chunks, without refetching."""
import importlib.util
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('ws', os.path.join(HERE, 'wikisource-harvest.py'))
ws = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ws)

data = 'data'
outdir = os.path.join(data, 'wikisource')
store = json.load(open(os.path.join(data, 'wikisource.json'), encoding='utf-8'))
for w in store['works']:
    slug = w['id'].split(':', 1)[1]
    master = os.path.join(outdir, slug + '.txt')
    if not os.path.exists(master):
        print('missing master', slug)
        continue
    text = open(master, encoding='utf-8').read()
    files = ws.write_chunks(text, outdir, slug)
    json.dump({'id': w['id'], 'title': w['title'], 'author': w.get('author') or '', 'pages': w.get('pages'),
               'chars': len(text), 'chunkBytes': ws.CHUNK_BYTES, 'chunks': files,
               'licence': w.get('licence', 'GFDL'), 'sourceUrl': w.get('sourceUrl')},
              open(os.path.join(outdir, slug + '.index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    w['index'] = f'data/wikisource/{slug}.index.json'
    w['chunks'] = [c['file'] for c in files]
    w['chars'] = len(text)
    print(f'{w["title"]}: {len(files)} chunks, largest {max(c["bytes"] for c in files)} bytes')
json.dump(store, open(os.path.join(data, 'wikisource.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
