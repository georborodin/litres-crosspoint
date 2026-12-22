# Proposal

## Why

Moving a book to the archive on Litres is how a user takes it out of their books: Litres' own "my books" list leaves it out from then on. The plugin shows the archive anyway, in two places. The reader has a fourth list, Archive, and the web UI card loads the archive into its library, with an Archive shelf and "(archived)" after each such book. The developer has decided that the plugin stops showing the archive anywhere, so a book the user put away stays away, on the reader and on the card alike.

## What Changes

- The reader offers three lists: **Recent**, **Reading now** and **Finished**. The Archive list goes from `litres/device.json`.
- The web UI card stops loading `/users/me/arts/archive`. Its library is Litres' "my books" alone, and Litres' Reading now and Finished lists still mark the books in it.
  - The **Archive** shelf goes, and so does "(archived)" after a title.
  - **Recently acquired** is "my books" in Litres' order, without the archive after it.
  - **Not started** holds the books in neither Reading now nor Finished, with no exception for the archive.
  - The code that only served archived books goes: the `archived` field of a book, the archive's entry in the card's lists, and the shelf rule that kept an archived book on Archive.
- A book the user archived shows nowhere in the plugin, and taking it out of the archive on Litres brings it back. For a book that is also in the user's Reading now or Finished list: the fake models production with one reading state per book, so Litres lists an archived book in neither, and the plugin shows it in neither. The card leaves out any book of those two lists that "my books" doesn't hold, as it already does for a book read through a subscription, so the card never shows an archived book even where Litres would list one. Production couldn't confirm the model: the developer's archive is empty.
- The README says three lists everywhere it said four, drops the Archive list, the Archive shelf and "(archived)", and says plainly that archived books don't show in the plugin and that taking a book out of the archive on Litres brings it back.
- The fake API keeps its archive list, which models production. Its generated book that isn't the user's own moves from the archive to "my books", so the card still meets each kind of book it can't send.
- The contract check stops sending the four archive requests the plugin no longer sends: the reader's Archive pages, with and without a session, and the card's archive page.
- The scripted simulator check opens three lists in "reader lists". In "web UI library", the card loads "my books", Reading now and Finished, shows four shelves, and lists no archived book.
- The plugin goes to 0.12.0, after `move-to-crosspoint-2-1`'s 0.11.0.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reader-catalog`: three lists instead of four, no Archive list, and no archived book in any list, with the README saying so.
- `web-library`: the library is "my books" alone, with four shelves, no archive in the sort order or on the rows, and the README saying that archived books aren't listed.
- `contract-check`: the reader's lists are three, and the card's library pages are "my books" alone.
- `simulator-check`: the scripted check opens three lists, and the card's library step expects no archive.
- `fake-litres-api`: an archived book is in neither Reading now nor Finished, as the fake models production, and the kinds of book the card can't send are all in "my books".

## Impact

- Changes `litres/device.json`, `litres/plugin.js`, `litres/README.md` and `litres/manifest.json`, with their tests. Also changes `dev/fake-litres/state.mjs`, `dev/contract-check/registry.mjs`, `dev/simulator/check.mjs` and `docs/development.md`.
- No Litres API change, and nothing new sent to Litres. The card sends one list fewer each time it loads the library.
- A reader with an older version of the plugin keeps its Archive list until the plugin is updated. Nothing on the SD card changes, and the session is kept.
- `device.json` gets 131 bytes smaller, 1,979 bytes of the firmware's 8 KB.
- Builds on `exclude-pdf-books` (#32), which rewrote the four list URLs, and on `move-to-crosspoint-2-1` (#34), which moved them to a literal `limit=17`, put the card on the web UI's Plugins page and took the plugin to 0.11.0. Both have merged. `add-not-started-list` planned a fifth list; its proposal now says three lists and a fourth.

## Roadmap position

Decided by the developer on 2026-12-22, and taken up at once, after `exclude-pdf-books` merged. Depends on `add-reader-library` and `add-web-library`, which brought the archive in, and on `enrich-web-library`, which added the shelves.
