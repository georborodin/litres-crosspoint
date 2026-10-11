# Tasks

## 1. Settle the open questions

- [x] 1.1 With the developer, settle the two open questions in `design.md` against their own library on production:
  - which item field and value mark a book as the user's own, rather than one available only through a subscription;
  - which `art_type` production gives PDF books.

  The developer looks at their own responses, for example in a signed-in litres.ru browser session. Nothing from those responses goes into the repository except the field names, the values and what production shows for them. Record the answers in decisions 4 and 9 of `design.md` and remove them from Open Questions. If the reason a row shows changes, update the `web-library` delta to match. Done when `design.md` has no open question left.
  - Outcome on 2026-10-11: the developer loaded their "my books" and archive lists with `art_groups=1&limit=100`, as the card will, and shared only field names, values and counts. Production accepted 100 per page. "My books" held 20 text books, and the archive none. Every book had `my_art_status` 1, so the card requires 1. The developer confirmed that the 3 books with `art_type` 4 are their PDF books. The 16 others have 0, and one has 24, an EPUB book. With the developer's agreement, one download of that EPUB book was spent on a scratch run of the reader's file-link request. The link came back 200, and the file was an EPUB of 481 KB, served directly. A second request for the same link with `Range: bytes=1024-` got 206. So the card sends `art_type` 0 and 24. Decisions 4 and 9, the `web-library` and `fake-litres-api` deltas, the proposal and tasks 2.1, 2.2 and 5.2 now say so.

## 2. Fake API: the generated library

- [x] 2.1 Add a `generatedBooks` option to `createState` in `dev/fake-litres/state.mjs` and to `createFakeLitres`, per design §9. The books are invented volume titles in English and Cyrillic by the seeded library's public-domain authors, drawn from the seed, after the seeded books in every list's order. They start with one book of each kind the card can't send, using the values from task 1.1. Verify with tests:
  - the same seed and count give the same books in the same order;
  - each kind the card can't send is present, and so are own-format text books, EPUB books, audiobooks and archived books;
  - each of the four lists starts with the books it holds without the option, in the same order;
  - with 250 generated books, "my books" filtered to text books spans more than one page of 100, and following `next_page` to the end returns every book once;
  - without the option the library is unchanged, and the existing tests pass as they are.
- [x] 2.2 Make `art_groups=1` match PDF books and EPUB books as well as Litres' own format, in `dev/fake-litres/routes/arts.mjs`. Verify with a test that the generated PDF and EPUB books are listed under `art_groups=1` and audiobooks aren't.
- [x] 2.3 Add `--generated-books <n>` to `npm run fake`. Describe the option and the generated books in "The seeded library", the options list and "On a real reader (LAN mode)" in `docs/development.md`. Verify by starting `npm run fake -- --port 8787 --generated-books 250` and requesting "my books" at 100 per page, then its next page, with the documented `curl` commands.

## 3. Contract check

- [x] 3.1 Hand `resolve.pick` the whole payload, and register `users.me.arts.library`, `users.me.arts.archive.library` and `users.me.arts.library.next-page` in `dev/contract-check/registry.mjs`, all side-effect-free, per design §10. Verify with tests against two fakes:
  - all three requests match;
  - with 250 generated books on both fakes, the next page is compared;
  - a "production" library with one text book reports `users.me.arts.library.next-page` as not compared, and the run doesn't fail;
  - no cursor appears in the output.
- [x] 3.2 With the developer's session, run `NODE_USE_ENV_PROXY=1 npm run contract-check`. The developer runs it, since it reads their session.
  - Confirm that production accepts `limit=100` on both lists. If it doesn't, use the largest size it accepts, and update design §2 and §10 to match.
  - Align the fake with every difference reported, including key paths that only production's larger pages show.
  - If a status or an error type changes, update this change's deltas to match.

  Record the outcome here. Done when the run passes.
  - Outcome on 2026-10-11: the developer ran the default check against production with their session, and all 17 requests matched. Production accepted `limit=100` on both lists, and the next page of "my books" was compared. The developer's archive is empty, so the archive page's items weren't compared; "my books" covers the same item shape. Production's 404 for an unknown file carries `error.resource_type` (string) and `error.resource_id` (number), reported as only in production; the fake now has both. No status or error type changed, so the deltas stay as they are.
