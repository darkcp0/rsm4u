# RSM4U — free books & novels

A Netflix-style library of free books, in English and Arabic. Live at
**https://darkcp0.github.io/rsm4u/**

## What is here

| File | What it does |
| --- | --- |
| `index.html` | The site: hero, rows, browse, search, book pages |
| `app.js` | Rows, real search, detail pages, the "My library" shelf |
| `styles.css` | All styling (dark catalogue UI, RTL-ready) |
| `i18n.js` | English and Arabic strings, language switch |
| `library.js` | "My library": books kept in this browser only (IndexedDB) |
| `reader.html` | The in-site reader (Gutenberg text, your PDFs and EPUBs) |
| `admin.html`, `admin.js` | Admin page |
| `books.json` | The catalogue, rebuilt every day by the GitHub Action |
| `meta.json` | Last run of the daily job |
| `overrides.json` | Admin edits to public entries |
| `scripts/daily.mjs` | The catalogue builder |
| `.github/workflows/daily-books.yml` | Runs the builder every day at 05:17 UTC |

## Sources, and what may be shown in full

* **Project Gutenberg** — public-domain books. These can be read in full in the
  browser, and the EPUB and plain text are linked.
* **Open Library** — the wider catalogue and the live search. Titles that are
  still in copyright are shown as metadata only: cover, author, year and a
  description, with a link to Open Library. Their full text is never stored or
  served here.

No API key is needed for either source.

## The daily additions

`.github/workflows/daily-books.yml` runs `scripts/daily.mjs` every day. The
script:

1. reads the Project Gutenberg top-100 list and the full Gutenberg catalogue,
2. adds up to 24 public-domain books that are not in the catalogue yet,
3. refreshes the Open Library trending list and the subject shelves,
4. rewrites `books.json` and `meta.json` and commits them.

GitHub Pages then serves the new catalogue. Run it by hand any time from the
**Actions** tab (workflow "Daily catalogue" → Run workflow), or locally:

```bash
node scripts/daily.mjs --root . --new 24
```

## Admin page

`admin.html` (also linked discreetly in the site footer).

* **My library** — pick PDF or EPUB files from your device. They are stored in
  this browser only (IndexedDB): never uploaded, never committed, and no other
  visitor can see them. Remove them from the same page.
* **Public catalogue** — change the title, description or cover of any public
  entry, or hide it. Saved to `overrides.json` in this repository, so it applies
  for every visitor. This needs a GitHub fine-grained token with
  **Contents: Read and write** on this repository, pasted on the page. The token
  is kept in memory for the tab only and is never written to storage, because
  every project on `darkcp0.github.io` shares one origin.

## Deployment

GitHub Pages, branch `main`, folder `/` (root). No build step: the files are
served as they are.
