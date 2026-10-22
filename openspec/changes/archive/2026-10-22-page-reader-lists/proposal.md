# Proposal

## Why

Each list on the reader shows only its first 16 books and offers no next page (see `reader-catalog`'s "At most one page"). The firmware pages a catalog by page number, filling `{page}` and `{limit}` into the request. Litres' "my books" lists paged only by cursor: each page links to the next. The firmware can't do arithmetic or follow a link from a response, so it couldn't ask for a second page.

Litres now also pages the four lists by page number, in production since 2026-10-22. A request names a page number and a page size, and page N starts right after the last book of page N−1. The page size is its own parameter, so the extra book the firmware's `{limit}` asks for, to learn whether a next page exists, doesn't shift where the next page starts.

## What Changes

- The reader asks for each of the four lists by page number, 16 books a page. Each list offers a next page while more books exist, and a previous page after the first, the way the firmware pages other catalogs, so the reader reaches every book.
- The README describes the pages, says that a book can repeat or be skipped at a page boundary when the list changes in between, and its known gaps drop the 16-book limit. The reader still has no search.
- The fake API pages the four lists by page number as production does, with production's validation errors, alongside its cursors.
- The contract check sends the reader's new requests, the second page of each list, and a page number production must refuse, which shows that production still pages by page number.
- The scripted simulator check goes to Recent's second page and back.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reader-catalog`: lists page past their first 16 books.
- `reader-downloads`: the README's known gaps drop the 16-book limit.
- `fake-litres-api`: pages the four lists by page number as production does.
- `contract-check`: covers the reader's page-number requests, a second page of each list, and a refused page number, and counts production's key paths below a list the fake returned empty instead of listing them.
- `simulator-check`: the scripted check goes to a second page of Recent and back.

## Impact

- Changes `litres/device.json`, `litres/README.md`, `litres/manifest.json` (the next minor version), their tests, `dev/fake-litres/`, `dev/contract-check/`, `dev/simulator/check.mjs` and `docs/development.md`.
- Needs Litres' page-number paging, which production serves since 2026-10-22. Without it, production would ignore the page number and every page would repeat the first; the contract check's refused page number catches that.
- No firmware change: the pinned firmware and the current one both page this way.
- Edits the same files as `prepare-release` and `move-library-refresh-upstream`, so they land one after the other.

## Roadmap position

Backlog, taken up once Litres' page-number paging reached production. Depends on `add-reader-library`. `add-reader-search` pages its results the same way.
