# Proposal

## Why

CrossPoint's Library lists the books on the SD card from an index it keeps on the card, and rebuilds the index when the Library opens only if the index is missing or marked stale. The firmware marks it after an OPDS download and after an upload on the web UI's Files page, by creating `/.crosspoint/library.dirty`. It doesn't mark it after any of the four ways a plugin puts a file on the card: a download on the reader, a transfer through `/api/fetch`, a write through `/api/plugin-fs`, and the `download` event handler. This plugin puts its books on the card the first two ways. The marker came with [crosspoint-reader#3608](https://github.com/crosspoint-reader/crosspoint-reader/pull/3608), merged on 2026-09-21. The SD plugin system, [crosspoint-reader#3114](https://github.com/crosspoint-reader/crosspoint-reader/pull/3114), was merged nine days later without using it. On `develop` on 2026-10-15, none of the four marked the index yet, as [crosspoint-reader#3996](https://github.com/crosspoint-reader/crosspoint-reader/issues/3996) reports.

`refresh-library-after-download` works around this in the plugin: a download on the reader and a send from the card create the marker themselves. That relies on a file name internal to the firmware. It also takes the only `download.sidecar` that `device.json` has, which `add-book-sidecar` needs for the book's Litres ids. The fix belongs in the firmware, where it covers every plugin that downloads books, not only this one. The sooner it lands, the fewer firmware builds lack it: no CrossPoint release has the plugin system yet, because 1.6.5 shipped on 2026-09-27, before it.

## What Changes

- Outside this repository: [crosspoint-reader#3997](https://github.com/crosspoint-reader/crosspoint-reader/pull/3997) fixes the firmware. It was merged into `develop` on 2026-10-16, as `09fedb9`.
  - All four ways mark the index stale once a book file is completely in place. These don't mark it: a transfer's unfinished segments, a failed transfer, a file that isn't a book, and anything in a hidden folder.
  - The Library's scan, web uploads and the plugin paths share one rule for what counts as a book file. The file must have a book extension (`.epub`, `.txt`, `.md` or `.xtc`), and no part of its path may be hidden. This plugin's books, `.epub` files in `/Litres`, pass the rule.
  - The PR leaves the book's cache alone. Whether a transfer should clear it is a question for `explain-download-again`.
- Move the firmware pin to `develop` at `83f9cc0`, which has the fix, and re-check it as "Re-checking against newer firmware" in `docs/development.md` describes. The test harness then creates the marker where the firmware now does.
- Move the simulator pin to `a4397d2`, crosspoint-simulator's `main` on 2026-10-20. Firmware changes from before the fix read board fields and call WiFi functions that the simulator's stand-ins have had only since `82bf1d8`, on 2026-10-18. Since `98cb0da`, its `esp_sntp.h` also includes the `<sys/time.h>` that the setup passed as a build flag. The setup then needs only its renderer patch.
- Then drop the workaround: the `download.sidecar` in `device.json`, the card's marker write after a send, and their tests. The README stays as it is, because the Library behaves the same. The simulator check's Library steps stay too, and from then on they check the firmware's own marker.
- Raise the plugin's version to 0.9.0, since `device.json` and `plugin.js` change. `page-reader-lists` took 0.8.0.
- `download.sidecar` is free again for `add-book-sidecar`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reader-downloads` and `web-library`: the requirements of `refresh-library-after-download` that have the plugin create the marker say instead that the firmware creates it, and that the plugin writes none of its own. A downloaded or sent book still shows in the Library as before.

## Impact

- Outside this repository: [crosspoint-reader#3997](https://github.com/crosspoint-reader/crosspoint-reader/pull/3997), merged into `develop` on 2026-10-16. No CrossPoint release has the plugin system yet, so every release that has it will have the fix too.
- In this repository: the firmware pin and the Library marker in `test/harness/`, the simulator pin and the build flag it no longer needs (`dev/simulator/lib.mjs`), `litres/device.json`, `litres/plugin.js`, `litres/manifest.json`, their tests, the simulator check's comments and `docs/development.md`.
- No Litres API change.
- Firmware builds from before the fix lose the automatic refresh once the workaround is dropped. These are `develop` builds from 2026-09-30, when the plugin system was merged, to 2026-10-16. **Refresh library**, the fallback the README gives, still works on them.

## Roadmap position

Backlog, not scheduled. Depends on `refresh-library-after-download` and on the firmware fix, [crosspoint-reader#3997](https://github.com/crosspoint-reader/crosspoint-reader/pull/3997), merged on 2026-10-16. This change gives the sidecar slot back to `add-book-sidecar`.
