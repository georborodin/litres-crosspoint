# Design

## Context

What the firmware does at the new pin, `develop` at `83f9cc0` (2026-10-16): the merge of crosspoint-reader#3997 as `09fedb9`, and one later commit.

- **Who creates the marker.** `library::markLibraryIndexDirty()` (`LibraryBuilder.cpp`) creates `/.crosspoint/library.dirty`, empty, unless it is already there. Since #3997, each way a plugin puts a file on the card calls it once the file is in place, if `library::isLibraryBookFile()` accepts the path:
  - a catalog download on the reader (`PluginCatalogActivity::downloadBook`), after the book's cache is cleared and before the sidecar;
  - `/api/fetch` (`handleFetch`), once the whole body has arrived and `<dest>.part` has replaced `dest`. A segment that ends mid-body, a failed transfer and a failed rename don't mark;
  - `/api/plugin-fs` (`handlePluginFsUpload`), once `<path>.tmp` has replaced `path`;
  - an event handler's `download` (`PluginEvents.cpp`).
- **What counts as a book file.** `isLibraryBookFile(path)` holds when the path ends in `.epub`, `.txt`, `.md` or `.xtc`, in any case, and no name along it is hidden: longer than one character and starting with `.`. Library's scan lists files by the same rule, and web uploads now mark by it too. The plugin's books are `.epub` files in `/Litres`, from either side.
- **When Library rebuilds.** As before (`LibraryListActivity.cpp`): on entry, while the marker exists, when the index can't be opened, or after a change of the metadata setting. A successful build deletes the marker.
- **The workaround** (`refresh-library-after-download`). `device.json`'s `download.sidecar` writes the marker, with the body `litres`, after each download. The card's `sendBook` writes it with `api.writeFile` after each saved file, up to `READ_TRIES` times. Tests in `test/litres-device-json.test.mjs` and `test/litres-library.test.mjs` cover both. The card fixture's `refusals` serves only the tests of those tries.
- **The harness** models the reader's download (`test/harness/device-json.mjs`), and `/api/fetch` and `/api/plugin-fs` (`test/harness/device-api.mjs`), as at the old pin, `26ccbe2`, where none of them marks. It doesn't model events.
- **The simulator.** No crosspoint-simulator commit builds firmware from #3986 (2026-10-15) on, and every `develop` commit with the fix comes after #3986. The simulator's own `BoardConfig.h` lacks the board fields that #3986 and #3993 read, and its `WiFi.h` and `esp_wifi.h` lack the event callback and `esp_wifi_set_max_tx_power()` that #3993 calls. #3997 was checked on simulator `98cb0da` from a branch older than #3986. That simulator commit, its newest, only adds `<sys/time.h>` to its `esp_sntp.h`, and the simulator has no open pull requests.

## Goals / Non-Goals

**Goals:**

- The pin at a firmware that marks the index itself, re-checked, with the harness creating the marker where that firmware does.
- No marker written by the plugin on either side, and `download.sidecar` free.
- The simulator check builds and passes at the new pin, and its Library steps fail if the firmware stops marking.

**Non-Goals:**

- Firmware builds from before the fix. They lose the automatic refresh (Risks).
- An event handler's `download`. `device.json` has no events, and the harness doesn't model them.
- Sending the simulator's stand-ins upstream. That is a follow-up, outside this repository.
- Using the free sidecar slot. That is `add-book-sidecar`.
- Clearing a book's cache after a transfer. That is `explain-download-again`.

## Decisions

### 1. The pin: `develop` at `83f9cc0`

The fix's merge, `09fedb9`, would do as well. The pin goes to `develop`'s head instead, because "Re-checking against newer firmware" compares the pin with `origin/develop`, and the one commit past the fix, #3879, only seeds the system clock from a battery-backed RTC at boot. Nothing the harness models depends on that. Stopping at `09fedb9` would leave the pin one commit behind for nothing.

