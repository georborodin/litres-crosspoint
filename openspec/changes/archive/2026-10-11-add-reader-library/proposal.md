# Proposal

## Why

After `add-sign-in` the reader can list recent books but can't download them. The reader should work on its own: open the plugin, pick a book, read it.

## What Changes

- Show four lists on the reader: Recent, Reading now, Finished and Archive. Each shows the list's first 16 books, because the firmware pages by page number while Litres pages by cursor.
- With the lists in place, opening the plugin while signed out goes straight to the sign-in code. The firmware skips its "not signed in" screen for catalogs with lists.
- Download a book as EPUB: the item's `release_file_id` goes into one API call that returns a signed file link, and the reader saves the file to `/Litres/` as `<author> - <title>.epub`.
- Keep Cyrillic in file names. Document that showing Cyrillic titles on the reader needs a Cyrillic SD-card font.
- Request a file link only when the user downloads a book, because every link request counts toward Litres' per-book download limit. Document that downloading a book again uses another download.
- Document the known gaps in the README: PDF and DRM-protected books appear in the lists but can't be downloaded as EPUB, and the reader has no search.
- Extend the fake API with the other three lists, reading states for its books, file links, a file server and a per-book download limit.
- Extend the production check to the four lists and the file-link endpoint. It requests a link for one of the developer's books only when explicitly asked, because each link counts as a download.
- Extend the simulator check with the lists and a download.

## Capabilities

### New Capabilities

- `reader-downloads`: downloading books from Litres to the reader as EPUB files.

### Modified Capabilities

- `reader-catalog`: grows from one list to four.
- `sign-in`: opening the plugin signed out shows the sign-in code at once.
- `fake-litres-api`: adds the other three lists, reading states, file links, file downloads and the download limit.
- `contract-check`: covers the other three lists and the file-link endpoint, and, on request, a real file link. A list production returns empty is reported as not compared instead of failing.
- `simulator-check`: covers the lists and a download.

## Impact

- Changes `litres/device.json`, `litres/README.md` and `litres/manifest.json`.
- Changes the fake API, the contract check, the `device.json` checker, the simulator check and `docs/development.md`.
- Litres endpoints: the four "my books" lists and the file-link endpoint. Files are served from `content.litres.ru`.
- Every download counts against the user's per-book download limit on Litres.

## Roadmap position

Step 3 of 5. Depends on `add-sign-in`, and uses the simulator check from `add-simulator-check`. Unblocks real use on the reader. `add-web-library` reuses its download behaviour, and the backlog change `exclude-pdf-books` builds on it.
