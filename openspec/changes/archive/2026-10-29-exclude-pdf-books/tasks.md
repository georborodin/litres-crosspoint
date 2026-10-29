# Tasks

Three tasks talk to production, all the developer's to run: 5.3 checks that every API host takes `art_types`, 5.4 runs the full contract check, and 5.5 opens the lists on the simulator signed in with the developer's account. None sends a request with side effects. 5.3 is the gate: the change doesn't land until it passes.

## 1. The fake filters by art type

- [x] 1.1 In `dev/fake-litres/routes/arts.mjs`, filter the four lists by every `art_types` value, together with `art_groups`, before either paging mode cuts the page (design §3). Verify with tests in a new `test/fake-litres-art-types.test.mjs`, against a fake with generated books, whose PDF book and EPUB book the tests place in each list through the fake's state:
  - on each of the four lists, `art_types=0&art_types=24` returns the list's books in Litres' own format and its EPUB books, in the list's order, and no PDF book or audiobook;
  - `art_groups=1&art_types=0&art_types=24` returns the same, `art_groups=1&art_types=4` only the PDF book, and `art_groups=1` alone the PDF book among the text books, as before;
  - `art_groups=2&art_types=0` answers 200 with no books and both links null, and with `page=2&page_size=16` 200 with no books, no `next_page` and a `previous_page` with `page=1`;
  - with the PDF book between two of the list's books, `art_types=0&art_types=24&page_size=2&limit=3` pages 1 and 2 hold only the two types, page 2 starts with page 1's third book, and page 1's `next_page` is the list's path with `?art_types=0&art_types=24&page_size=2&limit=3&page=2`;
  - by cursor at `limit=1` across the PDF book, `next_page` keeps both values, and following it gives the next book of the two types, never the PDF book or an empty page;
  - `art_types=25` answers 200 with no books;
  - another user gets an empty list;
  - every existing fake test passes unchanged.
- [x] 1.2 Refuse an `art_types` value that isn't one of production's art type numbers, as production does (design Context and §3). List those numbers in `dev/fake-litres/state.mjs` beside the `art_type` constants. Verify with tests in the same file:
  - on each of the four lists, `art_types=maybe` and `art_types=2` each get 422 `ParamValidationError` with the generic detail and one `error_descriptions` entry: `loc` `["query", "art_types", "0"]`, `msg` "Input should be 0, 1, 4, 10, 11, 12, 16, 17, 18, 19, 22, 23, 24, 25, 26, 27 or 28" and `type` `enum`. The whole body is asserted;
  - `art_types=0&art_types=maybe` gets one entry with index `"1"`, and `art_types=maybe&art_types=x` two entries, `"0"` then `"1"`;
  - `page=0&page_size=16&art_types=maybe` gets two entries, the page's first;
  - `page=1&art_types=maybe` gets the pairing detail and no `art_types` entry;
  - without a session, and with a session the fake doesn't know, `art_types=maybe` gets 403 `PermissionMissing`.
- [x] 1.3 Add `search`, the query string as sent, to each record of the fake's request log in `dev/fake-litres/server.mjs`, keeping `query` as it is (design §3). Verify with a test in `test/fake-litres.test.mjs`: after a request with `art_types=0&art_types=24&page=1`, `new URLSearchParams(record.search).getAll('art_types')` is `['0', '24']`, and `query` is unchanged. The existing request-log test still passes.
- [x] 1.4 Describe `art_types` in "Fake Litres API" in `docs/development.md`: the values, how the filter combines with `art_groups`, the 422, and the log's `search`. Move its reader `curl` lines to the reader's new requests. Verify that the documented `curl` lines run as written against `npm run fake`.

## 2. The reader lists the two types

