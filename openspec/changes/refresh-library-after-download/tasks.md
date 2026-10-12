# Tasks

No task here talks to production. The change sends Litres nothing new, and the Library behaviour it relies on is the firmware's, which the simulator runs at the pin.

## 1. The firmware's marker

- [x] 1.1 Add `LIBRARY_MARKER = '/.crosspoint/library.dirty'` to `test/harness/firmware.mjs`, with a comment citing `LibraryBuilder.cpp` (the marker's path, deleted by a successful build) and `LibraryListActivity.cpp` (Library rebuilds on entry while it exists). Add those two files to "Re-checking against newer firmware" in `docs/development.md`, and say what to look for there (design §8). Verify:
  - a test in `test/harness.test.mjs` that `isPluginPath(LIBRARY_MARKER)` holds, so both the sidecar and `api.writeFile` may write it;
  - both files exist at the pin, in the simulator's firmware checkout;
  - `npm test` passes, including the test that the docs name the pinned commit.

## 2. On the reader

- [x] 2.1 Add `"sidecar": { "path": "/.crosspoint/library.dirty", "body": "litres" }` to `download` in `litres/device.json` (design §2). Verify with tests in `test/litres-device-json.test.mjs`:
  - selecting a book writes `LIBRARY_MARKER` after the book's file, as the last write of the download, with `reader.issues` empty;
  - `device.json`'s sidecar path is `LIBRARY_MARKER`, with no placeholder in it, and its body isn't empty;
  - selecting the book again, with the marker deleted in between, writes it again;
  - a download whose link Litres refuses, because the book's downloads are used up, and one whose file can't be fetched leave no marker on a card that had none;
  - `device.json` still stays under the reader's 8 KB limit.

## 3. On the card

- [x] 3.1 Let the card fixture in `test/litres-library.test.mjs` record each `api.writeFile` in `card.calls` as `{write: path}`, and refuse the next n writes of a path when a test asks, as `card.failures` does for reads. Verify that every existing test still passes unchanged.
- [x] 3.2 In `litres/plugin.js`, add `LIBRARY_MARKER` next to `DEST_DIR`, and have `sendBook` write it once the file is saved, before the check for a dropped library. Try the write up to `READ_TRIES` times, `READ_WAIT` apart, and leave the row as it is when every try fails (design §3). Verify with tests:
  - a send writes the marker once, after the book's file is fetched, and two sends in a row go link, file, marker, link, file, marker;
  - Send again, once confirmed, writes it again;
  - a send whose link Litres refuses, and one whose file fails on both tries, write no marker;
  - a write the device refuses once is made again and lands on the card, and the book is marked as on the reader;
  - with every write refused, the card tries three times and no more, the book is still marked as on the reader, and the next send starts;
  - signing out while a book's file is being saved still writes the marker once the file is saved;
  - loading the library, showing a book's details, signing in and signing out write no marker.

## 4. The README

- [x] 4.1 Update "Downloading books" and "Finding sent books on the reader" in `litres/README.md` per design §4, keeping the **Refresh library** steps in one place, and bump `litres/manifest.json` to the next minor version. Verify with tests in `test/manifest.test.mjs`:
  - the part on downloading books says that a book shows in **Library** the next time Library is opened;
  - the web UI section still says "**Browse Files** right away", and says the same of **Library**;
  - the README names **Refresh library**, and doesn't name the marker's file;
  - `npm test` passes, the manifest contract test included.

## 5. The simulator check

- [ ] 5.1 Add the steps "Library before downloads", "Library after the download" and "Library after the send" to `dev/simulator/check.mjs`, and the extra checks to "reader download" and "web UI send", in the order design §5 gives, with the first two in `--reader-only` too. Verify:
  - `npm run simulator:check` passes;
  - it fails naming "reader download" for a plugin copy (`--plugin`) whose `device.json` has no sidecar, and naming "web UI send" for one whose `plugin.js` writes no marker;
  - `--reader-only` passes with `$CHROME` pointing at nothing.
- [ ] 5.2 Update "Running in the simulator" in `docs/development.md`: the summary of what the check goes through, the step table with the three new rows and the two changed ones, `--reader-only`'s steps, the new screenshots, and the other book and Library's index on the run's SD card. Say in the paragraph on lost requests that the card's marker write meets them right after each send's transfer, and is tried again. Verify the documented commands as written.

## 6. Integration

- [ ] 6.1 Run `npm test` and confirm it passes offline, with `NODE_USE_ENV_PROXY=1` and every proxy set to `127.0.0.1:9`. Record the outcome here.
- [ ] 6.2 Run `npm run simulator:check` five times and record how many runs pass, and for each failure its step and whether it was a lost request. Look at the Library screenshots from a passing run: after the download Library lists the downloaded book and the other one, and after the send the sent book too. Record from the step logs how long each rebuild took. Record the outcome here.
  - If the marker write itself still fails "web UI send" after its retries, stop and agree with the developer whether to wait for `fix-simulator-request-race` or to change how the card writes the marker.
- [ ] 6.3 On the simulator, scripted with key presses as the check does, download a book with Library's index in place, delete the marker the download left, and open Library. Confirm that Library leaves the book out, which shows the marker is what makes it list one. Then follow the README's **Refresh library** steps, and confirm that Library lists the book, and that holding the button on the tabs reverses the sort instead. Record the outcome here.

## Workflow follow-up

- Open a PR for the implementation that references this change's GitHub issue.
- Archive `refresh-library-after-download` after review, and close its issue.
- Tell whoever picks up `add-book-sidecar` that the test holding `device.json`'s sidecar path to the marker will fail when it takes the slot, and that `reader-downloads`' "Library marked after a download" has to change with it (design §6).
