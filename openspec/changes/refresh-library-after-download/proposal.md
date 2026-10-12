# Proposal

## Why

CrossPoint's Library doesn't list the books the plugin puts on the SD card. It lists books from an index it keeps on the card, and when it opens it rebuilds the index only if the index is missing, unreadable or marked stale. The firmware marks it stale by creating `/.crosspoint/library.dirty` after an OPDS download and after an upload on the web UI's Files page. It doesn't after a plugin's download on the reader or a transfer through `/api/fetch`, neither at the pinned firmware nor on `develop` on 2026-10-12. So a book downloaded on the reader or sent from the card shows in Browse Files at once, but Library leaves it out until the user chooses **Refresh library**. The README says so for sent books only. For books downloaded on the reader it mentions Browse Files alone.

The plugin can create the marker itself until the firmware does, which is `move-library-refresh-upstream`.

## What Changes

- On the reader, `device.json`'s `download.sidecar` creates the marker after each download that succeeds, a book downloaded again included. The firmware writes the sidecar only once the book's file is in place, so a failed download leaves the index as it was.
- On the web UI card, each send that saves the book's file then creates the marker with `api.writeFile`. A write the device refuses or doesn't answer is tried again, as the card's reads are. If it fails every time, the book still shows as on the reader, which it is, and only the Library refresh is lost.
- The README says that a book downloaded on the reader or sent from the card shows in Library the next time Library is opened. **Refresh library** stays as the fallback for a book Library doesn't list.
- The simulator check opens Library before the reader's download, on a card that holds another book, so an index is in place. It opens Library again after the download and after the card's send, and passes only when the rebuilt index lists the new book and the marker is gone.
- The test harness records the marker's path with the other firmware facts, and "Re-checking against newer firmware" in `docs/development.md` adds the Library's sources to the files it compares.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reader-downloads`: a downloaded book shows in the reader's Library the next time it opens, because the download marks the Library's index stale. The README says so.
- `web-library`: a sent book shows in the reader's Library the next time it opens, because the send marks the index stale. The README says so.
- `simulator-check`: the scripted check opens Library before the download, after it, and after the send.

## Impact

- Changes `litres/device.json`, `litres/plugin.js`, `litres/README.md`, `litres/manifest.json` (the next minor version), their tests, `test/harness/firmware.mjs`, `dev/simulator/check.mjs` and `docs/development.md`.
- No Litres API change, and no extra file link: marking the index costs no download.
- The marker's name is internal to the firmware, not part of the plugin interface. A firmware that renames it, or stops rebuilding the index because of it, brings the gap back without any error. `move-library-refresh-upstream` moves the job into the firmware, where it covers every plugin.
- **Sidecar slot.** `device.json` has only one `download.sidecar`, and this change takes it. `add-book-sidecar` needs it for each book's `<book>.meta.json`. Until `move-library-refresh-upstream` frees it, whichever of the two comes second decides who has it. If `add-book-sidecar` takes it back, a book downloaded on the reader shows in Library only after **Refresh library**. Books sent from the card still show up on their own, because the card writes its marker with `api.writeFile`.
- **Simulator request race.** The card writes the marker right after a transfer, the moment the simulator's web server is likeliest to lose a request's query fields (see `fix-simulator-request-race`). Without its `path`, the device refuses the write. The card's second try comes a second later, so the race alone shouldn't fail "web UI send". Elsewhere the check stays as flaky as it is until that change lands.
- Opening Library after a download or a send now rebuilds the index first, behind "Reading your books...", as it does after an OPDS download or an upload. The rebuild walks the SD card, and reads the metadata of the new books only.

## Roadmap position

Backlog, not scheduled. Depends on `add-web-library`. Can start any time. `move-library-refresh-upstream` depends on it. Shares `download.sidecar` with `add-book-sidecar` (see Impact).