Later on 2026-10-16, `develop` moved on with a switch for the whole plugin system and a plugin hub (#3877), and OPDS 2.0 (#3629), which change `PluginCatalogActivity.cpp`, `CrossPointWebServer.cpp` and `HttpDownloader.cpp`. Those wait for a re-check of their own. This change needs only the fix.

### 2. The harness creates the marker as the firmware does

- `test/harness/firmware.mjs` gets `isLibraryBookFile(path)` and `markLibraryIndexDirty(sd)`, citing `LibraryBuilder.cpp`, next to `LIBRARY_MARKER`. The marker is empty, and created only when it is missing.
- The reader's download marks once the book's file is in place, before the sidecar. `/api/fetch` marks once the transfer is complete and the file is renamed into place, and `/api/plugin-fs` once the file is written. Each marks only for a book file, with the firmware's own condition at each call: `if (isLibraryBookFile(dest)) markLibraryIndexDirty(sd)`.
- **Why model it.** The re-check carries every behaviour change over to `test/harness/`, so that the plugin's tests see the SD card as the device leaves it. And the plugin now depends on the firmware accepting its files: a book saved into a hidden folder, or under another extension, would leave Library out of date. With the marker in the harness, the reader's and the card's tests catch that offline. Without it, only the simulator check would.
- **Alternative:** no marker in the harness, and no marker tests for the plugin. The harness would then differ from the device on the one file this change relies on.

### 3. On the reader: no sidecar

`download.sidecar` goes from `device.json`. The firmware marks the index before it writes a sidecar, so a sidecar for the marker would only write it again, with a body nothing reads. The slot is then free for `add-book-sidecar`.

The reader's tests hold that a download writes the book's file and then the firmware's empty marker, and nothing else, and that a second download marks again once the marker is gone. A failed download leaves none.

### 4. On the card: no marker write

- `sendBook` loses `markLibrary()`, and `plugin.js` loses `LIBRARY_MARKER`. The card marks the book as on the reader as soon as its file is saved, as it did before `refresh-library-after-download`. The firmware creates the marker before it answers the transfer's last request, so it is there by the time the row changes.
- The comment on `READ_TRIES` goes back to reads alone.
- The card's tests hold that a send leaves the firmware's marker and writes none itself, and that Send again does the same, once confirmed. A send whose file wasn't saved leaves no marker. Loading the library, the details, signing in and signing out still leave the index alone.
- The tests of the card's own tries go, and so does the test of a send during a sign-out, which held the order of the card's code. The fixture's `refusals`, which nothing else uses, goes too. The fixture still records each `writeFile`, which the tests use to hold that the card writes no marker.

### 5. The simulator: a second patch

| | Builds the new pin | Cost |
|---|---|---|
| A. Patch the pinned simulator in the setup | yes, today | a patch to keep until the simulator has the same |
| B. Wait for a simulator commit that builds it | once one exists | blocks this change on another project |
| C. Pin firmware the simulator builds | — | no such commit has the fix |

**The setup uses A**, as it already does for the software renderer:

- `dev/simulator/newer-firmware.patch` adds what the firmware needs and the simulator's stand-ins lack. That is six `BoardProfile` fields at the freeink-sdk defaults (`headerOffsetY`, `cornerRadius`, the tab bar's offset, height and width, and `wifiMaxTxPower`), `esp_wifi_set_max_tx_power()`, and `WiFi.onEvent()` with the two events the firmware registers for. In the SDK, only the EEGO A4's profile sets those fields, so the X4 profile that the setup builds keeps the defaults it has on a device. No event fires in the simulator, and the TX power call does nothing.
- The setup applies its patches in turn, each unless it is already applied, and stops, naming it, when one no longer applies.
- `SIMULATOR_COMMIT` stays at `1915ee0`. `98cb0da` adds nothing the new firmware needs: the setup already includes `<sys/time.h>` by a build flag. Once a simulator commit has these stand-ins, the pin moves there and the patch goes. "Re-checking against newer firmware" says so.

### 6. The simulator check

Its steps stay as they are. With the plugin writing no marker, "reader download" and "web UI send" pass only when the firmware creates one, and the Library steps only when Library rebuilds for it. Comments that say the card writes the marker change. The paragraph in `docs/development.md` on the card's marker write meeting lost requests goes.

The runs that show this, on the old firmware, `26ccbe2`: the check of the plugin without the workaround fails naming "reader download", and the check of a copy that keeps only the sidecar fails naming "web UI send".

### 7. The version

The plugin goes to 0.8.0. `device.json` and `plugin.js` change, and the firmware offers an update only for a higher version. The minor version moves, as it has for each change so far.

### 8. The developer docs

- "Testing plugin.js" and "Checking device.json" say where the harness creates the marker, and by what rule.
- "Re-checking against newer firmware" names the new pin. Its Library paragraph says that the firmware creates the marker, and what a diff must keep: the marker's path and the book-file rule in `LibraryBuilder.cpp`, the calls in `PluginCatalogActivity.cpp` and in `handleFetch` and `handlePluginFsUpload` in `CrossPointWebServer.cpp`, and Library's rebuild on entry while the marker exists. It also says when `newer-firmware.patch` can go.
- "Running in the simulator" names the new pin and the setup's third fix, and says that the marker the check looks for is the firmware's.

## Risks / Trade-offs

- [Firmware built from `develop` between 2026-09-30, when the plugin system was merged, and the fix] → Library lists a new book only after **Refresh library**, as the README says to do when Library leaves a book out. No release has the plugin system without the fix.
- [The marker's path and the book-file rule are internal to the firmware, and the harness copies them] → The re-check names the files to compare. The simulator check fails when the pin moves to a firmware that stops marking.
- [The patch drifts from the simulator] → The setup stops, naming the patch, when it no longer applies. A simulator commit with the same stand-ins ends the patch.
- [The rule judges paths only] → The plugin's folder, `/Litres`, isn't hidden, and its files end in `.epub`, so every book it saves marks the index.

## Migration Plan

Nothing to migrate: no release has the plugin. A marker the workaround left on a card stays until Library's next rebuild deletes it, as any marker does.
