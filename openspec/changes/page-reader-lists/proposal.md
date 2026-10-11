# Proposal

## Why

Each list on the reader shows only its first 16 books and offers no next page (see `reader-catalog`'s "At most one page"). The firmware pages a catalog by page number, filling `{page}` and `{limit}` into the request. Litres' "my books" lists page by cursor instead: each page links to the next. The firmware can't do arithmetic or follow a link from a response, so it can't ask for a second page.

## What Changes

Once either dependency below exists:

- Each list on the reader offers a next page, and a previous page after the first, the way the firmware pages other catalogs.
- The README no longer lists the 16-book limit as a known gap.

Either of these unblocks it:

- **Firmware:** cursor paging for JSON catalogs. For example, a `browse` setting that names where a response holds its next page's link or cursor, which the firmware then follows for the next page. This would help any service that pages by cursor.
- **Litres:** page-number paging on the "my books" lists. The request takes a page number and a page size, and page N starts right after the last book of page N−1. The page size has to be its own parameter. The firmware's `{limit}` asks for one book more than a page shows, to learn whether a next page exists, and that extra book must not shift where the next page starts.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reader-catalog`: lists page past their first 16 books.
- `reader-downloads`: the README's known gaps drop the 16-book limit.
- `fake-litres-api`: pages the way the chosen dependency requires.
- `contract-check`: covers a second page's request.
- `simulator-check`: the scripted check moves to a second page.

## Impact

- Changes `litres/device.json`, `litres/README.md`, the fake API, the contract check and the simulator check.
- External dependency: one of the two above, contributed to the CrossPoint firmware or to the Litres API.
- With the firmware route, readers on older firmware keep showing one page per list.

## Roadmap position

Backlog, not scheduled. Depends on `add-reader-library` and on either dependency above. `add-reader-search` pages its results the same way.
