# Tasks

Three tasks talk to production. 7.3, and 7.6 after the rebase, run the default contract check for litres.ru, read-only, with the developer's session file. 8.1 is the developer's: it needs a book of theirs moved to the archive and back, and doesn't block the change.

## 1. The fake

- [x] 1.1 In `dev/fake-litres/state.mjs`, move the generated book not marked as the user's own out of the archive, into "my books", and say in the comment why archived generated books keep their English titles (design §5). Update the generated books' table and counts in "The seeded library" in `docs/development.md`. Verify with tests in `test/fake-litres-books.test.mjs`:
  - the generated books still hold one of each kind the card can't send, and each of the four is in "my books", by paging it at `art_groups=1&limit=100`, and in no page of the archive;
  - the archive still holds generated archived books;
  - every other fake test passes unchanged.
- [x] 1.2 Add a test to `test/fake-litres-books.test.mjs` for the model the README relies on (design §3): with 250 generated books, paging "my books", Reading now, Finished and the archive at `limit=100` finds no book of the archive in the other three.

## 2. The reader

- [x] 2.1 Remove the Archive list from `litres/device.json` (design §1). In `test/litres-device-json.test.mjs`, the reader's lists become three. Verify with tests in that file:
  - signed in, the reader offers Recent, Reading now and Finished, and sends nothing yet;
  - browsing every list requests Recent, Reading now and Finished, and never `/users/me/arts/archive`;
  - with generated books and 30 more archived, no archived book is on any page of the three lists, and an archived book taken out of the archive shows again in Recent;
  - a book being read, then archived, leaves Reading now;
  - a user without books gets three empty lists;
  - every list URL still asks for `art_types=0&art_types=24` and as many books a page as the reader shows, now for three URLs;
  - `device.json` stays under the reader's 8 KB limit;
  - every other test in the file passes, the downloads included.

## 3. The card

- [x] 3.1 In `litres/plugin.js`, load "my books" alone, and remove the `archived` field, the Archive shelf, its rule in `shelfOf()` and "(archived)" (design §2). Verify with tests in `test/litres-library.test.mjs`:
  - Show my books requests every page of "my books", then Reading now and Finished, at 100 a page with the session, and never `/users/me/arts/archive`;
  - the card lists every text book of "my books" once, in its order, and no archived book, and no row says "(archived)";
  - the shelves are All, Reading now, Not started and Finished, with the fake's counts, which add up to All, and each shows the books of Litres' list of that name, the rest on Not started;
  - an archived book that Litres listed in Reading now or Finished would be on no shelf, not even All, and so would a book read through a subscription, as before;
  - Recently acquired is "my books" in Litres' order, and Recently read is Reading now, then Finished, then the rest;
  - each of the four kinds the card can't send, from the generated books, shows its reason and no Send;
  - a failing page, a repeated cursor, a page without books and the 100-page stop behave as before, now without the archive's request;
  - every other test in the file passes.

## 4. The README and the version

- [x] 4.1 Update `litres/README.md` (design §4). Verify with tests in `test/manifest.test.mjs`:
  - the README names the three lists `device.json` offers, and no Archive list;
  - "Your books" says plainly that books moved to the archive on Litres show in none of the lists, Reading now and Finished included, nor on the card, and that taking a book out of the archive brings it back;
  - "Your whole library in the web UI" says archived books aren't listed, names the four shelves the card offers and no Archive shelf, and doesn't say "(archived)";
  - no part of the README says four lists, "then the archive" or "outside the archive".
- [x] 4.2 Bump `litres/manifest.json` to 0.12.0 (design §8). Verify that `npm test` passes, the manifest contract test included.

## 5. The contract check

- [x] 5.1 Remove `users.me.arts.archive`, `users.me.arts.archive.signed-out`, `users.me.arts.archive.page-2` and `users.me.arts.archive.library` from `dev/contract-check/registry.mjs` (design §6). Update "Contract check" in `docs/development.md`: the table, the paragraphs on the reader's lists and empty lists, and the example output. Verify with tests in `test/contract-check.test.mjs`:
  - the registry table lists no archive request;
  - the reader's list requests are the ones `device.json` sends for pages 1 and 2, for its three lists;
  - against the fake, the reader's pages and the card's library pages match, and no request reaches `/users/me/arts/archive` on either server;
  - `docs/development.md` lists exactly the registered requests;
  - the documented commands run as written against the fake.
  - Outcome on 2026-12-22: the contract-check tests passed, 62 of them. Against the fake in LAN mode, `npm run contract-check -- --target http://127.0.0.1:18787/foundation/api --sid-file <file>` matched all 25 requests, with and without `--site litres.pl`. The port was 18787, not the docs' 8787, to keep clear of the other workers.

## 6. The simulator

