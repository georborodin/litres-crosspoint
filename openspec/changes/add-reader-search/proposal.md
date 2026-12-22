# Proposal

## Why

The reader can't search the user's books. The README lists this as a known gap, and finding a book means paging through a list, 16 books at a time, or turning to the web UI.

The firmware already supports on-device search for JSON catalogs (`browse.search`). It opens the on-device keyboard, runs the catalog request again with the typed text as `{query}`, and pages the results. The server does the matching, and a search always spans the whole catalog, not the list on screen. Litres' public search covers its whole store, though, so its results would include books the user doesn't own and can't download.

## What Changes

Once the dependency below exists:

- The reader's catalog offers search over the user's text books. Selecting a result downloads it, as from any list.
- The README no longer lists missing search as a known gap.

What Litres needs to add:

- A text search on the "my books" list: a parameter carrying the search text, matched against title and author. It keeps the list's other filters, such as text books only, and its paging.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reader-catalog`: the reader searches the user's books.
- `reader-downloads`: the README's known gaps drop the missing search.
- `fake-litres-api`: the "my books" list takes the search parameter.
- `contract-check`: covers a search request.
- `simulator-check`: the scripted check runs a search.

## Impact

- Changes `litres.crosspoint-plugin/device.json` (a `browse.search` block), `litres.crosspoint-plugin/README.md`, the fake API, the contract check and the simulator check.
- External dependency: the search parameter, to be contributed to the Litres API.

## Roadmap position

Backlog, not scheduled. Depends on `add-reader-library` and on the Litres search parameter. Pages its results the way `page-reader-lists` pages the lists.
