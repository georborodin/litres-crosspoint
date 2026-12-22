# Tasks

No task here talks to production. The requests the reader sends Litres are the same as before on the wire, and the checks run against the fake. Every simulator command runs in its own cache and on its own port, `LITRES_SIM_DIR=$HOME/.cache/litres-crosspoint/simulator-2.1.0 CROSSPOINT_SIM_HTTP_PORT=18082`, since another worktree runs the simulator at the same time.

## 1. The firmware pin and the harness

- [x] 1.1 Move `FIRMWARE_COMMIT` in `test/harness/firmware.mjs` to `67cd59b8ee37008f0d766fd36ee4be4cebf0fb50`, the commit the `2.1.0` tag points at, and add `FIRMWARE_RELEASE` (design §1). Re-check it as "Re-checking against newer firmware" in `docs/development.md` describes, from `83f9cc0`, and record the outcome here. Verify:
  - both release tags are lightweight and point at the commits pinned and named;
  - `npm test` passes, including the tests that the docs name the pinned commit.
  - Outcome on 2026-12-22, from `83f9cc0` to 2.1.0, 301 commits, none behind; 2.0.0 is 124 of them. Both tags are lightweight: `refs/tags/2.0.0` points at commit `42d58da` and `refs/tags/2.1.0` at commit `67cd59b`, with no tag object. `freeink-sdk` moves from `55032b4` to `5e94fe7` (2.0.0) and `f588436` (2.1.0).
    - `PluginCatalogActivity.cpp` and the new `PluginCatalogPaging.h`: the four paging modes (2.0.0, #4195, #4221), so the reader's `{limit}` became 16; the identity, `{offset}`, list id and `_enc` variables (2.0.0); one list opens without the picker, and lists from `lists_url`, notices and `requires` (2.0.0), notices remembered (2.1.0); a `url_path` server path joined to the origin with the headers (2.0.0, #4273); the failed download's HTTP status and reason (2.1.0, #4199). Sign-in unchanged. Limits unchanged: 8 KB manifest, 48 KB API answers, 1 MB browse, 16 rows.
    - `PluginHttp.cpp`: every URL escaped (2.0.0, #4196); handshake before headers; the token file refused over 2 KB on save (2.1.0, #3956). `StringUtils.cpp`: a NUL ends a sanitized name. `UrlUtils.cpp`: `resolveServerPath()`. `ProtectedPaths.h` unchanged.
    - `CrossPointWebServer.cpp`: the relay streamed and capped at 64 KB (2.1.0, #4289); `/api/fetch` takes a method and body (2.0.0, #4202), rewrites `.part` when `Range` is ignored (2.1.0, #4576), and keeps marking Library's index after a complete transfer; `/api/plugin-fs` unchanged and still marks; `/delete` deletes hidden names (2.0.0, #4031); `/api/files` hides dot-names only while **Show Hidden Files** is off; `/plugin` adds an ETag; the plugin endpoints refuse while plugins are off; `/plugins` serves the new Plugins page (2.0.0, #4272).
    - `js/plugin-host.js`, which replaces `PluginHost.js.inc`: `registerPlugin` only while the script runs, a 30-second script timeout, a 502 for a relay body cut short, and `fetchToSd` throwing on a result's `error` with `err.result` (2.1.0, #4285 and #4289); `fetchToSd` options (2.0.0).
    - `HttpDownloader.cpp`: unchanged for a catalog download, still five redirects with headers kept to the starting origin. `LibraryBuilder.cpp`: same marker path, deleted after a build, and `markLibraryIndexDirty()` as before; the book-file rule also refuses `System Volume Information` and `XTCache` (2.0.0, #4184), the root folders `fonts`, `dictionaries`, `plugins`, `sleep` and `sleep-overlay`, and `My Clippings.txt` and `crash_report.txt` (2.1.0, #4373). `.xtch` counted already at `83f9cc0`, which the harness had missed. `LibraryListActivity.cpp`: still rebuilds on entry while the marker exists.
    - `freeink-sdk`: `JsonListParser.cpp` fails a key over 128 bytes, over 64 KB of captured fields or a body cut short; `ResumableFetch.h` keeps a full TLS record; `SecureHttpClient.h` hardens header and redirect parsing and still writes `User-Agent` first. Nothing Litres sends comes near those limits.
    - Plugin docs: `docs/sd-plugins.md`, `docs/webserver-endpoints.md` and `docs/webserver.md` say the same, plus **Settings → Connectivity → Plugins** off on a new install (2.0.0, #3877) and the cards' move to the Plugins page. `docs/plugin-events.md` changes events, which the plugin doesn't use. `docs/file-formats.md` adds formats the plugin doesn't write.
    - TLS: plugin requests, downloads and `/api/fetch` all still call `setInsecure()`.
    - Changed in the plugin: the list URLs (task 2.1), and comments. Everything else it relies on, the `device.json` schema and rendering it uses, sign-in, the web endpoints the card calls, the install path and file paths, works as before.
- [x] 1.2 Carry 2.1.0's behaviour over to `test/harness/` (design §3). Verify with tests in `test/harness.test.mjs` and `test/device-json.test.mjs`:
  - `{limit}` is `page_size` + 1 with `{offset}` or with `{page}` alone, and `page_size` with `{page}` and `{limit}`; `{offset}` is the rows before the page;
  - a server page counts untitled rows toward the page, a static list is paged locally by its titled rows, and sized pages offer a next page when full;
  - the identity variables, `{list_id}`, `{list_id_enc}` and the four `_enc` item fields are substituted, and none is reported as left over;
  - a URL with a space or non-ASCII text goes out percent-encoded;
  - a `url_path` answer that is a server path is fetched from the request's origin with the download headers, and a full URL without them;
  - a failed download returns the detail the reader shows: `HTTP 404`, with a JSON answer's `error` or `message` string;
  - a token file over 2 KB isn't saved, and sign-in fails;
  - a manifest with one list opens it without the picker;
  - a relay answer over 64 KB throws with status 502, and one of 40 KB doesn't;
  - `/api/fetch` against a server that ignores `Range` finishes the whole file from that answer;
  - `fetchToSd` of a 404 throws with the status in its message and `err.result`;
  - `/delete` removes a hidden file, and refuses a credential store and `XTCache` as a protected file;
  - `isLibraryBookFile` refuses books under `/fonts`, `/Plugins` and the other three root folders, under `XTCache` and `System Volume Information`, and `My Clippings.txt`, and accepts `.xtch` and `/Litres/*.epub`;
  - a `registerPlugin` call after the script has run doesn't count;
  - `npm test` passes.
  - Outcome on 2026-12-22: each item has a test, and `npm test` passed, all 460 tests. The fixture catalog now writes `limit=3` with `{page}`, as the plugin does, since `{limit}` with `{page}` makes sized pages; tests of the other modes use variants of it. Updated, as the firmware changed: `{limit}` per mode, untitled rows on a server page, the relay's cap, a 302 loop's and a 404's `fetchToSd` error, `/delete` of a hidden file, and the book-file rule.

## 2. The plugin

- [x] 2.1 In `litres/device.json`, ask for each of the four lists with `limit=17` instead of `limit={limit}` (design §2). Verify with tests in `test/litres-device-json.test.mjs`:
  - every list URL holds `page_size=16&limit=17` with `browse.page_size` 16, and no `{limit}`;
  - the checker sends each list's page 1 and Recent's page 2 with `limit=17`, as before;
  - a list of exactly 16 books shows no next page, and one of 17 shows one;
  - `reader.issues` stays empty.
- [x] 2.2 In `litres/plugin.js`, say in the comments that the developer switch is on the Plugins page, `/plugins#litres-dev`, and that the relay takes 64 KB. Bump `litres/manifest.json` to 0.11.0 (design §10). Verify that `npm test` passes, the manifest contract test included.
- [x] 2.3 In `litres/README.md`, add "What you need", send the user to the **Plugins** page for the card, and say what a failed download shows from 2.1.0 on (design §4). Verify the wording against the firmware: the menu paths and labels in 2.0.0's and 2.1.0's English strings, and the web UI's home page.
  - Outcome on 2026-12-22: both releases' `english.yaml` name the sections **System** (`STR_SETTINGS_GENERAL`) and **Connectivity** (`STR_SETTINGS_NETWORK`), with **About** and **Plugins** in them, and the Plugins setting's values **Enabled** and **Disabled**. `AboutActivity` shows `CROSSPOINT_VERSION` as the firmware, and the web UI's home page shows **Version** from `/api/status`. A reader without a settings file starts with plugins off (`CrossPointSettings.h`, and `fromJson()` turns them on only for a settings file without the key and with a plugin installed). 1.6.5 has no `src/activities/plugins/` and no plugin endpoints.

## 3. The simulator

- [x] 3.1 Move `SIMULATOR_COMMIT` in `dev/simulator/lib.mjs` to `841f1db957b4210a9807fb6f4d8fdaef4fd499e5`, and export `dev/simulator/software-renderer.patch` again from a clone at that commit (design §5). Verify:
  - the old patch doesn't apply at `841f1db`, and the new one does;
  - `npm run simulator:setup` builds firmware 2.1.0, and a second run finds both checkouts at their pins and the patch applied, and compiles nothing;
  - `npm test` passes, including the tests that the docs name the pinned simulator commit.
  - Outcome on 2026-12-22: the old patch fails `git apply --check` at `841f1db` ("patch failed: src/HalDisplay.cpp:342"), since `SDL_CreateWindow()` takes other arguments there, and the new one applies. `npm run simulator:setup`, in its own cache, fetched firmware `67cd59b` and simulator `841f1db`, applied the patch, and built in 40 minutes, on a machine with a load average near 100 from other worktrees' builds and checks. A second run found both checkouts at their pins and the patch applied, compiled nothing, and took 23 seconds. `npm test` passed.
- [x] 3.2 Add `enablePlugins(sdRoot)` to `dev/simulator/lib.mjs`, and call it from `run.mjs` and `check.mjs` before the simulator starts (design §6). Verify with tests in `test/simulator.test.mjs` that it creates the settings file with plugins on and Plugin Hub's entry hidden, sets both in a file that has them off and keeps its other keys, and replaces a file that isn't JSON.
  - Outcome on 2026-12-22: the test passes. The first trial run of the check, with plugins on but Plugin Hub's entry showing, failed "reader sign-in": the Return meant for Litres opened Plugin Hub's installer, which asked for Wi-Fi. Hiding the entry fixed it (design §6).
- [x] 3.3 In `dev/simulator/check.mjs`, have `openCard()` load `/plugins#litres-dev` once and wait up to 20 seconds, then fail naming what the card shows (design §7). Verify that `npm run simulator:check` passes.
  - Outcome on 2026-12-22: it passed, all thirteen steps, in the runs of 6.3.

## 4. The docs

- [x] 4.1 In `docs/development.md`, name 2.1.0 and the new pins, compare releases in "Re-checking against newer firmware", describe the harness's new behaviour, plugins turned on in the simulator, and the card at `/plugins`, and drop the paragraphs on mishandled and lost requests and every mention of pre-release firmware (design §9). Verify the documented commands as written, and that `npm test` passes.
  - Outcome on 2026-12-22: `gh release list` names 2.1.0 as the latest release, `git rev-parse '2.1.0^{commit}'` gives the pinned commit, and the re-check's `git diff`, from 2.0.0 to 2.1.0 for a try, reads every file it names. `npm test` passed. Nothing in `docs/`, `litres/`, `dev/` or `test/` names `83f9cc0`, `a4397d2` or `/settings` any more.
- [x] 4.2 In `docs/updating-dev-dependencies.md`, list the firmware and the simulator pins, and add a test in `test/simulator.test.mjs` that it names both. Verify that the test fails with either commit taken out.
  - Outcome on 2026-12-22: the test passes, and fails naming the missing commit with either one cut to its short form.

## 5. Superseding `fix-simulator-request-race`

- [x] 5.1 Remove `openspec/changes/fix-simulator-request-race/`, in a commit that says why (design §8). Verify that `openspec list` no longer shows it, and that its branches are untouched.

## 6. Checks

- [x] 6.1 On the branch rebased onto `main`, run `npm test` and confirm it passes offline, with `NODE_USE_ENV_PROXY=1`, every proxy set to `127.0.0.1:9` and `NO_PROXY` covering `127.0.0.1` and `localhost` only. Record the outcome here.
  - Outcome on 2026-12-22, on `main` at `bc086df`, which has `exclude-pdf-books`: all 460 tests passed in about 9 seconds. Earlier full runs, while other worktrees built firmware and the load average stood near 100, took up to 92 seconds, and one failed "polls are let through again once the interval has passed" in `test/fake-litres-sign-in.test.mjs` (403 where 429 was due): a test of the fake's timing, which nothing here touches. It passed in every run since.
- [x] 6.2 Build the simulator at firmware 2.0.0 in a separate cache, with a simulator commit that builds it, and run `npm run simulator:check` there once with the plugin as this change leaves it. Record the simulator commit and the outcome here, as evidence for the README's 2.0.0.
  - Outcome on 2026-12-22: in a copy of this branch with only the pins changed, firmware `42d58da` (2.0.0) and simulator `4c78f3f` (`main` on 2026-11-02, the first commit after 2.0.0, with #48), with the renderer patch as it was for `a4397d2`, which applies there, the setup built in its own cache in 249 seconds. `841f1db` doesn't fit 2.0.0: it expects 2.1.0's `HalDisplay`. The check passed all thirteen steps in 140 seconds, with the plugin as this change leaves it: the lists paged with `limit=17`, Library listed the downloaded and the sent book, and the card worked on the Plugins page.
  - So the README's 2.0.0 stands on three things: 2.0.0 is the first release with plugins (1.6.5 has none), the 2.0.0 to 2.1.0 diff adds nothing the plugin needs (design, Context), and the plugin passes the whole check at 2.0.0.
- [x] 6.3 Run `npm run simulator:check` ten times in a row at firmware 2.1.0 and simulator `841f1db`. All ten must pass, with no lost request. When a run fails, record its step and the cause its log shows, fix the cause, and start the count again. Record the runs, their durations and any failure here.
  - Outcome on 2026-12-22: ten runs in a row passed all thirteen steps, the first time through, in 177, 146, 142, 159, 151, 144, 141, 138, 178 and 138 seconds. No simulator from another cache ran during any of them, though the machine's load average went from 78 down to 13 and back to 68. None needed a second page load, since the check no longer has one, and the device logged no refused or malformed plugin request.
  - Before them, two trial runs failed for causes now fixed or outside the plugin. The first failed "reader sign-in": Plugin Hub's install entry was the picker's first row, so the Return meant for Litres opened its installer (task 3.2). The second passed the five reader steps and failed "web UI sign-out" with "Chrome did not start within 15 seconds", at a load average of 106. The third trial passed all thirteen steps in 272 seconds at a load of 90, and the series followed without a change to the check.
  - For comparison, at the old pins without a fix, 4 of 9 runs passed (`move-library-refresh-upstream`), each failure a request the simulator lost.
- [x] 6.4 After the main specs are synced, run `openspec validate --specs --strict` and record the outcome here.
  - Outcome on 2026-12-22: all nine specs passed, `supported-firmware` among them.
- Rebased on 2026-12-22 onto `main` at `4f4e0fc`, which has `rename-to-litres-crosspoint`, with no conflict; its new cache and session paths stay, and the note on the old cache no longer promises a setup without a build. After it: `npm test` passed offline, all 460 tests; `openspec validate --specs --strict` passed all nine specs; and `npm run simulator:check` at firmware 2.1.0 and simulator `841f1db` passed all thirteen steps in 146 seconds, with no other simulator running. The rebase didn't touch the check's logic, so the ten-run series stands.

## 7. For the developer

- [ ] 7.1 On a reader running CrossPoint 2.1.0, or 2.0.0, install the plugin from this branch, pointed at the fake in LAN mode ("On a real reader (LAN mode)" in `docs/development.md`) or at production with a test client id. Check that **Plugins** shows on the home screen once **Settings → Connectivity → Plugins** is on, that Recent pages to its second page and back with **Next Page** only while more books follow, and that the card is on the web UI's **Plugins** page. None of this selects a book, so it uses no downloads. It needs a real reader, so it is left for the developer.

## Workflow follow-up

- Open the PR for this change with `Closes #16`. Say that it takes 0.11.0 after `exclude-pdf-books` (#32, 0.10.0), and that `drop-archive` takes 0.11.0 too, so whichever lands second takes 0.12.0.
- Sync the main specs and archive `move-to-crosspoint-2-1` in that PR.
