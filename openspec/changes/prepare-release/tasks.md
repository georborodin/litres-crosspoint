# Tasks

Group 1 swaps in the registered client and can ship on its own. Groups 1 to 5 were done in October 2026 on 0.7.0, group 6 brought them onto 0.13.0, and group 7 replaced the Plugin Store's catalog of 4.1 to 4.3 with a package for Plugin Hub. Until 7.1, the plugin's folder was `litres/`, and groups 1 to 6 call it that. Group 8 is the developer's: 8.1 and 8.2 talk to production with the developer's account, 8.2 on a real reader, and 8.4 needs the repository public and the release published. Only 8.2's download uses one of a book's downloads.

## 1. The registered client

- [x] 1.1 Set `"client_id": "1334724024"` in `litres/config.json` and `DEFAULTS` in `litres/plugin.js`. In `dev/fake-litres/routes/oauth.mjs`, replace `PLACEHOLDER_CLIENT_ID` with `PLUGIN_CLIENT_ID`, read from `litres/config.json`, and register it in `DEFAULT_CLIENTS`. Update the comment in `dev/fake-litres/server.mjs`. In `test/litres-device-json.test.mjs`, `test/litres-plugin.test.mjs`, `test/litres-library.test.mjs`, `test/fake-litres-sign-in.test.mjs` and `test/simulator.test.mjs`, use `PLUGIN_CLIENT_ID` wherever `'0'` meant the plugin's client, and keep `clients: {}` for a refused client (design §1). Verify with tests:
  - `config.json` holds exactly `api`, `client_id` and `site`, with `client_id` `"1334724024"`, and the fake's `PLUGIN_CLIENT_ID` equals it;
  - the reader's authorize body is exactly `client_id=1334724024`, and its poll body is exactly the device-code grant's three fields with that id, with no `client_secret`;
  - the card's authorize and poll bodies are the same;
  - with default settings pointed at the fake, sign-in succeeds on both sides;
  - with `clients: {}`, both sides report that sign-in failed, as before;
  - `rg "PLACEHOLDER_CLIENT_ID|client_id=0|client_id: '0'" dev test litres` finds nothing;
  - `npm test` passes.
- [x] 1.2 In `dev/simulator/run.mjs`, have `--production` use the id in the repository's `litres/config.json` when neither `--client-id` nor `LITRES_CLIENT_ID` is given, and fake runs use `PLUGIN_CLIENT_ID`. Do the same in `dev/simulator/check.mjs` (design §2). Update "Against production" in `docs/development.md`: the shipped client by default, `--client-id` for a test client, and no word of the placeholder. Verify with tests in `test/simulator.test.mjs`:
  - installing for production with the shipped id gives a `config.json` equal to the shipped one with production's `api`;
  - a supplied id goes only to the simulated card, and the repository's `config.json` is unchanged;
  - `npm run simulator -- --production` with neither option no longer refuses. Check this by hand as far as the window opening, then quit.
- [x] 1.3 Remove the "Sign-in doesn't work with Litres yet" notice from `litres/README.md`. In `docs/development.md`, replace every mention of the placeholder client: "In tests" (`clients`), the device-code example with `client_id: '0'`, and "Against production". Bump `litres/manifest.json` to the next minor version. Verify:
  - a test in `test/manifest.test.mjs` fails if the README says "Sign-in doesn't work with Litres" or "placeholder";
  - the device-code example in "In tests", which `test/fake-litres-sign-in.test.mjs` runs, passes;
  - `npm test` passes.

## 2. The contract check

- [x] 2.1 Register `oauth.authorize-device` in `dev/contract-check/registry.mjs`: `POST /oauth/authorize-device`, form body `client_id=` plus `PLUGIN_CLIENT_ID`, no session, side-effect-free. Reword the comment on `oauth.authorize-device.unknown-client` (design §3). Add both to the table in "Running it" in `docs/development.md`. Verify with tests in `test/contract-check.test.mjs`:
  - against the fake as target, `oauth.authorize-device` matches, and the output holds no device code, user code or link;
  - the request's body is `client_id=` plus the `client_id` in `litres/config.json`;
  - a default run selects it, and it isn't marked as having side effects.
