# Tasks

Two tasks talk to production. 7.3 is the default contract check for litres.ru, read-only, with the developer's session file. 7.5 is the developer's: it needs a book of theirs moved to the archive and back, and doesn't block the change.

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

- [ ] 6.1 In `dev/simulator/check.mjs`, open three lists in "reader lists", expect "my books", Reading now and Finished and four shelves in "web UI library", with no archived book on the card, take "Library before downloads"' book from the fake's archive, and expect at least four list requests in "web UI site" (design §7). Update the step table and the list of what the check goes through in "Running in the simulator", and "Running it by hand", in `docs/development.md`. Verify:
  - `npm run simulator:check` passes;
  - it fails naming "reader lists" for a plugin copy (`--plugin`) whose `device.json` still has the Archive list;
  - it fails naming "web UI library" for a plugin copy whose `plugin.js` still loads the archive;
  - `--reader-only` passes with `$CHROME` pointing at nothing.

## 7. Integration

- [ ] 7.1 Run `npm test` and confirm it passes offline, with `NODE_USE_ENV_PROXY=1`, every proxy set to `127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only. Record the outcome here.
- [ ] 7.2 Run `npm run simulator:check` at the pins on this branch, firmware `83f9cc0` and simulator `a4397d2`, with `CROSSPOINT_SIM_HTTP_PORT=18081`, five times. Record how many runs pass, and for each failure its step and whether it was a lost request or a timing failure under another simulator's load. Record the outcome here.
- [ ] 7.3 Run the default contract check against production for litres.ru, `NODE_USE_ENV_PROXY=1 npm run contract-check`, with the developer's session file. Every request must match. Record the verdicts here, without values, and which lists production returned empty.
- [ ] 7.4 Run `openspec validate --specs --strict` after the sync of the main specs, and record the outcome here.
- [ ] 7.5 The developer confirms decision 3's model against production, when convenient. On litres.ru, move a book they are reading to the archive, then run `LITRES_CLIENT_ID=<test client id> npm run simulator -- --production`, open Reading now on the reader, and load the library on the card. By the model, the book is in neither. Then take the book out of the archive, open Reading now again, and check that it is back. Select no book, and sign out on the card at the end. Record here what was seen, without titles. If Reading now still showed the archived book, decision 3 says what follows.

## Workflow follow-up

- Open a PR against `main`, where `exclude-pdf-books` (#32) has merged.
- On archiving, update the Purpose of `openspec/specs/reader-catalog/spec.md`, which names four lists, Archive among them. Deltas can't change a Purpose.
- In `openspec/changes/add-not-started-list/proposal.md`, say that the reader offers three lists and that Not started would be a fourth, in a commit of its own, and change nothing else there. `add-reader-search`'s proposal names no list count and needs no change.
- After a rebase onto `main`, check that `main` hasn't already taken 0.11.0 in `litres/manifest.json`.
