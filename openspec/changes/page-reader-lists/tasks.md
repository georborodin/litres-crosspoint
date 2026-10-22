# Tasks

Two tasks talk to production, both the developer's to run: 5.3 runs the contract check with the developer's session, and 5.4 pages the lists on the simulator signed in with the developer's account. Neither sends a request with side effects.

## 1. The fake pages by page number

- [x] 1.1 In `dev/fake-litres/routes/arts.mjs`, add production's page-number mode to the four lists (design §3): a request with `page` or `page_size` gets page `page` of `page_size` books from the filtered list, `limit` of them, `limit` defaulting to `page_size`, with `next_page` and `previous_page` built from the request's query with `page` moved to the end. Requests without either parameter page by cursor as before. Verify with tests in `test/fake-litres-page-numbers.test.mjs`:
  - on each of the four lists, page 1 at `page_size=2&limit=3` holds the first three books, page 2 starts at the third, and the pages' first two books, concatenated, are the cursor walk at `limit=2`;
  - Recent at `page=1&page_size=16&limit=17` holds 17 books, its `next_page` is `/api/users/me/arts?art_groups=1&page_size=16&limit=17&page=2`, and page 2 holds the rest with no `next_page` and a `previous_page` with `page=1`;
  - exactly `page_size` books: page 1 holds them all with no `next_page`;
  - a page past the end answers 200 with no books, no `next_page`, and a `previous_page` to the page before;
  - without `limit`, a page holds `page_size` books;
  - with `art_groups` repeated, the links keep both, in order, with `page` last;
  - another user gets an empty page 1;
  - every existing fake test still passes unchanged.
- [x] 1.2 Add production's page-number errors (design Context and §3) to `dev/fake-litres/errors.mjs` and the routes, checked after the session. Verify with tests:
  - `page=0`, `page=abc`, `page=10001`, `page_size=0`, `page_size=101`, `limit=0` and `limit=101`, each with the other page parameter valid, get 422 `ParamValidationError` with the generic detail and one `error_descriptions` entry whose `loc` names the parameter;
  - `page=0&page_size=0` gets one entry for each, `page` first;
  - `page=1&page_size=16` with an `after` cursor, and with a `before` one, gets the mixed-modes detail, and with `after=` empty gets 200;
  - `page=1` alone and `page_size=16` alone get the pairing detail;
  - `page=1&page_size=16&limit=15` gets the limit detail;
  - without a session, `page=0&page_size=16` gets 403 `PermissionMissing`.
- [x] 1.3 Describe page-number paging in "Fake Litres API" in `docs/development.md`, and move its reader `curl` lines to the reader's page-number requests. Verify that the documented `curl` lines run as written against `npm run fake`.

## 2. The reader pages its lists

- [x] 2.1 Change the four list URLs in `litres/device.json` to `?art_groups=1&page={page}&page_size=16&limit={limit}` (design §1). Verify with tests in `test/litres-device-json.test.mjs`:
  - each list's page 1 requests `page=1&page_size=16&limit=17` with the session and `Client-Host`, and `reader.issues` is empty;
  - Recent's page 1 shows the first 16 text books with a next page, and page 2 shows the rest with none;
  - with generated books, and books moved into Reading now and Finished in the fake's state, each of the four lists' pages, concatenated, are its text books in order, each once, and only the last page has no next page;
  - a list of exactly 16 text books has no next page, and one of 17 has a page 2 of one book;
  - every browse URL's `page_size` equals `browse.page_size`, which is at most the firmware's 16;
  - `device.json` stays under the reader's 8 KB limit.
- [x] 2.2 Update `litres/README.md` (design §6) and bump `litres/manifest.json` to the next minor version. Verify with tests in `test/manifest.test.mjs`:
  - the README says the lists show 16 books a page, names "Next Page" and "Previous Page", and says a book can repeat or be skipped at a page boundary when the list changes;
  - the known gaps name the missing search, and no part of the README says a list shows only 16 books;
  - `npm test` passes, the manifest contract test included.

## 3. The contract check

- [x] 3.1 In `dev/contract-check/registry.mjs`, send each reader list's page 1 with and without a session under the existing names, add each list's `.page-2` with a session and `users.me.arts.page-zero`, and take the first Recent book from the reader's page 1 (design §4). Verify with tests in `test/contract-check.test.mjs`:
  - the registry table lists the new paths and names;
  - a test renders `device.json`'s four URLs for pages 1 and 2 and finds them in the registry, and fails naming the list when one differs;
  - against the fake, every new request matches, and `users.me.arts.page-zero` gets 422 on both;
  - against a fake that ignores `page`, standing in for production without page numbers, `users.me.arts.page-zero` fails naming 200 and 422;
  - against a fake whose lists hold 16 books or fewer, standing in for production, the page-2 requests match and list the item paths as not compared;
  - in `dev/contract-check/shape.mjs`, production's key paths below a list the fake returned empty are counted as not compared, on one line, instead of listed one by one (design §4), and against a stand-in whose Reading now is longer than the fake's, its page 2 matches with that line and no "only in production" line;
  - `docs/development.md` lists exactly the registered requests.
