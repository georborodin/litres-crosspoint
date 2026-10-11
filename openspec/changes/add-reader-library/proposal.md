# Proposal

## Why

After `add-sign-in` the reader can list recent books but can't download them. The reader should work on its own: open the plugin, pick a book, read it.

## What Changes

- Show four lists on the reader: Recent, Reading now, Finished and Archive. Each shows the list's first 16 books, because the firmware pages by page number while Litres pages by cursor.
- Download a book as EPUB: the item's `release_file_id` goes into one API call that returns a signed file link, and the reader saves the file to `/Litres/`.
- Keep Cyrillic in file names. Document that showing Cyrillic titles on the reader needs a Cyrillic SD-card font.
- Request a file link only when the user downloads a book, because every link request counts toward Litres' per-book download limit.
- Document the known gaps in the README: PDF books appear in the lists but can't be downloaded as EPUB, and the reader has no search.
- Extend the fake API with the four lists and their cursors, file links, a file server and a per-book download limit.
- Extend the production check to the four lists. It checks file links only when explicitly asked, because each link counts as a download.

## Capabilities

### New Capabilities

- `reader-downloads`: downloading books from Litres to the reader as EPUB files.

### Modified Capabilities

These paths will exist once the earlier roadmap changes are archived:

- `reader-catalog`: grows from one list to four.
- `fake-litres-api`: adds list cursors, file links, file downloads and the download limit.
- `contract-check`: covers the four lists and, on request, the file link.

## Impact

- Changes `litres/device.json` and `litres/README.md`.
- Litres endpoints: the "my books" lists and the file-link endpoint. Files are served from `content.litres.ru`.
- Every download counts against the user's per-book download limit on Litres.

## Roadmap position

Step 3 of 5. Depends on `add-sign-in`. Unblocks real use on the reader; the backlog change `exclude-pdf-books` builds on it.
