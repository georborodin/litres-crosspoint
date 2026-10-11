# Tasks

## 1. Fake API: reading states and the three lists

- [x] 1.1 Give the seeded books reading states in `dev/fake-litres/state.mjs`, per design §4: not started, reading or finished with a last-read time, or archived with an archive time, all from the seed. Include an audiobook in each state, keep more than 16 text books out of the archive, and set `is_archived` and `read_percent` to agree with the state. Verify with tests that the same seed gives the same states and times, and that each of these conditions holds.
- [x] 1.2 Serve the four lists from one handler in `dev/fake-litres/routes/arts.mjs`, per design §4. `GET /users/me/arts` now leaves archived books out. `GET /users/me/arts/in-progress`, `/finished` and `/archive` each take `art_groups`, `limit` (at most 100) and `after`/`before` cursors over the list's own order, return foundation-relative paging links, and answer 403 `PermissionMissing` without a session. Verify with tests for each list: its books and their order, the text-only filter, following `next_page` to the end without repeats, and 403 when signed out. Update the existing `/users/me/arts` tests for the archived books.
- [x] 1.3 Add the four lists and the seeded reading states to "Fake Litres API" in `docs/development.md`. Verify by running the section's `curl` example against `npm run fake` for one of the new lists.

## 2. Fake API: file links, files and the download limit

- [x] 2.1 Add `dev/fake-litres/routes/files.mjs` with `GET /arts/files/:fileId/link`, per design §5: the link built from the request's `Host`, the checks in the design's order with production's error fields, and one counted download per issued link. Add the errors to `dev/fake-litres/errors.mjs`. Verify with tests for an owned book, a link built from a LAN `Host`, an unknown file id with and without a session (404 `ResourceNotFoundByID`), a book the session's user doesn't own (401 `Unauthorized`), and no session (401 `Unauthorized`).
- [x] 2.2 Serve `GET /files/:token` on the pages router: the book's EPUB for a link requested with `extension=epub`, and 404 for any other extension or an unknown token, with no session needed. Build the EPUB in memory with Node built-ins, per design §5. Verify with tests that read the ZIP back: `mimetype` is the first entry, stored, holding `application/epub+zip`; `META-INF/container.xml` points at the OPF; the OPF names the book's title and author; the response's `Content-Type` is `application/epub+zip`; and the same book always gives the same bytes.
- [x] 2.3 Add the `downloadLimit` option and the controls `fake.files.downloads(bookId, user?)` and `fake.files.epub(book)`. Verify with tests: two link requests for a book count two downloads; with a limit of one, the second request gets 401 `Unauthorized`, issues no link and leaves the count at one; without a limit, 30 requests all get links.
- [x] 2.4 Add the new option, the controls, the file links and the files to "Fake Litres API" in `docs/development.md`, including that a reader on the LAN downloads books from the same address. Verify by downloading a book from `npm run fake` with the documented `curl` commands.

## 3. Contract check

- [x] 3.1 Report key paths below a list that production returned empty as not compared, in `dev/contract-check/shape.mjs` and `run.mjs`, per design §6. They don't fail the request, and the report gives them one line with their count. Verify with tests that such a request matches and its output gives the count, and that a fake-only path anywhere else still fails. Update the existing empty-list test.
- [x] 3.2 Register the six list requests and `arts.files.link.unknown-file` in `dev/contract-check/registry.mjs`, all side-effect-free. Verify with the registry test and with the fake-against-fake test that every one of them matches.
- [x] 3.3 Add `resolve` and `follow` to registry entries and `run.mjs`, and register `arts.files.link.signed-out` (no side effects) and `arts.files.link` (side effects), per design §6. Verify with tests against two fakes:
  - a default run sends `arts.files.link.signed-out`, and neither fake counts a download;
  - naming `arts.files.link` counts exactly one download on each fake, fetches each file without `Session-Id`, and reports both files as EPUBs;
  - a library with no suitable book fails with "no suitable book" and requests no link;
  - an empty Recent list in "production" makes `arts.files.link.signed-out` not compared;
  - the output holds no file id, link or file bytes.