- [x] 3.3 Add the three requests to the request table in "Contract check" in `docs/development.md`. Verify with the test that checks the table lists exactly the registered names.

## 4. The `plugin.js` harness

- [x] 4.1 Answer `POST /delete` in the sandbox's device fetch in `test/harness/sandbox.mjs`, per design §11. Verify with harness tests:
  - deleting a file answers 200 and removes it;
  - a name starting with `.`, a sensitive path, or a missing file answers 500 and leaves the SD card as it was;
  - a folder that isn't empty stays.
- [x] 4.2 Pin `fetchToSd`'s behaviour on a non-2xx answer with a harness test: it throws, the error doesn't carry the upstream status, and nothing is left at the destination, `.part` included. Describe `/delete` and this behaviour in "Testing plugin.js" in `docs/development.md`. Verify by running the section's example in a scratch test.

## 5. The card's library (`plugin.js`)

- [x] 5.1 Load the library on request, per design §1–3:
  - the "Your books" section with **Show my books**, once Litres has confirmed the session;
  - both lists at 100 per page with `Session-Id`, through `api.fetchToSd` into `library-page.json` in the plugin folder, read back with `/download`;
  - `after` cursors, and the stopping rules of design §2;
  - the page file deleted with `/delete` when loading ends;
  - progress, the empty library, and the failures of design §3.

  Verify with tests against the fake:
  - opening the card signed in requests no list, and signed out it offers no library;
  - with 250 generated books, Show my books requests "my books" and the archive with `art_groups=1`, `limit=100` and the session, and follows each `after` cursor;
  - the card shows every text book once: "my books" in its order, then the archive in its own, with archived books marked, and no audiobook;
  - a page over 32 KB loads, which the harness's relay would refuse;
  - no `library-page.json` or `.part` file is left on the SD card, after a load and after a failed one;
  - a user without books gets the empty-library message;
  - a revoked session shows the signed-out state;
  - when pages fail but the session is accepted, the card says the library couldn't be loaded and offers **Try again**, and the session file is unchanged;
  - a server whose next page repeats a cursor stops the load;
  - no file link is requested.
- [x] 5.2 Show each book's title and first listed person, and offer Send only to books that pass the checks of design §4, with the ownership check from task 1.1. Every other book shows its reason. Verify with tests against the fake's generated library:
  - each kind the card can't send shows its reason and no Send;
  - own-format books and EPUB books show Send;
  - a book without an author shows its title alone.
- [x] 5.3 Mark the books on the reader, per design §6: the firmware's sanitizer, the `/Litres` folder and the `{author} - {title}.epub` pattern in `plugin.js`, and one folder listing per load. Verify with tests in which the SD card holds files at the names the checker gives, rendering `download.filename` from `litres/device.json` and passing it through `sanitizeFilename`:
  - books with such files are marked, including a Cyrillic title, a title with `?` and `:`, a name over 100 bytes and a book without an author;
  - a book whose name the checker refuses for its `..` is marked under that name with each run of dots replaced by `_`;
  - a `.part` file or an unrelated file marks no book;
  - with no `/Litres` folder, nothing is marked and the library loads;
  - `/Litres` is listed once per load.
- [x] 5.4 Search the loaded library, per design §5. Verify with tests:
  - part of an author's name finds their books;
  - `мертвые` finds `Мёртвые души`, and case is ignored;
  - the 51st match appears only after **Show more**;
  - a text that matches nothing says so;
  - searching sends no request.
