# Tasks

No task here talks to production. The requests the reader sends Litres are the same as before on the wire, and the checks run against the fake. Every simulator command runs in its own cache and on its own port, `LITRES_SIM_DIR=$HOME/.cache/litres-crosspoint/simulator-2.1.0 CROSSPOINT_SIM_HTTP_PORT=18082`, since another worktree runs the simulator at the same time.

## 1. The firmware pin and the harness

- [ ] 1.1 Move `FIRMWARE_COMMIT` in `test/harness/firmware.mjs` to `67cd59b8ee37008f0d766fd36ee4be4cebf0fb50`, the commit the `2.1.0` tag points at, and add `FIRMWARE_RELEASE` (design §1). Re-check it as "Re-checking against newer firmware" in `docs/development.md` describes, from `83f9cc0`, and record the outcome here. Verify:
  - both release tags are lightweight and point at the commits pinned and named;
  - `npm test` passes, including the tests that the docs name the pinned commit.
- [ ] 1.2 Carry 2.1.0's behaviour over to `test/harness/` (design §3). Verify with tests in `test/harness.test.mjs` and `test/device-json.test.mjs`:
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
  - `isLibraryBookFile` refuses books under `/fonts`, `/Plugins` and the other four root folders, under `XTCache` and `System Volume Information`, and `My Clippings.txt`, and accepts `.xtch` and `/Litres/*.epub`;
  - a `registerPlugin` call after the script has run doesn't count;
  - `npm test` passes.

## 2. The plugin

- [ ] 2.1 In `litres/device.json`, ask for each of the four lists with `limit=17` instead of `limit={limit}` (design §2). Verify with tests in `test/litres-device-json.test.mjs`:
  - every list URL holds `page_size=16&limit=17` with `browse.page_size` 16, and no `{limit}`;
  - the checker sends each list's page 1 and Recent's page 2 with `limit=17`, as before;
  - a list of exactly 16 books shows no next page, and one of 17 shows one;
  - `reader.issues` stays empty.
- [ ] 2.2 In `litres/plugin.js`, say in the comments that the developer switch is on the Plugins page, `/plugins#litres-dev`, and that the relay takes 64 KB. Bump `litres/manifest.json` to 0.11.0 (design §10). Verify that `npm test` passes, the manifest contract test included.
- [ ] 2.3 In `litres/README.md`, add "What you need", send the user to the **Plugins** page for the card, and say what a failed download shows from 2.1.0 on (design §4). Verify the wording against the firmware: the menu paths and labels in 2.0.0's and 2.1.0's English strings, and the web UI's home page.

## 3. The simulator

- [ ] 3.1 Move `SIMULATOR_COMMIT` in `dev/simulator/lib.mjs` to `841f1db957b4210a9807fb6f4d8fdaef4fd499e5`, and export `dev/simulator/software-renderer.patch` again from a clone at that commit (design §5). Verify:
  - the old patch doesn't apply at `841f1db`, and the new one does;
  - `npm run simulator:setup` builds firmware 2.1.0, and a second run finds both checkouts at their pins and the patch applied, and compiles nothing;
  - `npm test` passes, including the tests that the docs name the pinned simulator commit.
- [ ] 3.2 Add `enablePlugins(sdRoot)` to `dev/simulator/lib.mjs`, and call it from `run.mjs` and `check.mjs` before the simulator starts (design §6). Verify with tests in `test/simulator.test.mjs` that it creates the settings file with plugins on and Plugin Hub's entry hidden, sets both in a file that has them off and keeps its other keys, and replaces a file that isn't JSON.
- [ ] 3.3 In `dev/simulator/check.mjs`, have `openCard()` load `/plugins#litres-dev` once and wait up to 20 seconds, then fail naming what the card shows (design §7). Verify that `npm run simulator:check` passes.

## 4. The docs

- [ ] 4.1 In `docs/development.md`, name 2.1.0 and the new pins, compare releases in "Re-checking against newer firmware", describe the harness's new behaviour, plugins turned on in the simulator, and the card at `/plugins`, and drop the paragraphs on mishandled and lost requests and every mention of pre-release firmware (design §9). Verify the documented commands as written, and that `npm test` passes.
- [ ] 4.2 In `docs/updating-dev-dependencies.md`, list the firmware and the simulator pins, and add a test in `test/simulator.test.mjs` that it names both. Verify that the test fails with either commit taken out.

## 5. Superseding `fix-simulator-request-race`

- [ ] 5.1 Remove `openspec/changes/fix-simulator-request-race/`, in a commit that says why (design §8). Verify that `openspec list` no longer shows it, and that its branches are untouched.

## 6. Checks

- [ ] 6.1 On the branch rebased onto `main`, run `npm test` and confirm it passes offline, with `NODE_USE_ENV_PROXY=1`, every proxy set to `127.0.0.1:9` and `NO_PROXY` covering `127.0.0.1` and `localhost` only. Record the outcome here.
- [ ] 6.2 Build the simulator at firmware 2.0.0 in a separate cache, with a simulator commit that builds it, and run `npm run simulator:check` there once with the plugin as this change leaves it. Record the simulator commit and the outcome here, as evidence for the README's 2.0.0.
- [ ] 6.3 Run `npm run simulator:check` ten times in a row at firmware 2.1.0 and simulator `841f1db`. All ten must pass, with no lost request. When a run fails, record its step and the cause its log shows, fix the cause, and start the count again. Record the runs, their durations and any failure here.
- [ ] 6.4 After the main specs are synced, run `openspec validate --specs --strict` and record the outcome here.

## Workflow follow-up

- Open the PR for this change with `Closes #16`. Say that it takes 0.11.0 after `exclude-pdf-books` (#32, 0.10.0), and that `drop-archive` takes 0.11.0 too, so whichever lands second takes 0.12.0.
- Sync the main specs and archive `move-to-crosspoint-2-1` in that PR.
