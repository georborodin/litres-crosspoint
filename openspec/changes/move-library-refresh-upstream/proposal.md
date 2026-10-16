# Proposal

## Why

CrossPoint's Library lists the books on the SD card from an index it keeps on the card, and rebuilds the index when the Library opens only if the index is missing or marked stale. The firmware marks it after an OPDS download and after an upload on the web UI's Files page, by creating `/.crosspoint/library.dirty`. It doesn't mark it after any of the four ways a plugin puts a file on the card: a download on the reader, a transfer through `/api/fetch`, a write through `/api/plugin-fs`, and the `download` event handler. This plugin puts its books on the card the first two ways. The marker came with [crosspoint-reader#3608](https://github.com/crosspoint-reader/crosspoint-reader/pull/3608), merged on 2026-09-21. The SD plugin system, [crosspoint-reader#3114](https://github.com/crosspoint-reader/crosspoint-reader/pull/3114), was merged nine days later without using it. On `develop` on 2026-10-15, none of the four marked the index yet, as [crosspoint-reader#3996](https://github.com/crosspoint-reader/crosspoint-reader/issues/3996) reports.

`refresh-library-after-download` works around this in the plugin: a download on the reader and a send from the card create the marker themselves. That relies on a file name internal to the firmware. It also takes the only `download.sidecar` that `device.json` has, which `add-book-sidecar` needs for the book's Litres ids. The fix belongs in the firmware, where it covers every plugin that downloads books, not only this one. The sooner it lands, the fewer firmware builds lack it: no CrossPoint release has the plugin system yet, because 1.6.5 shipped on 2026-09-27, before it.

## What Changes

- Outside this repository: [crosspoint-reader#3997](https://github.com/crosspoint-reader/crosspoint-reader/pull/3997) fixes the firmware. It was sent against `develop` on 2026-10-16.
  - All four ways mark the index stale once a book file is completely in place. These don't mark it: a transfer's unfinished segments, a failed transfer, a file that isn't a book, and anything in a hidden folder.
  - The Library's scan, web uploads and the plugin paths share one rule for what counts as a book file. The file must have a book extension (`.epub`, `.txt`, `.md` or `.xtc`), and no part of its path may be hidden. This plugin's books, `.epub` files in `/Litres`, pass the rule.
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

- Outside this repository: [crosspoint-reader#3997](https://github.com/crosspoint-reader/crosspoint-reader/pull/3997), which crosspoint-reader's maintainers review and schedule.
- In this repository: the firmware pin in `test/harness/firmware.mjs`, the simulator pin in `dev/simulator/lib.mjs` if the newer firmware needs a newer simulator, `litres/device.json`, `litres/plugin.js`, and their tests.
- No Litres API change.
- Firmware builds from before the fix lose the automatic refresh once the workaround is dropped. **Refresh library**, the fallback the README gives, still works on them.

## Roadmap position

Backlog, not scheduled. Depends on `refresh-library-after-download` and on the firmware fix, [crosspoint-reader#3997](https://github.com/crosspoint-reader/crosspoint-reader/pull/3997), sent on 2026-10-16. Dropping the workaround waits until that PR is merged. This change gives the sidecar slot back to `add-book-sidecar`.