- [x] 2.1 Change the four list URLs in `litres/device.json` to `?art_types=0&art_types=24&page={page}&page_size=16&limit={limit}` (design §1). In `test/litres-device-json.test.mjs`, the books a list shows become the two types instead of `TEXT_BOOK_TYPES`. Add a helper that moves the generated PDF book into a list, as `moveGenerated` moves text books. Verify with tests in that file:
  - each list's page 1 requests `art_types=0&art_types=24&page=1&page_size=16&limit=17`, with no `art_groups`, with the session and `Client-Host`, and `reader.issues` is empty;
  - with generated books, and the PDF book moved to the top of each list in turn, each list's pages, concatenated, are its books of the two types in order, each once, and the PDF book is on none;
  - with the PDF book among Recent's first 16, page 1 holds 16 books of the two types and page 2 starts right after page 1's last;
  - the generated EPUB book is listed;
  - no audiobook appears in any list, and a user without books gets four empty lists;
  - every list URL's `art_types` values equal `EPUB_TYPES` in `litres/plugin.js`, read from its source as the contract-check tests read `SITES`;
  - `device.json` stays under the reader's 8 KB limit;
  - every other test in the file passes, the downloads included.
- [x] 2.2 Update `litres/README.md` (design §6) and bump `litres/manifest.json` to 0.10.0. Verify with tests in `test/manifest.test.mjs`:
  - "What it does" and "Your books" say the reader's lists hold books in Litres' own format and EPUB books, and that PDF books and audiobooks aren't listed;
  - "Your books" says the web UI card lists PDF books, marked "Not available as EPUB";
  - "Known gaps" names the missing search and DRM-protected books, and doesn't mention PDF books;
  - `npm test` passes, the manifest contract test included.

## 3. The contract check

- [x] 3.1 In `dev/contract-check/registry.mjs`, move `readerPage` to `?art_types=0&art_types=24&page=N&page_size=16&limit=17`, and add `users.me.arts.unknown-art-type`, `GET /users/me/arts?art_types=maybe&limit=1` with a session (design §4). The card's requests keep `art_groups=1`. Verify with tests in `test/contract-check.test.mjs`:
  - the registry table lists the new paths and the new request;
  - the test that renders `device.json`'s four URLs for pages 1 and 2 finds them in the registry;
  - against the fake, every reader list request matches, and `users.me.arts.unknown-art-type` gets 422 from both;
  - against a fake that ignores `art_types`, standing in for production before the deploy, `users.me.arts.unknown-art-type` fails naming 200 and 422, while the reader's list requests still match;
  - `--site litres.pl` with the request named resolves to litres.pl's API address and selects only that request, and against the fake it carries `Client-Host: litres.pl`;
  - `docs/development.md` lists exactly the registered requests.
- [x] 3.2 In "Contract check" in `docs/development.md`, update the reader's request rows and add `users.me.arts.unknown-art-type`. Say what its failing means, that the reader then lists every type on that host, and to restore `art_groups=1` in the four URLs until production takes `art_types` again. Give the commands that check each of the six sites. Verify that the documented commands run as written against the fake.

## 4. The simulator

- [x] 4.1 In `dev/simulator/check.mjs`, compare each list request's `art_types` values, read from the log's `search`, and the absence of `art_groups` in "reader lists", and fetch the first Recent book in "reader download" with the reader's new query (design §5). Verify:
  - `npm run simulator:check` passes;
  - it fails naming "reader lists" for a plugin copy (`--plugin`) whose `device.json` has the `art_groups=1` URLs;
  - `--reader-only` passes with `$CHROME` pointing at nothing.
  - Outcome on 2026-10-28, firmware `83f9cc0` and simulator `a4397d2`: the check passed every step, "reader lists" in about 27 s. A plugin copy with the `art_groups=1` URLs failed "reader lists", naming Recent, Reading now, Finished and Archive as asked for without the two book types, and `--reader-only` passed with `$CHROME` pointing at nothing.
- [x] 4.2 Update the "reader lists" row of the step table in "Running in the simulator" in `docs/development.md`. Verify the documented commands as written.

## 5. Integration

