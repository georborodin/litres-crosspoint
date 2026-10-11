# Proposal

## Why

The reader shows at most 16 books per list and can't search. Users with larger libraries need a way to find any book they own and send it to the reader. The plugin's card in the web UI can do what `device.json` can't: follow Litres' cursor pages to the end, filter in the browser, and see which books are already on the SD card.

## What Changes

- Add a library to the plugin's card in the web UI. On request, it loads every text book in Litres' "my books" list and in the archive, following the cursor pages to the end. "My books" leaves archived books out, so the archive is loaded too.
- Load 100 books per request. A page that size is far over the device relay's 32 KB limit, so the device saves each page to a temporary file on the SD card, the card reads it back, and the file is deleted afterwards.
- Search the loaded library by title or author in the browser, with no request to Litres.
- List every text book, but offer Send only for books the plugin can deliver as EPUB. Books in Litres' own format and EPUB books can be sent. The other books are listed with the reason and no Send button: books in other formats, such as PDF books, DRM-protected books, books without a file yet, such as pre-orders, and books that Litres doesn't mark as the user's own. Excluding the last kind means a file link never takes a book through a subscription. Production marks the user's own books with `my_art_status` 1, as the developer's library showed during apply.
- Mark books that are already on the reader: files in `/Litres` under the name the reader gives them. A name the reader refuses because it holds `..` has its runs of dots replaced by `_`, so the card can send books the reader can't download.
- Send a book to the reader: the same EPUB link, folder and file name as the reader's own download, so either side replaces the same file. Each send uses one of the book's downloads, so the card says so, and asks before sending a book that is already on the reader.
- Extend the fake API with a larger generated library, kept out of the default. It spans several pages and includes each kind of book the card can't send.
- Extend the production check with the card's page size and with following a next page.
- Extend the simulator check with loading the library on the card and sending a book from it.
- Stop the card from sending its requests to production's address when it can't read `config.json`. A failed read is tried again, and if it keeps failing the card says so and contacts no server. A settings file that is missing or holds no valid address gets a message and Restore default. A session file the card can't read isn't taken for signed out.
- Describe the library in the README, and bump the plugin to 0.4.0.

## Capabilities

### New Capabilities

- `web-library`: the card's view of the whole Litres library: loading, search, which books can be sent, marks for books on the reader, and sending books to the reader.

### Modified Capabilities

- `fake-litres-api`: adds a generated library with more books than one page holds, including books the card can't send.
- `contract-check`: covers the card's list requests and their next pages.
- `simulator-check`: the scripted check covers the card's library and a send, and the interactive run can use the generated library.
- `plugin-settings`: the card sends requests only to an address its settings file holds.
- `sign-in`: a session file the card can't read isn't taken for signed out.

## Impact

- Changes `litres/plugin.js`, `litres/README.md` and `litres/manifest.json`. `litres/device.json` doesn't change.
- Changes the fake API, the contract check, the `plugin.js` harness, the simulator check and `docs/development.md`.
- Device endpoints the card starts using: download to the SD card (`api.fetchToSd`), the file listing and file deletion.
- Litres endpoints: the "my books" and archive lists at 100 books per page, and the file-link endpoint.
- Every send counts against the book's download limit on Litres.

## Roadmap position

Step 4 of 5. Depends on `add-sign-in`, and on `add-reader-library`, whose file link, folder and file names it reuses. Unblocks `prepare-release`.
