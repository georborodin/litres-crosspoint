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
- [x] 1.2 Move `SIMULATOR_COMMIT` in `dev/simulator/lib.mjs` to `a4397d28fad79066d598c16f7ab9c13d341710cc`, and drop `dev/simulator/newer-firmware.patch`, `PATCH_FILES` back to `PATCH_FILE`, and the `-include sys/time.h` flag that `simulatorEnvironment()` adds (design §5). In "Running in the simulator", name the new pin and drop the flag from the setup's fixes, and in "Re-checking against newer firmware", drop the patch. Verify:
  - `npm run simulator:setup` builds the simulator at the new pins with `software-renderer.patch` alone, and a second run finds it applied and compiles nothing;
  - `npm test` passes, including the tests that the docs name the pinned simulator commit, and of `simulatorEnvironment()`;
  - `npm run simulator:check` passes.
  - Earlier, on 2026-10-16, no simulator commit built the new pin. With simulator `1915ee0` and `software-renderer.patch` alone, the build stopped in `LibraryListActivity.cpp`, at "no member named 'cornerRadius' in 'BoardConfig::BoardProfile'". `newer-firmware.patch` added the stand-ins then, until `82bf1d8` had them.
  - Outcome on 2026-10-22: `npm run simulator:setup` fetched simulator `a4397d2`, applied `software-renderer.patch`, and built firmware `83f9cc0` in 66 seconds, with no build flag of its own. A second run found both checkouts at their pins and the patch applied, and compiled nothing. `npm test` passed, all 426 tests. The check's runs are in 5.2.

## 2. On the reader

- [x] 2.1 Remove `download.sidecar` from `litres/device.json` (design §3). Verify with tests in `test/litres-device-json.test.mjs`:
  - selecting a book writes the book's file and then the firmware's empty marker, and nothing else, with `reader.issues` empty;
  - selecting the book again, with the marker deleted in between, marks the index again;
  - a download whose link Litres refuses, and one whose file can't be fetched, leave no marker on a card that had none;
  - `device.json` still stays under the reader's 8 KB limit.

## 3. On the card

- [x] 3.1 In `litres/plugin.js`, remove `LIBRARY_MARKER` and `markLibrary()`, and put the comment on `READ_TRIES` back to reads alone (design §4). Remove the tests of the card's tries and of a send during a sign-out, and the fixture's `refusals`. Verify with tests in `test/litres-library.test.mjs`:
  - a send leaves the firmware's empty marker, and the card writes none;
  - Send again, once confirmed, leaves it again after Library's rebuild deleted it;
  - a send whose link Litres refuses, and one whose file fails on both tries, leave none;
  - loading the library, a book's details, signing out and signing in still write nothing but the session, and leave no marker.
- [x] 3.2 Bump `litres/manifest.json` to 0.9.0 (design §7). Verify that `npm test` passes, the manifest contract test included.

## 4. The simulator check and the docs

- [x] 4.1 In `dev/simulator/check.mjs`, change the comment that says the card writes the marker (design §6), and in "Running in the simulator", say that the marker the check looks for is the firmware's. Drop the paragraph on the card's marker write meeting lost requests. Verify that `npm run simulator:check` passes.
- [x] 4.2 Say in "Testing plugin.js" and "Checking device.json" where the harness creates the marker, and by what rule (design §8). Verify the documented commands as written.
- [x] 4.3 In `openspec/changes/add-book-sidecar/proposal.md`, say that `download.sidecar` is free, and drop the wait for this change from its roadmap position.

## 5. Integration