- [x] 3.4 With the developer's session (the user runs it, since it reads their session), run `NODE_USE_ENV_PROXY=1 npm run contract-check`:
  - Confirm that production answers the unknown file id with 404, and pick another id if not.
  - Align the fake with every difference reported, per list where production's items differ. If a status or error type changes, update this change's `fake-litres-api` delta to match.
  - Then, once the user agrees to spend one download of their first suitable book, run `NODE_USE_ENV_PROXY=1 npm run contract-check -- arts.files.link`. Record whether the link responses matched, whether the file is an EPUB, and how many redirects the file request followed.

  Done when both runs pass.

  - Outcome on 2026-10-11: the developer ran the default check against production with their session, and all 14 requests matched. Production answered the unknown file id `2147483647` with 404, as the fake does, so the id stays. No request failed, so there was no difference to align, and no status or error type changed.
  - With the developer's agreement to spend one download, `arts.files.link` matched too. The link responses had the same 6 key paths, with nothing only in production, and the file came back 200 after 0 redirects as an EPUB on both servers. Production's file link serves the EPUB directly, so the fake keeps serving its file without a redirect.
- [x] 3.5 Update "Contract check" in `docs/development.md`: the request table, how to run `arts.files.link` and what it costs (one download of the book it picks), and the not-compared rule for empty lists. Verify with the test that the table lists exactly the registered names.

## 4. The `device.json` checker

- [x] 4.1 Model the picker's sign-in gate in `test/harness/device-json.mjs`, per design §7, and update the fixture test that opens the catalog signed out. Verify with checker tests: with lists and device-code `auth`, `browse()` signed out gives `signing-in`; without `auth`, `signed-out`; and `browse({list: 0})` signed out gives `signed-out`.
- [x] 4.2 Make `download(item)` fetch the file the way the firmware does, per design §7, using the constants in `test/harness/firmware.mjs`, and serve the fixture catalog's files from its test routes. Verify with checker tests:
  - the file lands at `dest` with the bytes the server sent;
  - a redirect to another origin is followed without the manifest's headers;
  - a chain of more than five redirects fails;
  - a failed or empty response keeps an existing file and writes no sidecar;
  - the sidecar is written only after the file.
- [x] 4.3 Update "Checking device.json" in `docs/development.md` with the picker's gate and whole downloads, including the example's comments. Verify by running the example's calls against the fake in a scratch test.

## 5. The reader (`device.json`)

- [x] 5.1 Add `browse.lists` to `litres/device.json`, per design §1, and update the 0.2.0 tests the lists replace. Verify with checker tests against the fake:
  - the picker offers Recent, Reading now, Finished and Archive, in that order;
  - opening the plugin signed out gives `signing-in`;
  - each list sends its URL with `Session-Id`, and shows at most 16 text books in that list's order, with titles and authors, and no next page;
  - no audiobook appears in any list;
  - a user without books gets four empty lists;
  - a revoked session on a list gives `signed-out`;
  - `reader.issues` stays empty.
- [x] 5.2 Add the `download` block and map `browse.fields.id` to `release_file_id`, per design §2–3, replacing the test that checked there is no `download` block. Verify with checker tests against the fake:
  - browsing all four lists requests no file link;
  - selecting the first Recent book requests exactly one link, with `Session-Id` and `extension=epub`;
  - the file request carries no `Session-Id`;
  - the file is `/Litres/<author> - <title>.epub`, holding the bytes of `fake.files.epub(book)`;
  - selecting the book again requests a second link and replaces the file;
  - with a download limit of one, the second selection fails, the file stays as it was, and the session file is unchanged;
  - a book given a Cyrillic title and author in the test keeps them in its file name;
  - `reader.issues` stays empty, and `device.json` stays under 8 KB.

## 6. Plugin documentation

