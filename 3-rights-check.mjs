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
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rights = require('./rights.js');

const args = process.argv.slice(2);
const rootAt = args.indexOf('--root');
const ROOT = path.resolve(rootAt >= 0 && args[rootAt + 1] ? args[rootAt + 1] : '.');

const data = JSON.parse(await readFile(path.join(ROOT, 'books.json'), 'utf8'));
const books = (data && data.books) || {};
const comics = Object.values(books).filter((b) => b && b.comic);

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