- [x] 6.1 In `dev/simulator/check.mjs`, open three lists in "reader lists", expect "my books", Reading now and Finished and four shelves in "web UI library", with no archived book on the card, take "Library before downloads"' book from the fake's archive, and expect at least four list requests in "web UI site" (design §7). Update the step table and the list of what the check goes through in "Running in the simulator", and "Running it by hand", in `docs/development.md`. Verify:
  - `npm run simulator:check` passes;
  - it fails naming "reader lists" for a plugin copy (`--plugin`) whose `device.json` still has the Archive list;
  - it fails naming "web UI library" for a plugin copy whose `plugin.js` still loads the archive;
  - `--reader-only` passes with `$CHROME` pointing at nothing.
  - Outcome on 2026-12-22, before the rebase (7.6), at firmware `83f9cc0` and simulator `a4397d2`, with `LITRES_SIM_DIR=$HOME/.cache/litres-sd-plugin/simulator`, the cache's path before the rename, and `CROSSPOINT_SIM_HTTP_PORT=18081`: the check passed every step five times (7.2). A plugin copy whose `device.json` keeps the Archive list failed "reader lists": "the reader offers a list after Finished, and opening it asked Litres for the archive". A copy whose `plugin.js` still loads the archive passed the eight steps before it and failed "web UI library", naming the archive's page among the requests. `--reader-only` passed its six steps with `$CHROME` at a path that doesn't exist; a first try failed "reader sign-in" on time, at a load average near 140 with no other simulator running, and the next passed.
  - Opening each list by Down presses alone, as before, couldn't tell three lists from four: the copy with the Archive list sent the same requests. So "reader lists" ends with Up from the picker's first row, which wraps around to its last row (`ButtonNavigator::previousIndex` at the pin), and that row has to be Finished. Design §7 says so.

## 7. Integration

- [x] 7.1 Run `npm test` and confirm it passes offline, with `NODE_USE_ENV_PROXY=1`, every proxy set to `127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only. Record the outcome here.
  - Outcome on 2026-12-22, before the rebase (7.6): all 448 tests passed in about 4 s, with `NODE_USE_ENV_PROXY=1`, every proxy set to `127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only. `main` had 444 before the change.
  - Earlier full runs, while the other workers built and ran simulators and the load average was between 50 and 160, each failed one timing test that this change doesn't touch: "a denied or expired code keeps the reader polling" in `test/litres-device-json.test.mjs` once, before any edit, and "an expired code stops the sign-in and offers to start again" in `test/litres-plugin.test.mjs` once. Each file passed when run again on its own, three times for the second.
- [x] 7.2 Run `npm run simulator:check` at the pins on this branch, with `CROSSPOINT_SIM_HTTP_PORT=18081`, five times. Record how many runs pass, and for each failure its step and whether it was a lost request or a timing failure under another simulator's load. Record the outcome here.
  - Outcome on 2026-12-22, before the rebase (7.6), at firmware `83f9cc0` and simulator `a4397d2`, with `LITRES_SIM_DIR=$HOME/.cache/litres-sd-plugin/simulator`, the cache's path before the rename: 5 of 5 runs passed all thirteen steps, about 2 minutes 20 seconds each, each started only once no other worker's simulator check had run for 30 seconds, at load averages between 5 and 11. "reader lists" took 25.6 s every time, and "web UI library" about 8 s, or 34 s in the first run, which ended at a load average of 66. No request was lost. The cached simulator was built with `fix-simulator-request-race`'s main-loop patch, as for `exclude-pdf-books`; `main` doesn't have that change yet. In run 5's screenshots the reader's picker shows Recent, Reading now and Finished, and the card's Reading now shelf its six books.
  - Eight earlier runs, from 13:26 to 13:44 while other workers built and checked their simulators, at load averages between 35 and 190, don't count. I stopped one to change the check. Four failed on time: "reader sign-in" waiting for the code, "reader lists" with no list opened because the plugin opened at 22.5 s instead of about 5, and "web UI sign-out" twice because Chrome didn't start within 15 seconds. Three failed "web UI sign-out" with "Litres could not be reached". Each of those met a simulator an earlier run had left running: when Chrome doesn't start, a web UI step leaves its simulator running (`launchBrowser` comes before the `try` whose `finally` stops it), and that simulator keeps 18081 and 18082, so the next run's browser reached its card, whose fake was gone. The five counted runs were set to kill any such simulator after each run, and none was left.
  - The web UI's WebSocket takes the port after `CROSSPOINT_SIM_HTTP_PORT`, so this check at 18081 and the `move-to-crosspoint-2-1` worker's at 18082 can't run at the same time.