- [x] 6.1 Update `litres/README.md`, per design §9 and the README requirements in `reader-downloads`: what this release does, signing in on the reader (the code shows at once), the four lists, downloads (folder, file names, and that every selection counts one of the book's downloads), Cyrillic titles with the font sizes the menus need and a link to CrossPoint's font guide, and the known gaps. Verify with a test that the README names each list title and the download folder as `device.json` declares them, and mentions PDF and DRM-protected books.
- [x] 6.2 Bump `litres/manifest.json` to `0.3.0`. Verify with `npm test` (the manifest contract test).

## 7. Simulator check

- [x] 7.1 Rework `dev/simulator/check.mjs` into the steps of design §8:
  - reader sign-in, with no key press for Sign in;
  - reader lists, and reader download;
  - web UI sign-out, then the reader after it, which requests a code the check doesn't approve;
  - web UI sign-in, approving the newest code;
  - the reader opening to the lists.

  `--reader-only` runs the reader steps. Verify that the check passes, that it fails naming "reader download" for a plugin copy (`--plugin`) whose `device.json` has no `download` block, and that `--reader-only` runs without Chrome.
- [x] 7.2 Update "Running in the simulator" in `docs/development.md`: the check's step table, that opening the plugin signed out shows the code at once, and where downloaded books land on the fake's card (`sd/fake/fs_/Litres` in the cache). Verify the documented commands as written.

## 8. Integration

- [x] 8.1 Run `npm test` and confirm it passes offline.
- [x] 8.2 Run `npm run simulator:check` and look at its screenshots of the picker, a list and the finished download. Then run the simulator against the fake with an input script that opens the downloaded book from `/Litres`, and confirm from a screenshot that the reader shows it. Record the outcome in the change.
  - Outcome on 2026-10-11, firmware `26ccbe2` and simulator `1915ee0`: `npm run simulator:check` passed all seven steps in about 93 s. The screenshots show the code right after the plugin opened, with no key press for Sign in, then the four lists after approval. Reading now listed its six text books in the fake's order, and the first Recent book ended on "Download complete". The fake's request log had one link request with the session and one file request without it, and `fs_/Litres/Fyodor Dostoevsky - Demons.epub` held the fake's bytes.
  - With a plugin copy whose `device.json` has no `download` block, the check failed at "reader download": the reader requested no file link. `--reader-only` passed with `$CHROME` pointing at nothing, and the full check refused to start that way.
  - `npm run simulator -- --approve` with an input script, on a scratch copy of the cache: the plugin showed the code at once, and the book landed in `sd/fake/fs_/Litres`. A second run opened Browse Files, then Litres, then `Fyodor Dostoevsky - Demons.epub`. The reader showed the book's title, author and invented sentence, with "Demons 1/1" in the status bar.
- [x] 8.3 Once the user agrees to spend one download of a book they choose, the user runs `npm run simulator -- --production` with their test client id. They sign in, open each list, and download that book. Confirm that the file lands in `/Litres` on the production card and that the reader opens it. Remind the user to sign out on the card afterwards, since the production card keeps a live session. Record the outcome in the change. Scanning the QR code with a phone on a real reader stays in `prepare-release`.
  - Outcome on 2026-10-11, firmware `26ccbe2` and simulator `1915ee0`: the developer ran `npm run simulator -- --production` with their test client id. They signed in, opened the lists, downloaded books from their own library and opened them in the reader, and reported that everything worked.
  - The production card's `/Litres` then held two files, both EPUBs whose first entry is a stored `mimetype`, and no `.part` file. Both names kept their Cyrillic. One name was exactly 100 bytes: a long title cut at a whole character to the firmware's limit, still ending in `.epub`. The check looked at the files' sizes and first bytes only, not at their names or content.
  - The card's session file was `{}` afterwards: the developer had signed out, so no live session stayed on the card.

## Workflow follow-up

- After archiving, update the Purpose of `openspec/specs/reader-catalog/spec.md`, which still describes a single list.
- Archive `add-reader-library` after review.
