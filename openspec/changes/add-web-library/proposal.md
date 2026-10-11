# Proposal

## Why

The reader shows at most 16 books per list and can't search. Users with larger libraries need a way to find any book they own and send it to the reader.

## What Changes

- Add a library view to the plugin's web card that lists every text book the user owns, following Litres' cursor pages. Responses too large for the device relay are saved to a temporary file on the SD card and read back.
- Filter the list by title or author in the browser.
- Hide books the reader can't open: PDF books, DRM-protected books and audiobooks.
- Show only books the user owns, so requesting a file link never takes a book through a subscription.
- Mark books that are already on the reader.
- Send selected books to the reader. Each send counts toward the per-book download limit, so the UI says so and asks before sending a book again.
- Extend the fake API with a large generated library to exercise paging.

## Capabilities

### New Capabilities

- `web-library`: browsing the whole Litres library and sending books to the reader from the web UI.

### Modified Capabilities

This path will exist once the earlier roadmap changes are archived:

- `fake-litres-api`: adds a large generated library.

## Impact

- Changes `litres/plugin.js` and adds tests.
- Uses the device's relay, download-to-SD and file-listing endpoints.
- Litres endpoints: the "my books" list and the file-link endpoint.

## Roadmap position

Step 4 of 5. Depends on `add-sign-in`; ordered after `add-reader-library`, whose download behaviour it reuses. Unblocks `prepare-release`.