- [x] 7.3 Run the default contract check against production for litres.ru, `NODE_USE_ENV_PROXY=1 npm run contract-check`, with the developer's session file. Every request must match. Record the verdicts here, without values, and which lists production returned empty.
  - Outcome on 2026-12-22, before the rebase (7.6), twice, with `--sid-file ~/.config/litres-sd-plugins/sid`, the session file's path before the rename: all 25 requests matched, and none went to the archive. Recent's page 2 was compared, with 4 key paths counted as not compared below a list the fake returned empty. Reading now held books, and its page 2 was empty in both. Finished was empty in production: `users.me.arts.finished` and `users.me.arts.finished.library` compared 8 key paths and counted 135 as not compared. `users.me.arts.page-zero` and `users.me.arts.unknown-art-type` got 422 from both. Production's only extra key paths, listed for information, were `prices.is_price_alignment_available` and `top_rating` on the list items, and four more on the details.
  - Earlier the same day, before the change, `users.me.arts.archive.library` matched with 8 key paths compared and 135 not compared: the developer's archive is empty, so production couldn't show whether Reading now or Finished lists an archived book (design §3).
- [x] 7.4 Run `openspec validate --specs --strict` after the sync of the main specs, and record the outcome here.
  - Outcome on 2026-12-22: all 8 main specs passed, and `openspec validate drop-archive --strict` passed before the change moved to the archive.
- [x] 7.6 Rebase onto `main` once `rename-to-litres-crosspoint` (#33) and `move-to-crosspoint-2-1` (#34) have merged, take 0.12.0, and run the checks of 7.1 to 7.4 again at the new pins, with the two plugin copies of 6.1. Record the outcome here.
  - Outcome on 2026-12-22, rebased onto `main` at `fab8d3e`, with the plugin at 0.11.0 there:
    - Conflicts: `litres/device.json`, where the three lists keep #34's literal `limit=17` and only the Archive entry goes, 131 bytes, leaving 1,979; and "The scripted check" in `docs/development.md`, which keeps #34's text on the Plugins page with three lists. The bump to 0.11.0 became one to 0.12.0. Everything else, `dev/simulator/check.mjs` and the README's 2.0.0 and Plugins sections included, merged as it was. The main specs hold both changes: `simulator-check` has #34's requirements and this change's three lists, and `contract-check` the new session file's path and the three lists.
    - `npm test`: all 464 tests passed in about 5 s offline, with `NODE_USE_ENV_PROXY=1`, every proxy set to `127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only.
    - `openspec validate --specs --strict`: all 9 main specs passed, `supported-firmware` among them.
    - `npm run simulator:check` at CrossPoint 2.1.0 (`67cd59b`) and simulator `841f1db`, with `LITRES_SIM_DIR=$HOME/.cache/litres-crosspoint/simulator-2.1.0`, the cache #34 built, and `CROSSPOINT_SIM_HTTP_PORT=18081`: 5 of 5 runs in a row passed all thirteen steps, 2 minutes 16 seconds to 2 minutes 38 seconds each, at load averages between 9 and 47, with no other simulator running. "reader lists" took about 25.6 s, and "web UI library" 7 to 16 s. The reader's picker shows Recent, Reading now and Finished. Up from its first row still wraps to Finished: 2.1.0's `ButtonNavigator::previousIndex` wraps as before.
    - The plugin copy whose `device.json` keeps the Archive list, with #34's URLs, failed "reader lists": "the reader offers a list after Finished, and opening it asked Litres for the archive". The copy whose `plugin.js` is `main`'s, which loads the archive, passed the eight steps before it and failed "web UI library", naming the archive's page among the requests. `--reader-only` passed its six steps with `$CHROME` at a path that doesn't exist.
    - The default contract check against production for litres.ru, `NODE_USE_ENV_PROXY=1 npm run contract-check`, read the developer's session from the new default, `~/.config/litres-crosspoint/sid`: all 25 requests matched, none to the archive. As before, Recent's page 2 was compared, Reading now held books with an empty page 2, and Finished was empty.

## 8. For the developer

- [ ] 8.1 The developer confirms decision 3's model against production, when convenient. On litres.ru, move a book they are reading to the archive, then run `LITRES_CLIENT_ID=<test client id> npm run simulator -- --production`, open Reading now on the reader, and load the library on the card. By the model, the book is in neither. Then take the book out of the archive, open Reading now again, and check that it is back. Select no book, and sign out on the card at the end. Record here what was seen, without titles. If Reading now still showed the archived book, decision 3 says what follows.

## Workflow follow-up

- Open a PR against `main`, where `exclude-pdf-books` (#32) has merged.
- On archiving, update the Purpose of `openspec/specs/reader-catalog/spec.md`, which names four lists, Archive among them. Deltas can't change a Purpose. Done with the sync of the main specs.
- In `openspec/changes/add-not-started-list/proposal.md`, say that the reader offers three lists and that Not started would be a fourth, in a commit of its own, and change nothing else there. `add-reader-search`'s proposal names no list count and needs no change. Done.
- The change is archived with 8.1 open: it is the developer's, and doesn't block the change. Tick it in the archived `tasks.md` once it has run.
- After a rebase onto `main`, check that `main` hasn't already taken 0.11.0 in `litres/manifest.json`. `move-to-crosspoint-2-1` (#34) took 0.11.0 and landed first, so this change takes 0.12.0, and its list URLs keep #34's literal `limit=17`. Done with the rebase (7.6).