- [x] 3.2 Document the new requests in "Contract check" in `docs/development.md`, and what a failing `users.me.arts.page-zero` means. Verify that the documented commands run as written against the fake.

## 4. The simulator

- [x] 4.1 In `dev/simulator/check.mjs`, page Recent in "reader lists" to page 2 with Up and Enter, back to page 1 with Enter, then open the other lists as before, and check the requests (design §5). Save a screenshot of page 2. Verify:
  - `npm run simulator:check` passes;
  - it fails naming "reader lists" for a plugin copy (`--plugin`) whose `device.json` has the old `?art_groups=1&limit=16` URLs;
  - `--reader-only` passes with `$CHROME` pointing at nothing.
  - Outcome on 2026-10-22, firmware `26ccbe2` and simulator `1915ee0`: the check passed, "reader lists" in about 27 s. A plugin copy with the old URLs failed naming "reader lists", for the four lists requested without a page number, and `--reader-only` passed with `$CHROME` pointing at nothing.
- [x] 4.2 Update "Running in the simulator" in `docs/development.md`: the "reader lists" row of the step table, and the page-2 screenshot. Verify the documented commands as written.

## 5. Integration

- [x] 5.1 Run `npm test` and confirm it passes offline, with `NODE_USE_ENV_PROXY=1` and every proxy set to `127.0.0.1:9`. Record the outcome here.
  - Outcome on 2026-10-22: all 426 tests passed in about 3.9 s, with `NODE_USE_ENV_PROXY=1`, every proxy set to `127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only.
- [x] 5.2 Run `npm run simulator:check` five times. Record how many runs pass, and for each failure its step and whether it was a lost request. In a passing run's page-2 screenshot, confirm that the reader shows "Previous Page" first, selected, and then Recent's 17th book. Record the outcome here.
  - Outcome on 2026-10-22, firmware `26ccbe2` and simulator `1915ee0`: 2 of 5 runs passed every step, in about two and a half minutes each. "reader lists" passed in all five, in about 27 s. The three failures were each a request the simulator's web server lost, in the card's steps: the library's first fetch after choosing litres.pl in "web UI site", which the simulator never acted on; the kept site's write in "web UI site", which lost its query and was refused, so the card rightly changed nothing; and the card's first relay in "web UI sign-in", which the simulator never acted on. In one passing run the card wasn't ready on the first load of "web UI send", and the check's reload passed. Run 5's page-2 screenshot shows "Previous Page" first, selected, then Recent's 17th book, "The Golovlyov Family".
  - An earlier batch of five, while an antivirus scan held the machine's load above 30, failed in its first two steps: opening Recent blocked the reader for 25 s, so the timed key presses came too early. The runs above waited for a load below 6.
- [x] 5.3 The developer runs `NODE_USE_ENV_PROXY=1 npm run contract-check` against production with their session, for the default site and with `--site litres.com`. Every request must match, `users.me.arts.page-zero` included. Record the verdicts here, without values, and whether each list's page 2 was compared or empty.
  - First run on 2026-10-22, the default site: 27 of 28 requests matched. `users.me.arts.page-zero` got 422 from both servers, so production pages by page number. Recent's page 2 was compared, with production's paths below lists the fake returned empty counted on one line. Reading now's page 2 was empty on both servers, and Finished and Archive are empty in the developer's account. `users.me` failed on `payload.data.following_content`, which production stopped sending on 2026-10-16 and the plugin never reads; the fake dropped it in its own commit. Left: a run with that fix, and one with `--site litres.com`.
  - Second and third runs on 2026-10-22, with the fake's `users.me` fixed: for the default site and with `--site litres.com`, each 28 of 28 requests matched.
- [x] 5.4 The developer runs `LITRES_CLIENT_ID=<test client id> npm run simulator -- --production`, signs in on the reader, and pages a list that holds more than 16 books to its second page and back, and to its last page if it is near. The second page must start right after the first page's last book, and the last page must offer no next page. A list of 16 books or fewer must offer no next page. Sign out at the end. Record what was seen here, without book titles or counts.
  - Outcome on 2026-10-22: the developer paged the lists on the production simulator, signed in with their account, as above, and reported all good.

## Workflow follow-up

- Open a PR for the implementation.
- Land it before or after `prepare-release` and `move-library-refresh-upstream`, not together. The second to land rebases, and takes `litres/manifest.json` to the next minor version after the first.
- On archiving, update the Purpose of `openspec/specs/reader-catalog/spec.md`, which still says each list holds its first 16 books. Deltas can't change a Purpose.