- [x] 5.1 On the branch rebased onto `main`, run `npm test` and confirm it passes offline, with `NODE_USE_ENV_PROXY=1` and every proxy set to `127.0.0.1:9`. Record the outcome here.
  - Outcome on 2026-10-22, rebased onto `main` at `d68cddd`: all 426 tests passed in about 4.9 s, with `NODE_USE_ENV_PROXY=1`, every proxy set to `127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only. The rebase's one conflict was the imports of `test/litres-device-json.test.mjs`, where `main` added `TEXT_BOOK_TYPES` and `MAX_PAGE_SIZE`.
  - Earlier outcome on 2026-10-16, before the rebase: all 405 tests passed in about 11.5 s. One full run earlier in the work failed "an expired code gets 403 ExpiredTokenError, even once approved" in `test/fake-litres-sign-in.test.mjs`, whose codes last 50 ms and which waits 80 ms before polling. The file passed eight runs on its own, and every full run since. Nothing this change touches is in its path.
- [x] 5.2 Run `npm run simulator:check` five times at the new pins, firmware `83f9cc0` and simulator `a4397d2`, on the branch rebased onto `main`, and record how many runs pass, and for each failure its step and whether it was a lost request. Record the outcome here.
  - Outcome on 2026-10-22: 4 of 9 runs passed all thirteen steps, in about 2 minutes 20 seconds each. The first five passed only once, so four more ran, alternating with runs at the old pin. All five failures came from the simulator's request race, in web UI steps that don't look at the Library marker:
    - "web UI site": the card's write of the site arrived 29 ms after the simulator restarted its WebSocket server, and the device read `plugin=''`, so it refused the write.
    - "web UI sign-in", twice: the device did nothing for the card's relay, which arrived once 5 ms after a restart, and once as the page's first relay. The card said Litres couldn't be reached.
    - "web UI send": the device did nothing for the card's fetch of a library page, which arrived 10 ms after a restart, so the library never loaded.
    - "web UI library": the card's `/delete` of `book-details.json` arrived 3 ms after a restart, and the file stayed. The log shows nothing done for it.
  - "Reader download" found the firmware's marker in all nine runs, and "web UI send" in the five of six that got as far as sending.
  - For comparison, the same code on simulator `1915ee0` with both patches, built in a separate cache: 1 of 4 runs passed. Its three failures were writes the device refused with `plugin=''`, 2 to 4 ms after a restart, in "web UI sign-out" twice and "web UI sign-in". Both pins lose requests to the same race, and on these runs the new one did no worse.
  - Earlier outcome on 2026-10-16, at simulator `1915ee0` with both patches and before the rebase: 3 of 5 runs passed all thirteen steps. Both failures came from the simulator's request race, in steps that don't look at the Library marker: a session write whose fields the device read garbled, and a relay that crashed the simulator in `releaseRequestArguments()`. Each passing run found the firmware's marker after "reader download" and "web UI send".
- [x] 5.3 On the simulator built at the old pin, `26ccbe2`, run the check with the plugin as this change leaves it, and with a copy of it that keeps the reader's sidecar (design §6). Confirm that the first fails naming "reader download" and the second naming "web UI send". Record the outcome here.
  - Outcome on 2026-10-16, on the simulator built at firmware `26ccbe2` with both patches: with the plugin as this change leaves it, `--reader-only` passed its first three steps and failed "reader download": "the download left no Library marker on the simulated SD card".
  - The copy that keeps the reader's sidecar passed "reader download" and "Library after the download", and failed "web UI send": "the send left no Library marker on the simulated SD card", after the check had found the sent book's file with the fake's bytes. It took three runs to get there. The first two failed "web UI library" on requests the simulator lost 3 and 5 ms after restarting its WebSocket server: a `/delete` of the page file, and an `/api/fetch` of a library page.
  - These runs used simulator `1915ee0` with both patches. They don't run again at `a4397d2`: whether the marker exists is up to the firmware, and the simulator only runs it.

## Workflow follow-up

- Open a PR for this change that references issue #19: #28. #18, which planned the change, closed in its favour, since #28 carries its three commits.
- Archive `move-library-refresh-upstream` in #28, after the sync of the main specs. Merging #28 closes #19.
