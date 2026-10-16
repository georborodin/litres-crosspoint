# Tasks

No task here talks to production. The change sends Litres nothing new, and the marker it relies on is the firmware's, which the harness models and the simulator runs at the pin.

## 1. The firmware pin

- [x] 1.1 Move `FIRMWARE_COMMIT` in `test/harness/firmware.mjs` to `83f9cc0583f9792817e6fb3f76277f8d12ac63e8`, re-check it as "Re-checking against newer firmware" in `docs/development.md` describes, and record the outcome here. Carry the marker over to the harness (design §2): `isLibraryBookFile(path)` and `markLibraryIndexDirty(sd)` in `test/harness/firmware.mjs`, a mark after the reader's download in `test/harness/device-json.mjs`, before the sidecar, and after `fetchToSd` and `writeFile` in `test/harness/device-api.mjs`. Update the commits `docs/development.md` names, and its Library paragraph (design §8). Verify with tests in `test/harness.test.mjs` and `test/device-json.test.mjs`:
  - `isLibraryBookFile` accepts the four book extensions in any case, at any depth, and refuses other files, `.part` files, hidden files and files in hidden folders;
  - a `fetchToSd` of a book file creates the marker, empty, once the file is in place, and one of several segments only after the last;
  - a `fetchToSd` that fails, and one of a file that isn't a book or is in a hidden folder, create none;
  - a `writeFile` of a book file creates it, and one of a settings file doesn't;
  - a marker already there stays as it was;
  - the fixture catalog's download writes its file, then the marker, then its sidecar;
  - `npm test` passes, including the tests that the docs name the pinned commit.
  - Outcome on 2026-10-16, from `26ccbe2` to `83f9cc0`: `PluginHttp.cpp`, `StringUtils.cpp`, `ProtectedPaths.h` and `PluginHost.js.inc` didn't change, nor did the three `freeink-sdk` files, from `32a265f` to `55032b4`. The other files changed this way:
    - `PluginCatalogActivity.cpp`: a download marks the index for a book file once its cache is cleared, before the sidecar. The plugin picker fits its descriptions to the screen.
    - `CrossPointWebServer.cpp`: `handleFetch` marks the index for a book file after a complete transfer's rename, and `handlePluginFsUpload` after a write. Uploads judge the whole path by the same rule. Besides: routes for the web UI's own stylesheet and icons, a `toggle` type for on/off settings in `/api/settings`, and custom headers for OPDS servers.
    - `LibraryBuilder.cpp`: `isLibraryBookFile()` replaces `isBookName()`, and also refuses hidden names. The marker's path and its deletion after a build are unchanged.
    - `LibraryListActivity.cpp`: swipe to delete on touch screens, and room for rounded corners. The rebuild on entry is unchanged.
    - `HttpDownloader.cpp`: `fetchUrl()` passes OPDS headers on. `downloadToFile()`, which catalog downloads use, is unchanged.
  - Carried over: the marker on the reader's download, `/api/fetch` and `/api/plugin-fs`. An event handler's download marks too, and the harness models no events. Plugin requests, downloads and the web server's fetch still call `setInsecure()`, so nothing verifies TLS certificates yet.
  - All 410 tests passed.
- [x] 1.2 Add `dev/simulator/newer-firmware.patch`, and have the setup apply its patches in turn (design §5). Describe the third fix in "Running in the simulator", and when the patch can go in "Re-checking against newer firmware". Verify:
  - without the patch, the build at the new pin fails on `cornerRadius`;
  - with it, `npm run simulator:setup` builds the simulator, and a second run finds both patches applied;
  - `npm run simulator:check` passes with the plugin as it is before sections 2 and 3.
  - Outcome on 2026-10-16, with simulator `1915ee0`: at the new pin, with `software-renderer.patch` alone, the build stopped in `LibraryListActivity.cpp`, at "no member named 'cornerRadius' in 'BoardConfig::BoardProfile'". The firmware also reads `headerOffsetY` and the tab bar's three fields, all from #3986, and `wifiMaxTxPower`, `esp_wifi_set_max_tx_power()` and `WiFi.onEvent()` from #3993, which the simulator lacks as well. With the stand-ins the patch adds, the build passed, and `npm run simulator:check` passed all thirteen steps with the plugin as it was.
  - At the old pin, `npm run simulator:setup` applied `newer-firmware.patch` to the simulator in the cache and built the firmware, which reads none of the stand-ins. A second run found both patches applied and compiled nothing.

## 2. On the reader

- [x] 2.1 Remove `download.sidecar` from `litres/device.json` (design §3). Verify with tests in `test/litres-device-json.test.mjs`:
  - selecting a book writes the book's file and then the firmware's empty marker, and nothing else, with `reader.issues` empty;
  - selecting the book again, with the marker deleted in between, marks the index again;
  - a download whose link Litres refuses, and one whose file can't be fetched, leave no marker on a card that had none;
  - `device.json` still stays under the reader's 8 KB limit.

## 3. On the card

- [ ] 3.1 In `litres/plugin.js`, remove `LIBRARY_MARKER` and `markLibrary()`, and put the comment on `READ_TRIES` back to reads alone (design §4). Remove the tests of the card's tries and of a send during a sign-out, and the fixture's `refusals`. Verify with tests in `test/litres-library.test.mjs`:
  - a send leaves the firmware's empty marker, and the card writes none;
  - Send again, once confirmed, leaves it again after Library's rebuild deleted it;
  - a send whose link Litres refuses, and one whose file fails on both tries, leave none;
  - loading the library, a book's details, signing out and signing in still write nothing but the session, and leave no marker.
- [ ] 3.2 Bump `litres/manifest.json` to 0.8.0 (design §7). Verify that `npm test` passes, the manifest contract test included.

## 4. The simulator check and the docs

- [ ] 4.1 In `dev/simulator/check.mjs`, change the comment that says the card writes the marker (design §6), and in "Running in the simulator", say that the marker the check looks for is the firmware's. Drop the paragraph on the card's marker write meeting lost requests. Verify that `npm run simulator:check` passes.
- [ ] 4.2 Say in "Testing plugin.js" and "Checking device.json" where the harness creates the marker, and by what rule (design §8). Verify the documented commands as written.
- [ ] 4.3 In `openspec/changes/add-book-sidecar/proposal.md`, say that `download.sidecar` is free, and drop the wait for this change from its roadmap position.

## 5. Integration

- [ ] 5.1 Run `npm test` and confirm it passes offline, with `NODE_USE_ENV_PROXY=1` and every proxy set to `127.0.0.1:9`. Record the outcome here.
- [ ] 5.2 Run `npm run simulator:check` five times at the new pins, and record how many runs pass, and for each failure its step and whether it was a lost request. Record the outcome here.
- [ ] 5.3 On the simulator built at the old pin, `26ccbe2`, run the check with the plugin as this change leaves it, and with a copy of it that keeps the reader's sidecar (design §6). Confirm that the first fails naming "reader download" and the second naming "web UI send". Record the outcome here.

## Workflow follow-up

- Open a PR for this change that references issue #19.
- Archive `move-library-refresh-upstream` after review, and close its issue.
- Offer the stand-ins in `newer-firmware.patch` to crosspoint-simulator. Once a simulator commit has them, move `SIMULATOR_COMMIT` to it and drop the patch.
