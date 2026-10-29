# Proposal

## Why

The reader's four lists ask Litres for text books (`art_groups=1`), and Litres counts PDF books among them. A PDF can't be downloaded as EPUB. Selecting one on the reader can use up one of the book's downloads before the download fails. `device.json` can't drop items from a list, so only Litres can leave these books out.

Litres has added an `art_types` filter to the four "my books" lists (2026-10-28). It takes art type numbers, repeated, and keeps only books of those types. It filters before it cuts a page, so pages stay full and page numbers still line up. The reader can now ask for exactly the two types Litres delivers as EPUB: books in Litres' own format (`art_type` 0) and EPUB books (`art_type` 24).

## What Changes

- The reader asks for each of its four lists with `art_types=0&art_types=24` in place of `art_groups=1`. PDF books leave all four lists, and so does any other text type Litres can't deliver as EPUB. Audiobooks stay out.
- The switch waits until production takes `art_types` on all six of the plugin's API hosts. Before that, Litres ignores the parameter, and a list without `art_groups` would show every type, audiobooks included.
- The README says which books the reader lists, and that the web UI card still lists PDF books, marked "Not available as EPUB". Its known gaps drop PDF books.
- The fake API filters the four lists by `art_types` as production does, with production's 422 for a value that isn't an art type. Its request log keeps every value of a repeated parameter.
- The contract check sends the reader's new requests. It also sends an `art_types` value that production refuses once it takes the filter, so a run fails while production ignores it.
- The scripted simulator check passes only when the reader asks for its lists with both `art_types` values and no `art_groups`.
- The web UI card is unchanged. It keeps asking for text books and lists PDF books with the reason it can't send them.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reader-catalog`: the four lists hold only books in Litres' own format and EPUB books, and the README says so.
- `reader-downloads`: the README's known gaps drop PDF books.
- `fake-litres-api`: the four lists take `art_types`, with production's validation error, and the request log keeps repeated parameters.
- `contract-check`: the reader's list requests carry `art_types`, and a refused `art_types` value shows whether production takes the filter.
- `simulator-check`: the reader-lists step checks the `art_types` values in each list request.

## Impact

- Changes `litres/device.json`, `litres/README.md` and `litres/manifest.json` (the next minor version), with their tests. Also changes `dev/fake-litres/`, `dev/contract-check/registry.mjs`, `dev/simulator/check.mjs` and `docs/development.md`.
- Needs `art_types` in production on all six API hosts before it lands. Litres has added it. Whether production serves it on every host isn't confirmed yet, and the contract check's refused value is the gate.
- No firmware change. The firmware sends a list's URL as written, repeated keys included.
- `device.json` grows by 48 bytes, to about 2.1 KB of the firmware's 8 KB.
- Edits the same files as `add-not-started-list` and `add-reader-search` (`device.json`, the README, the fake, the contract check), and `fix-simulator-request-race` (`dev/simulator/check.mjs`, `docs/development.md`). They land one after the other. Lists and searches added later should carry the same `art_types`.

## Roadmap position

Backlog, taken up now that Litres has the filter. Depends on `add-reader-library` and `page-reader-lists` (both done), and on `art_types` reaching production on every host. It lands before `add-not-started-list` and `add-reader-search` if they come later, so their new requests start from the filtered URLs.
