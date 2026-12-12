#!/usr/bin/env node
/* Rights gate for the comics shelf.

   Runs in CI straight after the catalogue rebuild. It fails the build when a
   comic would serve the full reader without public-domain or Creative Commons
   evidence in its own archive metadata, or when a publisher, series or item
   that rights.js blocks is marked readable. The commit step runs after this, so
   a failing gate means nothing is committed and a blocked comic cannot come
   back on a later run.

   Usage: node rights-check.mjs [--root .]
*/
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rights = require('./rights.js');

const args = process.argv.slice(2);
const rootAt = args.indexOf('--root');
const ROOT = path.resolve(rootAt >= 0 && args[rootAt + 1] ? args[rootAt + 1] : '.');

/* The catalogue is sharded, so the gate reads every shard. books.json is only
   read when no shards exist (an older checkout). */
async function loadBooks() {
  const dir = path.join(ROOT, 'data', 's');
  const out = [];
  if (existsSync(dir)) {
    for (const f of (await readdir(dir)).filter((n) => n.endsWith('.json')).sort()) {
      const rows = JSON.parse(await readFile(path.join(dir, f), 'utf8'));
      if (Array.isArray(rows)) out.push(...rows);
    }
    return out;
  }
  const data = JSON.parse(await readFile(path.join(ROOT, 'books.json'), 'utf8'));
  return Object.values((data && data.books) || {});
}

const books = await loadBooks();
const comics = books.filter((b) => b && b.comic);

const problems = [];
let readable = 0;

for (const b of comics) {
  const id = b.ident || b.id;
  const r = b.rights || null;
  if (!rights.allowsReader(b)) continue;
  readable++;

  if (!r || (r.status !== 'pd' && r.status !== 'cc') || !r.evidence) {
    problems.push(id + ': reader open with no stored licence verdict');
    continue;
  }
  const blocked = rights.blockReason(b, null);
  if (blocked) problems.push(id + ': reader open on a blocked item (' + blocked + ')');
}

const metadataOnly = comics.length - readable;
console.log('comics: ' + comics.length + ' · reader: ' + readable + ' · metadata-only: ' + metadataOnly);

if (problems.length) {
  console.error('Rights gate failed:');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('Rights gate passed.');
