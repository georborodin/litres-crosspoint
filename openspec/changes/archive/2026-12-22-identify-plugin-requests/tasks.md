# Tasks

This change sits on #35 (`drop-archive`), which was still open when the work started: its branch came from `feat/drop-archive` at `7ba3ceb`, and moved to `main` at `f098651` once #35 had merged. Only 5.3 and group 6 talk to production. 5.3 needs no session and has no side effects. Group 6 is the developer's: it uses their session, and 6.2 costs one download.

## 1. The reader

- [x] 1.1 Add `"App-Id": "196"` and `"Device-Type": "CROSSPOINT"`, as strings, after `Client-Host` in the four requests of `litres/device.json` (design §1). Verify with tests in `test/litres-device-json.test.mjs`:
  - the exact header lists of the code request, the list requests and the file-link request end with the pair;
  - the test that runs a whole session for litres.ru and litres.pl finds both values on every API request, the code request and the polls included, and neither on the book's file;
  - every request in `device.json` whose URL starts with `{cfg.api}` has both headers, as strings, and the failure names one that hasn't (design §6). Check this by taking the pair out of one request and seeing the test name it;
  - with `app_id` and `device_type` in `config.json`, the reader still sends the plugin's values;
  - `reader.issues` stays empty, and `device.json` stays under 8 KB.

## 2. The card

- [x] 2.1 Add the constant `IDENTITY` to `litres/plugin.js` and have `litresHeaders()` add it (design §1). Verify with tests:
  - in `test/litres-library.test.mjs`, the test that runs a whole session on the card for litres.ru and litres.pl finds both values on every API request and neither on the book's file;
  - in `test/litres-library.test.mjs`, a book's file is still fetched with no headers at all;
  - in `test/litres-plugin.test.mjs`, with `app_id` and `device_type` in `config.json`, the card still sends the plugin's values;
  - in `test/litres-device-json.test.mjs`, the values in `device.json` equal `IDENTITY`, read from the source of `plugin.js`.
- [x] 2.2 Bump `litres/manifest.json` to the next minor version after `main`'s, 0.13.0 if #35 landed as 0.12.0. Verify that `test/manifest.test.mjs` passes, and `npm run ci` if #26 has merged.

## 3. The contract check

- [x] 3.1 Export `IDENTITY` from `dev/contract-check/registry.mjs` and add it to every API request in `call()` in `dev/contract-check/run.mjs` (design §3). Verify with tests in `test/contract-check.test.mjs`:
  - for each site the existing `Client-Host` test covers, every API request to both servers carries the pair and the check's own `User-Agent`, and the cover request carries neither header;
  - with `arts.files.link` named, the file requests carry neither header;
  - the check's `IDENTITY` equals the one in `litres/plugin.js`, read from its source as the tests read `SITES`.
- [x] 3.2 Let a registered request's `body` be a function that `call()` runs for each request it sends, and say so in the comment at the top of `registry.mjs`. Register `oauth.token.unknown-client` after `oauth.authorize-device.unknown-client` (design §4). Verify with tests in the same file:
  - the registry table lists it, without a session and without side effects;
  - against the fake, both servers answer 401 and the shapes match;
  - two runs in a row against the same target both match, and the target saw two different device codes;
  - against a stand-in that answers the token endpoint with production's 422 for an unknown app id, the request fails, naming 422 and 401;
  - named with `--site litres.pl`, it goes to litres.pl's API address, and a missing session file doesn't stop it.

## 4. The simulator check and the docs

- [x] 4.1 Add the last step, "plugin identity", to both step lists in `dev/simulator/check.mjs`, with a helper that keeps the requests each `clearRequests()` would drop. Send the pair with the check's own two list requests (design §5). Verify:
  - `npm run simulator:check` passes;
  - `--reader-only` passes with `$CHROME` pointing at nothing;
  - with a plugin copy (`--plugin`) whose `device.json` leaves the pair out of its download request, every earlier step passes and "plugin identity" fails, naming the file-link path.
  - Outcome on 2026-12-22, at firmware `67cd59b` and simulator `841f1db`, with `LITRES_SIM_DIR=$HOME/.cache/litres-crosspoint/simulator-2.1.0`: the check passed (5.2). `--reader-only` passed its seven steps with `$CHROME` at a path that doesn't exist. The plugin copy without the pair in its download request passed the thirteen steps before the last and failed "plugin identity": "sent without App-Id: 196 and Device-Type: CROSSPOINT: /foundation/api/arts/files/953829030/link".
