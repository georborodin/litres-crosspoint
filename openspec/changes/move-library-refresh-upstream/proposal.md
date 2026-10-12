# Proposal

## Why

CrossPoint's Library lists the books on the SD card from an index it keeps on the card, and rebuilds the index when the Library opens only if the index is missing or marked stale. The firmware marks it after an OPDS download and after an upload on the web UI's Files page, by creating `/.crosspoint/library.dirty`. It doesn't mark it after a plugin's download on the reader, or after a plugin's transfer through `/api/fetch`. The marker came with [crosspoint-reader#3608](https://github.com/crosspoint-reader/crosspoint-reader/pull/3608), merged on 2026-09-21. The SD plugin system, [crosspoint-reader#3114](https://github.com/crosspoint-reader/crosspoint-reader/pull/3114), was merged nine days later without using it. On `develop` on 2026-10-12, neither path marks the index yet.

`refresh-library-after-download` works around this in the plugin: a download on the reader and a send from the card create the marker themselves. That relies on a file name internal to the firmware. It also takes the only `download.sidecar` that `device.json` has, which `add-book-sidecar` needs for the book's Litres ids. The fix belongs in the firmware, where it covers every plugin that downloads books, not only this one. The sooner it lands, the fewer firmware builds lack it: no CrossPoint release has the plugin system yet, because 1.6.5 shipped on 2026-09-27, before it.

## What Changes

- Outside this repository: a PR to crosspoint-reader, against `develop`, that marks the Library index stale when a plugin puts a book on the card.
  - The on-device catalog marks it once a download is in place, next to where it already clears the book's cache, as the OPDS browser does.
  - `/api/fetch` marks it once a transfer has replaced its destination, for book files only (`.epub`, `.txt`, `.md` and `.xtc`, as uploads do), because plugins install their own files through the same endpoint.
  - The PR leaves the book's cache alone. Whether a transfer should clear it is a question for `explain-download-again`.
- Once the PR is merged: move the firmware pin to a commit that has the fix, and re-check it as "Re-checking against newer firmware" in `docs/development.md` describes.
- Then drop the workaround: the `download.sidecar` in `device.json`, the card's marker write after a send, and their tests. The README stays as it is, because the Library behaves the same. The simulator check's Library steps stay too, and from then on they check the firmware's own marker.
- `download.sidecar` is free again for `add-book-sidecar`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reader-downloads` and `web-library`: requirements of `refresh-library-after-download` that have the plugin create the marker are dropped, or say the firmware creates it. A downloaded or sent book still shows in the Library as before.

## Impact

- Outside this repository: a firmware PR, which crosspoint-reader's maintainers review and schedule.
- In this repository: the firmware pin in `test/harness/firmware.mjs`, the simulator pin in `dev/simulator/lib.mjs` if the newer firmware needs a newer simulator, `litres/device.json`, `litres/plugin.js`, and their tests.
- No Litres API change.
- Firmware builds from before the fix lose the automatic refresh once the workaround is dropped. **Refresh library**, the fallback the README gives, still works on them.

## Roadmap position

Backlog, not scheduled. Depends on `refresh-library-after-download`. The PR to crosspoint-reader can be sent any time. Dropping the workaround waits until it is merged. This change gives the sidecar slot back to `add-book-sidecar`.
