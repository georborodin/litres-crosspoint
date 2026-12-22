# Tasks

Start from `main` once #35 (`drop-archive`) has merged. Only 5.3 and group 6 talk to production. 5.3 needs no session and has no side effects. Group 6 is the developer's: it uses their session, and 6.2 costs one download.

## 1. The reader

- [ ] 1.1 Add `"App-Id": "196"` and `"Device-Type": "CROSSPOINT"`, as strings, after `Client-Host` in the four requests of `litres/device.json` (design §1). Verify with tests in `test/litres-device-json.test.mjs`:
  - the exact header lists of the code request, the list requests and the file-link request end with the pair;
  - the test that runs a whole session for litres.ru and litres.pl finds both values on every API request, the code request and the polls included, and neither on the book's file;
  - every request in `device.json` whose URL starts with `{cfg.api}` has both headers, as strings, and the failure names one that hasn't (design §6). Check this by taking the pair out of one request and seeing the test name it;
  - with `app_id` and `device_type` in `config.json`, the reader still sends the plugin's values;
  - `reader.issues` stays empty, and `device.json` stays under 8 KB.

## 2. The card

- [ ] 2.1 Add the constant `IDENTITY` to `litres/plugin.js` and have `litresHeaders()` add it (design §1). Verify with tests:
  - in `test/litres-library.test.mjs`, the test that runs a whole session on the card for litres.ru and litres.pl finds both values on every API request and neither on the book's file;
  - in `test/litres-library.test.mjs`, a book's file is still fetched with no headers at all;
  - in `test/litres-plugin.test.mjs`, with `app_id` and `device_type` in `config.json`, the card still sends the plugin's values;
  - in `test/litres-device-json.test.mjs`, the values in `device.json` equal `IDENTITY`, read from the source of `plugin.js`.
- [ ] 2.2 Bump `litres/manifest.json` to the next minor version after `main`'s, 0.13.0 if #35 landed as 0.12.0. Verify that `test/manifest.test.mjs` passes, and `npm run ci` if #26 has merged.

## 3. The contract check

- [ ] 3.1 Export `IDENTITY` from `dev/contract-check/registry.mjs` and add it to every API request in `call()` in `dev/contract-check/run.mjs` (design §3). Verify with tests in `test/contract-check.test.mjs`:
  - for each site the existing `Client-Host` test covers, every API request to both servers carries the pair and the check's own `User-Agent`, and the cover request carries neither header;
  - with `arts.files.link` named, the file requests carry neither header;
  - the check's `IDENTITY` equals the one in `litres/plugin.js`, read from its source as the tests read `SITES`.
- [ ] 3.2 Let a registered request's `body` be a function that `call()` runs for each request it sends, and say so in the comment at the top of `registry.mjs`. Register `oauth.token.unknown-client` after `oauth.authorize-device.unknown-client` (design §4). Verify with tests in the same file:
  - the registry table lists it, without a session and without side effects;
  - against the fake, both servers answer 401 and the shapes match;
  - two runs in a row against the same target both match, and the target saw two different device codes;
  - against a stand-in that answers the token endpoint with production's 422 for an unknown app id, the request fails, naming 422 and 401;
  - named with `--site litres.pl`, it goes to litres.pl's API address, and a missing session file doesn't stop it.

## 4. The simulator check and the docs

- [ ] 4.1 Add the last step, "plugin identity", to both step lists in `dev/simulator/check.mjs`, with a helper that keeps the requests each `clearRequests()` would drop. Send the pair with the check's own two list requests (design §5). Verify:
  - `npm run simulator:check` passes;
  - `--reader-only` passes with `$CHROME` pointing at nothing;
  - with a plugin copy (`--plugin`) whose `device.json` leaves the pair out of its download request, every earlier step passes and "plugin identity" fails, naming the file-link path.
- [ ] 4.2 Update `docs/development.md`:
  - next to "API address", say which two headers the plugin sends, with which requests, that they aren't settings, and that a header's value in `device.json` must be a string;
  - in "Contract check", say that every API request carries the pair and how to tell the check's requests from real use. Add `oauth.token.unknown-client` to the table, and say what its failing means: Litres doesn't know the plugin's app id on that site, so nobody can sign in there;
  - in "Running in the simulator", add "plugin identity" to the step table and to what `--reader-only` runs.

  Verify that the test comparing the documented requests with the registry passes, and run the documented commands against the fake as written.

## 5. Integration

- [ ] 5.1 Run `npm test` offline, with `NODE_USE_ENV_PROXY=1`, every proxy set to `127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only. Record the outcome here.
- [ ] 5.2 Run `npm run simulator:check` three times. Record how many runs pass here, and the step for any that fails.
- [ ] 5.3 Run `NODE_USE_ENV_PROXY=1 npm run contract-check -- --site <host> oauth.token.unknown-client` against production for each of the six sites, one right after another. Every one must match, with 401 from production. Record each site's verdict here. If a site answers 422, the change waits.

## 6. For the developer

- [ ] 6.1 Run `NODE_USE_ENV_PROXY=1 npm run contract-check` against production with your session, for the default site and with `--site litres.com`. Every request must match. Record the verdicts here, without values.
- [ ] 6.2 Run `NODE_USE_ENV_PROXY=1 npm run contract-check -- arts.files.link` once. It costs one download of the first suitable book in your Recent list. It must match, with an EPUB from production: this is the request whose rules depend on `App-Id`. Record the verdict here.

## Workflow follow-up

- Open one PR with the plan, the implementation and the recorded checks. It lands after #35 and before `prepare-release`.
- After a rebase, check that `main` hasn't already taken this change's version in `litres/manifest.json`.
- `prepare-release` waited for this work with its README sentence about the account's list of devices (its task 5.5). That list only shows clients that have refresh tokens, and the plugin's client has none, so these headers don't put the reader on it.
- `add-reader-search` and `sync-reading-position` add requests to `device.json`. The test in 1.1 fails until theirs carry the pair.
