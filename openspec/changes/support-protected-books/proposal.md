# Proposal

## Why

Two kinds of books in a Litres library can't reach the reader: DRM-protected books, and books available only through a subscription, which Litres doesn't count as the user's own. The web UI card lists both without a Send button.

CrossPoint can open protected EPUB books in a way that never puts plain text on the SD card. A plugin hands the reader a book's content key through `POST /api/book-key`. The reader stores the key wrapped to that one device and decrypts the book's parts only as it reads them. A key can carry a due date. The reader enforces it against a clock that can't be set back, and refuses to open the book after that date. Subscription books, which a user may read only while subscribed, fit this model.

## What Changes

These changes apply only if Litres chooses to deliver books this way:

- The card sends a protected book: it saves the encrypted EPUB to `/Litres`, gets the book's key from Litres, and hands the key to the reader. A subscription book's key carries the date its access ends.
- The card shows when a subscription book's access ends. After that date, the firmware refuses to open it.
- Rows that today say "DRM-protected" or "Not your own book" offer Send for books Litres delivers this way.

What Litres would need to provide:

- The book as an EPUB whose protected parts use the encryption CrossPoint reads: OCF `encryption.xml` with AES-128-CBC.
- An endpoint that gives the book's 16-byte content key to a signed-in user who is entitled to it, together with the date access ends, if there is one.

Whether to do this is Litres' decision. The plugin never removes or works around DRM.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-library`: protected and subscription books can be sent, with their keys.
- `fake-litres-api`: serves protected test books and their keys.
- `contract-check`: covers the key request.
- `simulator-check`: the scripted check sends a protected book and opens it.

## Impact

- Changes `litres.crosspoint-plugin/plugin.js`, `litres.crosspoint-plugin/README.md`, the fake API, the contract check and the simulator check.
- External dependency: Litres delivering protected books in this form, and their keys. This is a business decision for Litres as much as an API change.
- The reader on its own still can't download these books, because a `device.json` download can't hand over a key.

## Roadmap position

Backlog, not scheduled. Depends on `add-web-library` and on Litres. Speculative: it records an option the firmware already supports.