- [x] 2.2 Add `--sign-in` to `dev/contract-check/cli.mjs` and `run.mjs`, following design §3:
  - print the approval line;
  - poll production at its interval, honouring `Retry-After`;
  - compare `oauth.token.pending` and `oauth.token` with the fake's, approving the fake's code after production's;
  - send the run's requests that need a session with each server's new session, without reading the session file;
  - in a `finally`, send `auth.logout` and `users.me.ended-session` to both servers.

  Verify with tests in `test/contract-check.test.mjs`, using a fake as target whose code the test approves or denies through its controls:
  - approved: `oauth.token.pending`, `oauth.token`, every default request, `auth.logout` and `users.me.ended-session` match, and the exit status is 0;
  - approved before the first poll: `oauth.token.pending` is reported as not compared, and the run passes;
  - a 429 from the target makes the check wait at least `Retry-After` before its next poll;
  - denied, and expired with a short lifetime: `oauth.token` fails with the reason, no request with a session is sent, and the exit status is 1;
  - with a session file that would be refused, such as one inside the repository, the run still signs in and passes, so the file isn't read;
  - a request that fails mid-run still leads to `auth.logout` with the new session;
  - the output holds the user code and the link, and none of the device code, access token, refresh token or either session id;
  - `CI` set still refuses before any request.
- [x] 2.3 Write "Signing in with the plugin's client" under "Contract check" in `docs/development.md`, covering:
  - what `--sign-in` sends;
  - the approval line;
  - that it reads no session file and signs out at the end;
  - that `refresh_token`'s type shows whether the client has refresh on;
  - that it costs no download.

  Amend the output paragraph for the approval line. Verify by running the documented command against `npm run fake` in LAN mode with `--target`, approving on the fake's `/connect` page.

## 3. What the plugin says about ending the session

- [x] 3.1 Set `MAY_STAY_ACTIVE` in `litres/plugin.js` to "The session may stay active on Litres for up to a year. Litres support can end it sooner." (design §4). Verify with tests in `test/litres-plugin.test.mjs`:
  - when the fake refuses sign-out, the card shows "Signed out on this reader. The session may stay active on Litres for up to a year. Litres support can end it sooner." and the session file is cleared;
  - `plugin.js` no longer holds "revoke".
- [x] 3.2 Rewrite the second paragraph of "Signing out" in `litres/README.md`, and add "How long you stay signed in" after it, both as design §4 gives them. Replace "or revoke the device in your Litres account" under "Against production" in `docs/development.md` and in the exit message of `dev/simulator/run.mjs`. Verify with tests in `test/manifest.test.mjs` that the README:
  - says to sign out on the card, and that removing the reader in the Litres account doesn't sign it out;
  - says Litres support can end all of the account's sessions;
  - names the 20 sessions, the year, and that opening the card renews the session and the reader's requests don't;
  - no longer says to revoke the device in the account.

## 4. Version, catalog and README

- [x] 4.1 Set `litres/manifest.json` to version `1.0.0`, with the description "Unofficial: download your Litres books to the reader.". Add `catalog.json` at the repository root as design §5 gives it. Add `test/catalog.test.mjs`. Verify with tests:
  - the entry's title, description, author and version equal the manifest's;
  - `files` lists exactly the files in `litres/`;
  - `base` is `https://raw.githubusercontent.com/georborodin/litres-crosspoint/refs/tags/v<version>/litres/` for the manifest's version;
  - `name` is `litres`, and the catalog has a `name` and a `plugins` array of one entry;
  - the manifest's and the entry's descriptions and the README's opening paragraph say "unofficial";
  - adding a scratch file to a copy of `litres/` makes the files test fail.
- [x] 4.2 Add "Installing" to `litres/README.md`, after the opening and before "What it does". It covers:
  - getting the Plugin Store, per sd-plugins' install section;
  - installing Litres from it;
  - adding `https://raw.githubusercontent.com/georborodin/litres-crosspoint/main/catalog.json` as a store until the store's own catalog lists Litres;
  - where the plugin then shows on the reader and in the web UI;
  - what an update does: it keeps the sign-in, and resets the site until the card is opened.

  Verify with tests in `test/manifest.test.mjs` that the section names the Plugin Store, **Install**, the catalog URL, which equals `raw.githubusercontent.com/georborodin/litres-crosspoint/main/catalog.json`, and that an update keeps the sign-in.
