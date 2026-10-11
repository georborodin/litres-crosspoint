# Proposal

## Why

The web UI card lists the library as plain text: title, author, and whether a book is archived. The pages it already loads from Litres carry much more about each book: a cover, how far the user has read, when they last read it, and its series and number in that series. A library of hundreds of books is hard to scan without them.

## What Changes

- Each row shows the book's cover as a small thumbnail. The browser loads it straight from Litres' public cover address, not through the reader. Without a cover, or without internet access in the browser, the row shows no image.
- Each row shows how far the user has read, and "Finished" for a book they've finished.
- Each row shows the book's series and its number in the series, when it has one.
- The card filters the library by shelf: All, Reading now, Not started, Finished and Archive.
- The card sorts the library by recently acquired (today's order), recently read, title, or author.
- On request, a book shows its details: annotation, genres, year, and the size of its EPUB file. This asks Litres about that one book and requests no file link.
- The fake API's book records match production for every field the card uses. For example, the fake sets `is_finished` on every book today, so what production means by that field gets confirmed first.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-library`: rows show covers, reading progress and series; the card filters and sorts the library; a book shows its details.
- `fake-litres-api`: serves covers, book details and reading state the way production does.
- `contract-check`: covers the cover address and the book-details request.

## Impact

- Changes `litres/plugin.js`, `litres/README.md`, the fake API and the contract check.
- No Litres API change expected. Still to confirm in production: the public address covers are served from, and which fields say that a book is finished and when it was last read. If list items don't say, loading the library also requests Litres' Reading now and Finished lists (see `design.md`, decision 1).
- The CrossPoint web UI at the pinned firmware sends no Content-Security-Policy, so the card can show images from another host.
- The browser contacts Litres' cover host directly, so covers need the browser to have internet access, which it may not have when it joins the reader's own hotspot.

## Roadmap position

Backlog, not scheduled. Depends on `add-web-library`. Can start any time. `show-litres-position` touches the same rows.