- [x] 5.1 Run `npm test` and confirm it passes offline, with `NODE_USE_ENV_PROXY=1`, every proxy set to `127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only. Record the outcome here.
  - Outcome on 2026-10-28: all 444 tests passed, with `NODE_USE_ENV_PROXY=1`, every proxy set to `127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only.
- [x] 5.2 Run `npm run simulator:check` five times. Record how many runs pass, and for each failure its step and whether it was a lost request. Note whether `fix-simulator-request-race` had landed. The check's fake holds the generated PDF book as Recent's 20th text book, which `art_groups=1` showed fourth on page 2. In a passing run's page-2 screenshot, confirm that page 2 still starts with the 17th text book and that the PDF book isn't on it. Record the outcome here.
  - Outcome on 2026-10-28, firmware `83f9cc0` and simulator `a4397d2`: 5 of 5 runs passed every step, about two and a half minutes each, with the load average between 3 and 5. "reader lists" passed in all five, in about 27 s. No request was lost, and the card loaded the first time in every run. `fix-simulator-request-race` hadn't landed on `main`, but the cached simulator had been built with its `main-loop-handlers.patch`, so the web server ran each request on the main loop. This branch's check is `main`'s, without that change's own edits to it. Run 5's page-2 screenshot shows "Previous Page" first, selected, then Recent's 17th text book, "The Golovlyov Family". Its 4th book, where `art_groups=1` showed the PDF book, is now the DRM-protected "Собрание сочинений. Том 1" by Alexander Pushkin, not the PDF book of the same title by Ivan Goncharov. The screenshot shows the page's first 10 books, none of them the PDF book, in the fake's order.
- [x] 5.3 The gate. The developer runs `NODE_USE_ENV_PROXY=1 npm run contract-check -- --site <host> users.me.arts.unknown-art-type` with their session for each of `www.litres.ru`, `litres.com`, `litres.pl`, `litres.az`, `litres.uz` and `litres-tr.com`. Every one must match, with 422 from production. Record each host's verdict here. If any host gets 200, the change waits, and the run is repeated later.
  - Outcome on 2026-10-29: the developer ran `users.me.arts.unknown-art-type` with their session for each of `www.litres.ru`, `litres.com`, `litres.pl`, `litres.az`, `litres.uz` and `litres-tr.com`. Production answered 422 on all six, so every host takes `art_types`, and the gate passed.
- [x] 5.4 The developer runs `NODE_USE_ENV_PROXY=1 npm run contract-check` against production with their session, for the default site and with `--site litres.com`. Every request must match. Record the verdicts here, without values, and whether each list's page 2 was compared or empty.
  - Outcome on 2026-10-29: the developer ran the full check against production with their session, for the default site and with `--site litres.com`. Every request matched on both. Whether each list's page 2 was compared or empty wasn't reported.
- [x] 5.5 The developer runs `LITRES_CLIENT_ID=<test client id> npm run simulator -- --production`, signs in on the reader, and opens each of the four lists, paging one that holds more than 16 books. No PDF book or audiobook may appear, and each page but the last must hold 16 books. Select no book. Sign out at the end. Record what was seen here, without book titles or counts, and whether the account holds a PDF book at all.
  - Outcome on 2026-10-29: the developer opened the four lists on the production simulator, signed in with their account, and paged a list of more than 16 books. Only books the reader can download appeared: no PDF book and no audiobook, though the account holds a PDF book. Each page but the last held 16 books.

## Workflow follow-up

- Open a PR for the implementation. It lands only after 5.3 passes on all six hosts, which it did on 2026-10-29.
- After a rebase, check that `main` hasn't already taken 0.10.0 in `litres/manifest.json`.
- On archiving, update the Purpose of `openspec/specs/reader-catalog/spec.md`, which said the four lists hold the user's text books. Deltas can't change a Purpose. Done with the sync of the main specs.
- `add-not-started-list` and `add-reader-search` plan their reader requests on these URLs. Their new requests carry `art_types=0&art_types=24` too.