- [x] 4.2 Update `docs/development.md`:
  - next to "API address", say which two headers the plugin sends, with which requests, that they aren't settings, and that a header's value in `device.json` must be a string;
  - in "Contract check", say that every API request carries the pair and how to tell the check's requests from real use. Add `oauth.token.unknown-client` to the table, and say what its failing means: Litres doesn't know the plugin's app id on that site, so nobody can sign in there;
  - in "Running in the simulator", add "plugin identity" to the step table and to what `--reader-only` runs.

  Verify that the test comparing the documented requests with the registry passes, and run the documented commands against the fake as written.
  - Outcome on 2026-12-22, with `npm run fake -- --port 8787` as the target: all 26 requests of a default run matched, `oauth.token.unknown-client` matched for each of the six sites in a row, and `arts.files.link` matched with an EPUB from both.

## 5. Integration

- [x] 5.1 Run `npm test` offline, with `NODE_USE_ENV_PROXY=1`, every proxy set to `127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only. Record the outcome here.
  - Outcome on 2026-12-22: all 473 tests passed in about 3 s. `feat/drop-archive` had 464 before the change.
- [x] 5.2 Run `npm run simulator:check` three times. Record how many runs pass here, and the step for any that fails.
  - Outcome on 2026-12-22, at the same pins and cache: 3 of 3 runs passed all fourteen steps. They ran at the same time, with `CROSSPOINT_SIM_HTTP_PORT` at 18180, 18190 and 18200, since the web UI's WebSocket takes the port after it. An earlier start of the three at 18081, 18082 and 18083 was stopped for that reason before any web UI step, and doesn't count.
- [x] 5.3 Run `NODE_USE_ENV_PROXY=1 npm run contract-check -- --site <host> oauth.token.unknown-client` against production for each of the six sites, one right after another. Every one must match, with 401 from production. Record each site's verdict here. If a site answers 422, the change waits.
  - Outcome on 2026-12-22 at 19:03, all six within 20 seconds: www.litres.ru, litres.com, litres.pl, litres.az, litres.uz and litres-tr.com each answered 401 and matched, with 5 key paths compared.

## 6. For the developer

- [x] 6.1 Run `NODE_USE_ENV_PROXY=1 npm run contract-check` against production with your session, for the default site and with `--site litres.com`. Every request must match. Record the verdicts here, without values.
  - Outcome on 2026-12-22: the developer ran it and reported 0 failed requests.
- [x] 6.2 Run `NODE_USE_ENV_PROXY=1 npm run contract-check -- arts.files.link` once. It costs one download of the first suitable book in your Recent list. It must match, with an EPUB from production: this is the request whose rules depend on `App-Id`. Record the verdict here.
  - Outcome on 2026-12-22: the developer ran it and reported 0 failed requests. The check passes this request only when production's link leads to an EPUB.

## Workflow follow-up

- Open one PR with the plan, the implementation and the recorded checks. It lands after #35 and before `prepare-release`.
- After a rebase, check that `main` hasn't already taken this change's version in `litres/manifest.json`. Done on 2026-12-22: `main` at `f098651` has 0.12.0, so this change keeps 0.13.0. The rebase had no conflicts and changed no file the simulator and contract checks ran on, so their outcomes above stand.
- `prepare-release` waited for this work with its README sentence about the account's list of devices (its task 5.5). That list only shows clients that have refresh tokens, and the plugin's client has none, so these headers don't put the reader on it.
- `add-reader-search` and `sync-reading-position` add requests to `device.json`. The test in 1.1 fails until theirs carry the pair.