- [x] 4.3 Add "Releasing" to `docs/development.md`, covering:
  - the release gate, with who runs each check and what it costs (design §7);
  - the publishing steps, with step 5 held for 1.0.0 (design §6);
  - what to bump for a later release.

  Verify by reading it against design §6 and §7, and that every command in it runs as written, short of contacting production.

## 5. Release gate

- [x] 5.1 Run `npm test` offline, with `NODE_USE_ENV_PROXY=1` and every proxy at `127.0.0.1:9`. Record the outcome here.
  - Outcome on 2026-10-22: all 421 tests passed in about 3.6 s, with the command in "Releasing": `NODE_USE_ENV_PROXY=1`, `HTTP_PROXY` and `HTTPS_PROXY` at `http://127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only.
- [x] 5.2 Run `npm run simulator:check` until it passes, and record each run's outcome here.
  - Outcome on 2026-10-22, with the cached simulator built on 2026-10-16 from firmware `83f9cc0`, `move-library-refresh-upstream`'s pin, not `main`'s `26ccbe2`: the fourth run passed all 13 steps.
  - The first three runs each failed one step, and every failure was a request the simulator's web server mishandled:
    - Run 1 failed "web UI library" ("not marked as on the reader"). The card's `GET /api/files?path=%2FLitres` was answered with a listing of `/`.
    - Run 2 failed "web UI sign-out". The card's session write reached the firmware as `Rejected plugin file write: plugin='' path=''`.
    - Run 3 failed "web UI library" again, the same way as run 1.
  - For comparison, a clean `main` worktree (`6817574`) on the same build passed two of three runs. Its failure, in "web UI send", was the same lost query: `/api/files?path=%2FLitres` listed `/`. No failure involved the client id or anything else this change touches.
- [x] 5.3 The developer runs `NODE_USE_ENV_PROXY=1 npm run contract-check -- --sign-in` against production and approves on their phone. Then they run it once with `--site` for each of the six sites, with the session file. Every request must match each time. Record the verdicts here without values, including `refresh_token`'s type in `oauth.token`. If it is `string`, ask Litres to turn refresh off for `1334724024` (design, Risks).
  - First `--sign-in` run, 2026-10-22: the sign-in worked on production with `1334724024`. `oauth.token.pending`, `oauth.token`, `auth.logout` and `users.me.ended-session` matched, and production's ended session carried `error.code`, for information. 22 requests matched, 5 weren't compared, and 1 failed.
    - Not compared: production's lists were all empty for the approving account, so nothing was compared below them, and there was no book to resolve.
    - Failed: `users.me`, on `payload.data.following_content`, which only the fake had. Production dropped it from `GET /users/me` on 2026-10-16, and task 5.7 drops it from the fake.
    - The run couldn't show `refresh_token`'s type: a `null` on one side matches without a line. The check now prints the type under `oauth.token`.
  - Second `--sign-in` run, 2026-10-22, after 5.7: 23 requests matched, none failed, and 5 weren't compared, again because production's lists were empty for the approving account. `oauth.token` showed `refresh_token: production null, fake string`, so the client has refresh tokens off and no message to Litres is needed. The fake now sends `null` too (5.7).
  - Third `--sign-in` run, 2026-10-22, after the fake sent `refresh_token: null`: 23 requests matched, none failed, and 5 weren't compared. `oauth.token` showed `refresh_token: production null, fake null`. The approving account has no books, which the developer confirmed, so the empty lists and the skipped book requests are expected, not a fault of the client.
    - A device-code session is an ordinary Litres session, so a list's shape doesn't depend on how the session was made. The lists and the book requests get compared, with books, in the six `--site` runs with the session file. A device-code session's lists with books are seen in 5.4, on the reader.
  - The six `--site` runs, 2026-10-22, with the session file: each site matched 19 requests, with none failing and 5 not compared, and `domains` listed 6 of 6 sites. So every site's API address answers, and the session works on each. The session file's account has no books either, so its lists were empty too.
  - The six `--site` runs again, 2026-10-22, with a session file for an account with books: each site matched 24 of 24 requests, with none failing.
    - Compared with books: Recent, Reading now, the card's library and its next page, a book's details, its files and its cover, and the file link without a session.
    - Finished and the archive were empty in that account, so nothing below them was compared.
    - Production's details carry `series[]` and `alternative_versions[]`, which the fake lacks, listed for information.
    - This closes the gap the earlier runs left.
- [x] 5.4 The developer copies the plugin's files to a real reader through the web UI's Files page. They then run the real-reader check of design §7:
  - scan the QR code and note where `lit.to/connect` leads;
  - approve;
  - see the four lists;
  - download one book;
  - open the card;
  - look at the Litres account's devices;
  - sign out on the card;
  - look at the devices again;
  - reopen Litres on the reader.

  Record what was seen here, without titles or ids: whether and how the reader showed in the devices, and whether the reader asked to sign in again.
  - Outcome on 2026-10-22: the developer ran the check on a real reader and reported all good. What the account's devices showed wasn't recorded here, so 8.2 looks again.
- [x] 5.7 Drop `following_content` from the fake's `GET /users/me`, as production did on 2026-10-16. Have `--sign-in` print `refresh_token`'s type on each server under `oauth.token`, since a `null` on one side matches silently (design §3). Then, once production showed `null`, have the fake's token answer send `refresh_token: null` as well. Verify with `npm test`, where the sign-in test asserts the line.
  - Done 2026-10-22: 421 tests pass.

## 6. Rebase onto 0.13.0

- [x] 6.1 Rebase `feat/prepare-release` onto `main` at `8111674`, keeping both sides of each conflict. `--sign-in` goes through the contract check's `call()`, so its requests carry `App-Id` and `Device-Type`, and `plugin-identity`'s tests use the plugin's client. Verify with `npm test`.
  - Outcome on 2026-12-22: 553 tests passed.
- [x] 6.2 Correct what `main` made untrue since October (design, "Since October"):
  - the repository's name in `catalog.json`, `litres/README.md`, `docs/development.md`, their tests and this change;
  - "Installing" in `litres/README.md`: the web UI's **Plugins** page instead of Settings, and a link to "What you need";
  - `docs/development.md`: three lists, `--sign-in` as what checks a whole sign-in, the sample output's `oauth.authorize-device` row, and CI in the release gate;
  - `catalog.json` in `TOP_LEVEL` in `dev/ci/tracked-paths.mjs`;
  - the delta specs, so that OpenSpec 1.14.1 accepts them.

  Verify that `npm test` passes, with a test in `test/manifest.test.mjs` that "Installing" names the Plugins page and not Settings, and that `npm run ci` passes.
  - Outcome on 2026-12-22: 553 tests passed. `npm run ci` passed its three checks with OpenSpec 1.14.1, with 0.13.0 to 1.0.0 as the next MAJOR.
- [x] 6.3 Run the parts of the release gate that need neither production nor a real reader: `npm test` offline, and `npm run simulator:check` three times. Record the outcomes here.
  - Outcome on 2026-12-22, offline with the command in "Releasing": all 553 tests passed.
  - Outcome on 2026-12-22 for the simulator check, at firmware `67cd59b` and simulator `841f1db`, with `LITRES_SIM_DIR=$HOME/.cache/litres-crosspoint/simulator-2.1.0`: 3 of 3 runs passed all fourteen steps. They ran at the same time, a few seconds apart, with `CROSSPOINT_SIM_HTTP_PORT` at 18180, 18190 and 18200. An earlier start of the three in the same millisecond failed in "reader sign-in" and doesn't count: a run's folder is named by its start time, so all three wrote to one SD card.

## 7. Publish through Plugin Hub

- [x] 7.1 Move `litres/` to `litres.crosspoint-plugin/` (design §5), and use the new path in `dev/`, `test/`, `docs/development.md` and the backlog's proposals. In CI's version check, let a base branch without the plugin's manifest accept any version, and say so. Leave archived changes as they are. Verify:
  - `git log --follow` on each of the five files reaches its history under `litres/`;
  - `git grep` finds the old path only in archived changes, this change, and the simulated SD card's `plugins/litres`;
  - tests in `test/ci.test.mjs`: a base without the manifest passes and says why, an unreadable or missing manifest at `HEAD` still fails, and `litres` is no longer a top-level path;
  - `npm test` passes, and `npm run ci` against `origin/main` passes with 1.0.0.
  - Outcome on 2026-12-22: `git log --follow` reaches the history of all five files, and 549 tests passed at that commit. `npm run ci` passed, saying that `origin/main` has no manifest to come after.
- [x] 7.2 Add `name`, `compatibility` and `files` to the plugin's `manifest.json` as design §5 gives them. Delete `catalog.json` and `test/catalog.test.mjs`, and drop `catalog.json` from `TOP_LEVEL`. Add `test/package.test.mjs`. Verify with tests:
  - exactly one top-level folder ends in `.crosspoint-plugin`, and the part before that is the manifest's `name`, `litres`;
  - `files` lists exactly the folder's files, and adding a scratch file to a copy fails that test;
  - `files` holds `config.json`;
  - the manifest has a title, a description and an author.
  - Outcome on 2026-12-22: 553 tests passed. 7.9 then changed `compatibility` and `files`.
- [x] 7.3 Rewrite "Installing" in the plugin's README for Plugin Hub (design, "Plugin Hub"): getting the Hub, installing on the reader and in the web UI, what an update keeps and resets each way, and removing the plugin, with sign-out first. Correct "Your Litres site" where it says every update resets the site. Verify with tests in `test/manifest.test.mjs` that the section names **Plugin Hub**, both ways to install, both kinds of update and signing out before removing, and that the README names neither the Plugin Store nor `catalog.json`.
  - Outcome on 2026-12-22: done, and 7.7 corrected its **Community Plugins** step after 7.5 showed the Hub's screens.
- [x] 7.4 Rewrite "Releasing" in `docs/development.md` as design §6 and §7 give it, and "Plugin versions" where it names the Plugin Store and says what an update resets. Verify that `git grep` finds the Plugin Store only in archived changes, this change and the vendored `create-plugin` skill, and that the documented commands run as written, short of publishing.
  - Outcome on 2026-12-22: done. 7.9 added the ZIP.
- [x] 7.5 Check the package against the Hub itself. Record the outcomes here:
  - run `build_entry` from the Hub's `tools/build_catalog.py` over this branch's commit, tagged `v1.0.0` in a scratch clone, and compare the entry with the folder;
  - in the simulator, install Litres on the reader from Plugin Hub, pointed at a local copy of that entry, and compare the installed files with the folder.
  - Outcome on 2026-12-22, with the Hub's tools at `d550060`:
    - `build_entry` accepted the branch tagged `v1.0.0`, with exactly the folder's files. It skipped a tag that differs from the manifest's version, and `main` as it was, without the folder.
    - The simulated reader installed Litres from the Hub on CrossPoint 2.0.0 and 2.1.0. The installed files equalled the folder's both times. Opening the Hub led straight to its notice, not to a list named Community Plugins.
- [x] 7.6 Take the wording that the plugin is unofficial, which 4.1 added, out of the manifest, the READMEs, `package.json` and this change (design §5). Verify that `git grep -i unofficial` finds it only in archived changes and where this change records dropping it.
  - Outcome on 2026-12-22: 553 tests passed, and the word is left only where the task allows it.
- [x] 7.7 Correct the plugin's `README.md` (design §7): drop "Russian titles", say in "Signing out" who can read the session's file, and take the **Community Plugins** step out of "Installing". Before dropping the font section, see Russian titles in the simulator without an SD-card font. Before the warning, fetch the session's file from the simulated reader's web server without credentials. Verify with tests in `test/manifest.test.mjs` that the README asks for no font, and gives the warning.
  - Outcome on 2026-12-22, on CrossPoint 2.1.0 in the simulator: a list showed Russian titles without an SD-card font, with the reader's language set to Russian. `GET /download?path=/.crosspoint/litres-session.json` without credentials answered 200 with the session while File Transfer was open.
- [x] 7.8 Write `README.ru.md`, the same guide in Russian, with menu names from the firmware's `russian.yaml` (design §7). Link the guides to each other, and to both from the repository's `README.md`. Exempt both from the version check, and say in `docs/development.md` that a change to one goes into the other. Verify with `test/readme.test.mjs`, which also fails on a copy with a section, a list item, a link or a card's name left out, and with `test/ci.test.mjs`.
  - Outcome on 2026-12-22: 560 tests passed. The menu names are the same in `russian.yaml` at 2.0.0 and 2.1.0.
- [x] 7.9 Follow the rest of the Hub's publishing guide (design §5): `DETAILS.md` in English and Russian, `compatibility` without a firmware, all seven files in `files`, and in "Releasing" the ZIP and a check by touch. Verify with tests in `test/package.test.mjs` that `DETAILS.md` keeps to the Hub's size and Markdown, and that `compatibility` is as design §5 gives it.
  - Outcome on 2026-12-22: 560 tests passed.
- [x] 7.10 Check the finished package as in 7.5 again, on CrossPoint 2.0.0 and 2.1.0. Check `DETAILS.md` with the Hub's `markdown_details_to_html`, and the ZIP, made by the documented command, with its `inspect_release_asset`. Record the outcomes here.
  - Outcome on 2026-12-22, at `76af442`:
    - `build_entry` accepted the package with all seven files, and the simulated reader installed it from the Hub on 2.0.0 and 2.1.0, equal to the folder both times.
    - `inspect_release_asset` accepted the ZIP, whose seven files equal the commit's.
    - `markdown_details_to_html` left no Markdown in `DETAILS.md`.
- [x] 7.11 Run the parts of the release gate that need neither production nor a real reader again: `npm test` offline, `npm run ci`, and `npm run simulator:check` three times. Record the outcomes here.
  - Outcome on 2026-12-22, at `76af442`; only this file changed after it:
    - `npm test` offline, with the command in "Releasing": all 560 tests passed.
    - `npm run ci` passed its three checks with OpenSpec 1.14.1, and so did the workflow on pull request #37.
    - `npm run simulator:check`, on CrossPoint 2.1.0: 3 of 3 runs passed all fourteen steps. They ran at the same time, five seconds apart, on ports 18180, 18190 and 18200.
- [x] 7.12 Shorten what the guides and `DETAILS.md` say about the stored session to when to sign out (design §7), after looking at what the Hub's other plugins do and say. This replaces the warning 7.7 added. Verify with `npm test`, and `DETAILS.md` with the Hub's `markdown_details_to_html`.
  - Outcome on 2026-12-22: 560 tests passed, and the Hub's converter left no Markdown in `DETAILS.md`. Only text changed, so the simulator check wasn't run again.
- [x] 7.13 Say in both guides, where they open the web UI, to use a Wi-Fi network the user trusts (design §7). Verify with a test in `test/manifest.test.mjs`.
  - Outcome on 2026-12-22: 560 tests passed. Only text changed, so the simulator check wasn't run again.
- [x] 7.14 Set `litres.crosspoint-plugin/manifest.json` to 0.14.0, so that `localize-web-card` can set 1.0.0 (design §5). Verify that `npm test` and `npm run ci` pass, and that the version check takes 1.0.0 after 0.14.0.
  - Outcome on 2026-12-22: 560 tests passed, `npm run ci` passed its three checks, and the version check takes 0.14.0 to 1.0.0 as the next MAJOR.

## 8. For the developer

5.3 and 5.4 passed on 0.7.0's code, with four lists and firmware `83f9cc0`. The gate asks for each check at the commit that sets the version, so they run again. That commit is `localize-web-card`'s, which sets 1.0.0 (7.14), so 8.1 to 8.3 wait until it has landed.

- [ ] 8.1 Run 5.3 again: the contract check against production with `--sign-in`, then once with `--site` for each of the six sites, with your session file. Every request must match. Record the verdicts here, without values.
- [ ] 8.2 Run 5.4 again on a real reader with CrossPoint 2.0.0 or later, following "Releasing". Record here what your account's list of devices showed before and after signing out.
- [ ] 8.3 Replace the draft device-list clause in both READMEs with what 8.2 saw (design §4), and adjust its test. Run `npm test`. Refresh tokens are off (5.3), so no line about refresh families is needed, and Litres' list most likely doesn't show the reader. This was 5.5.
- [ ] 8.4 Once the repository is public with its topic, the `v1.0.0` release is published and the Hub lists Litres, install it from Plugin Hub on a real reader. The installed files must equal the tag's, and one sign-in must succeed. Record the outcome here. This was 5.6.

## Workflow follow-up

- Open a PR for the implementation.
- Before the repository goes public: decide whether to rewrite the history's author addresses (design, Open Questions).
- Publishing, in "Releasing": make the repository public, give it the topic, require CI's `checks` before a merge, which needs a public repository, and publish the `v1.0.0` release, then 8.4.
- Archive `prepare-release` after 8.4.
- On archiving, add the new `plugin-distribution` spec's Purpose: deltas can't write one.