- [x] 5.5 Send books, per design §7: the queue, the link request, `api.fetchToSd` with no headers, the mark, the ask before sending again, the failure messages, and stopping when the page closes. Verify with tests against the fake:
  - Send requests exactly one link for the book, with `Session-Id` and `extension=epub`, and the file request carries no `Session-Id`;
  - the file lands at the path the checker's reader download gives the same book from the same fake, holding `fake.files.epub(book)`, and the row is marked afterwards;
  - with no `/Litres` folder, the send creates it;
  - a book whose name the checker refuses for its `..` lands under that name with each run of dots replaced by `_`;
  - Send on a marked book asks first. Cancel requests no link and leaves the file, and Send again requests one link and replaces the file;
  - three Sends run in order, each link requested only after the previous book's file has finished;
  - with `downloadLimit: 1`, sending a book a second time says its downloads are used up, and leaves the file and the session file unchanged. The next queued send still runs;
  - a failed file transfer says the send failed and keeps the old copy;
  - with the container disconnected while sends wait, no further link is requested;
  - books the card can't send never get a link request.
- [x] 5.6 Drop the library on sign-out, on a new API address, and when a load finds the session rejected, per design §8. Verify with tests:
  - signing out after loading hides the library, and after signing in again the card offers Show my books;
  - saving another API address hides the library;
  - the section isn't offered while the card can't check the session.
- [x] 5.7 Fetch a file once more from the same link when its transfer fails, per design §7, and say so in the README. Verify with tests against the fake:
  - a transfer that fails once lands the book on the second try, with one link requested and the same link fetched twice;
  - a transfer that fails twice says the send failed, keeps the old copy, and requests no second link;
  - with the library dropped during a failed transfer, no second try is made.

## 6. Plugin documentation

- [x] 6.1 Update `litres/README.md` per design §13 and the README requirement in `web-library`. Say that sent books show in Browse Files at once and in Library once its index is rebuilt. Task 8.2 confirms this or corrects it. Verify with a test that the README names **Show my books** and the download folder as `device.json` declares it, and says that each send uses one of the book's downloads.
- [x] 6.2 Bump `litres/manifest.json` to `0.4.0`. Verify with `npm test`, which runs the manifest contract test.

## 7. Simulator check

- [x] 7.1 Add `--generated-books <n>` to `npm run simulator` and pass it to the fake. Verify by running `npm run simulator -- --generated-books 250`, opening the card in a browser, loading the library and finding the generated books in it.
- [x] 7.2 Add the steps "web UI library" and "web UI send" to `dev/simulator/check.mjs` after "web UI sign-in", against a fake with 150 generated books, per design §12. Give `dev/simulator/browser.mjs` a click by CSS selector and typing into a field. Verify:
  - the check passes;
  - it fails naming "web UI library" for a plugin copy (`--plugin`) whose `plugin.js` is 0.3.0's;
  - `--reader-only` still runs without Chrome.
- [x] 7.3 Update "Running in the simulator" in `docs/development.md`: the step table, `--generated-books`, and where books sent from the card land on the fake's card. Verify the documented commands as written.

## 8. Integration

- [x] 8.1 Run `npm test` and confirm it passes offline.
  - Outcome on 2026-10-11: all 279 tests passed in about 1.5 s, also with Node sending every request but those to `127.0.0.1` to a closed proxy (`NODE_USE_ENV_PROXY=1`, proxies set to `127.0.0.1:9`).
- [x] 8.2 Run `npm run simulator:check`, and look at its screenshots of the card's library and of a send. Then, in the simulator against the fake, send a book from the card:
  - on the reader, open the book from Browse Files;
  - open Library, and see whether it lists the book before its index is rebuilt.

  Record the outcome here. If the README's note on where sent books show up is wrong, correct it.
  - Outcome on 2026-10-11, firmware `26ccbe2` and simulator `1915ee0`: `npm run simulator:check` passed all nine steps in about 110 s. "web UI library" took about 7 s: the card loaded "my books" in two pages of 100 and the archive in one, and counted 156 books. "web UI send" took about 7 s. The screenshots show the books with their authors, the reasons on the four books the card can't send, the "On the reader" mark, a sent book, and the question before sending again. One earlier run failed "web UI library" because the simulator's web server never finished sending `plugin.js`, so the card never rendered. In later runs of `npm run simulator` with generated books, the card twice failed to read `config.json` and fell back to production's address, and once its first relay failed. So the check now loads the page once more when the card isn't ready, and its simulator sends every request but those to the fake to a closed proxy. The card's fallback to the default address when its settings can't be read is older than this change.
  - Then, on a fresh simulated SD card holding one other EPUB, Library was opened once, a book was sent from the card, and the reader was started again. Browse Files showed the book in the Litres folder at once, and it opened. Library didn't list it until its index was rebuilt: moving down to a book, holding the confirm button and choosing **Refresh library** listed it. Holding the button on the tabs reverses the sort instead, so the README now says to move down to a book first.

