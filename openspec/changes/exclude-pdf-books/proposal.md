# Proposal

## Why

Litres' "text books" group includes PDF books, and CrossPoint's `device.json` can't filter list items. Tapping a PDF on the reader uses up one of that book's downloads and then fails, because PDF books have no EPUB version.

## What Changes

- Once Litres' "my books" lists can exclude PDF books, request the reader's lists without them.
- Remove the PDF caveat from the README.
- Mirror the new filter in the fake API and cover it in the production check.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

These paths will exist once the earlier roadmap changes are archived:

- `reader-catalog`: the reader's lists no longer include PDF books.
- `fake-litres-api`: supports the new filter.
- `contract-check`: covers the new filter.

## Impact

- Changes `litres/device.json` and `litres/README.md`.
- External dependency: a filter on Litres' "my books" endpoints that excludes PDF books, to be contributed to the Litres API.

## Roadmap position

Backlog, not scheduled. Depends on `add-reader-library` and on the Litres API filter. Can start any time after both exist.
