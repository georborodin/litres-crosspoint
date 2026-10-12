# Proposal

## Why

To sync anything about a book with Litres, such as where the user stopped reading, the reader has to know which Litres book a file on the SD card is. Nothing records that today: the file name holds only the author and the title.

CrossPoint has a convention for this, the book metadata sidecar: a small flat JSON file next to the book, `<book path>.meta.json`. The firmware hands its fields to `device.json` event handlers as `{meta.KEY}`. It also adds them to KOSync progress uploads when the reader's "Send Document Metadata" setting is on.

## What Changes

- When the reader downloads a book, `device.json` writes a sidecar next to it with the book's Litres art id and file id under namespaced keys, such as `litres_art_id` and `litres_file_id`. The download template only sees the fields the catalog maps, and the art id isn't one of them today. It comes in through an item field the download doesn't otherwise use.
- When the web UI card sends a book, it writes the same sidecar.
- When the card loads the library, it writes the sidecar for each book on the reader that has none, so books downloaded before this change get one too.
- The card tells which books are on the reader by the art id in their sidecars, not only by file name. A book then stays marked as on the reader after a switch to another Litres site (`choose-litres-site`) changes its author's name, and with it the file name.
- The ids are written as JSON strings, because the firmware substitutes a float or a boolean as empty text.
- The README says what the sidecar holds, and that a KOSync server receives it when "Send Document Metadata" is on.

Browse Files lists only books and images, so the sidecars don't show up next to the books.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reader-downloads`: a download also writes the book's sidecar with its Litres ids.
- `web-library`: a send writes the sidecar, and loading the library writes the missing sidecars of books on the reader.
- `simulator-check`: the scripted check confirms the sidecar after the reader's download and after the card's send.

## Impact

- Changes `litres/device.json` (the catalog's fields and `download.sidecar`), `litres/plugin.js`, `litres/README.md` and the simulator check. The `device.json` test harness already models sidecars.
- No Litres API change.
- CrossPoint's option to move finished books to `/read` doesn't move the sidecar, so a moved book loses its ids.
- `device.json` has only one `download.sidecar`. `refresh-library-after-download` uses it to tell CrossPoint's Library that a downloaded book is new, until `move-library-refresh-upstream` moves that job into the firmware. If this change comes first, it takes the sidecar back. A book downloaded on the reader then shows in the Library only after **Refresh library**. Books sent from the card still show up on their own.

## Roadmap position

Backlog, not scheduled. Depends on `add-web-library`. Can start any time. `sync-reading-position` depends on it. Until `move-library-refresh-upstream`, another change uses `download.sidecar` (see Impact).