- [x] 8.3 Once the developer agrees to spend one download of a book they choose that is larger than 2 MB, the developer runs `npm run simulator -- --production` with their test client id. They load the library on the card, which costs nothing, and confirm that the books listed without Send are the ones they'd expect. They search for the chosen book and send it.
  - Confirm that the whole file lands in `/Litres` on the production card and that the reader opens it.
  - If the transfer fails after its first 2 MB, switch the send to the one-request fallback in design §7, cover it with a test, and repeat once the developer agrees to spend another download.
  - Remind the developer to sign out on the card afterwards, since the production card keeps a live session.

  Record the outcome here.
  - Outcome on 2026-10-11, firmware `26ccbe2` and simulator `1915ee0`: the developer ran `npm run simulator -- --production` with their test client id and loaded the library on the card. Production served "my books" in one page of 100 and an empty archive. The developer confirmed that the books listed without Send were the ones they expected: their 3 PDF books said "Not available as EPUB", and every other book offered Send. They sent books of 2.8, 4.4 and 7.4 MB. Each arrived whole in `/Litres` in 2 MB pieces with `Range`: two, three and four pieces. The reader opened them, and no `.part` file was left. So the one-request fallback isn't needed. Two sends failed on the device first: the simulator's log shows the device's fetch handler ending before it started those transfers, after their links had used a download. Sending again worked, so the card now tries a failed transfer once more with the same link (task 5.7). The developer was reminded to sign out on the production card.

## 9. Settings and a session the card can't read

- [x] 9.1 Read `config.json`, the session file and the page file through one reader that tells a missing file, a broken one and a failed read apart, and tries a broken or failed read three times in all, a second apart, per design §14. Verify with tests in which the device's `/download` fails as asked:
  - a settings read that fails once, with no answer or with HTTP 500, is tried again, and the card uses the file's address;
  - a settings read that fails three times says so and offers Try again, sends no request to the fake, and leaves the address field, Save and Restore default locked. Try again, once the SD card answers, signs the card in as usual;
  - a missing settings file, one that isn't JSON or an object, or one without a valid address: no request to the fake, a message, an empty address field, and Restore default writes production's address, keeping the file's `client_id` when it had one;
  - a session read that fails three times says so and offers Try again rather than sign-in, and a session file that isn't JSON shows as signed out;
  - a page file that fails to read once is read again, and the library loads.
- [x] 9.2 Say in the README's "API address" section what the card does when it can't read its settings. Update the check's reload in `dev/simulator/check.mjs`, which now waits out "Could not read" as well, and the paragraph on it in "The scripted check" in `docs/development.md`. Verify with `npm test`.
- [x] 9.3 Run `npm test` and `npm run simulator:check`, and confirm both pass.
  - Outcome on 2026-10-11: `npm test` passed all 286 tests, and `npm run simulator:check` passed all nine steps. In "web UI send", the simulator's web server dropped the card's first relay ("Could not check your Litres session"), and the check loaded the page once more. The card kept the fake's address throughout.

## Workflow follow-up

- Archive `add-web-library` after review.
- Outside this repository, consider raising with CrossPoint that the reader's plugin downloads and `/api/fetch` don't mark the Library index as stale, unlike web uploads.
