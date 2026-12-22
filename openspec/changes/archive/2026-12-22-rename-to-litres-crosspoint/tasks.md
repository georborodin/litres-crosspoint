# Tasks

The one production request here is task 2.3's: a read-only `users.me` through the contract check, with the developer's session file named by `--sid-file`. Nothing touches `litres/`, so nothing needs a reader or the developer's phone. Nothing here moves the developer's own files: that is theirs to do, with the documented commands.

## 1. The project's name

- [x] 1.1 Rename the project in `package.json`'s `name`, the root `README.md`'s title, `USER_AGENT` in `dev/contract-check/run.mjs`, and the comment `simulatorEnvironment()` writes in `dev/simulator/lib.mjs` (design §1). Verify:
  - a test in `test/simulator.test.mjs` holds that `platformio.local.ini` starts with `; Written by npm run simulator:setup in litres-crosspoint`;
  - a test in `test/contract-check.test.mjs` holds that the check's requests carry `User-Agent: litres-crosspoint contract-check`;
  - `npm test` passes.
- [x] 1.2 At `DEFAULT_SEED` in `dev/fake-litres/server.mjs`, add a comment that the seed is the project's old name and stays, and why (design §4). In `test/fake-litres-books.test.mjs`, use `DEFAULT_SEED` instead of the string. Verify that `npm test` passes and the fake's startup line in `docs/development.md` still matches what `npm run fake` prints.
  - Outcome on 2026-12-22: `npm run fake` printed `Fake Litres API (seed "litres-sd-plugin")` and `Seeded session id: 472c72de7712ef198c6e7672ff318f3d`, as the docs show.

## 2. The session file

- [x] 2.1 In `dev/contract-check/sid-file.mjs`, make `~/.config/litres-crosspoint/sid` the default, with no lookup of the old path (design §2). Verify with tests in `test/contract-check.test.mjs`:
  - with a file at `~/.config/litres-crosspoint/sid` in a temporary home, the check resolves and reads it;
  - `--sid-file` and `LITRES_SID_FILE` still win.
- [x] 2.2 In "Your session file" in `docs/development.md`, name the new path in the text and the commands, and give developers with a file at `~/.config/litres-sd-plugins/sid` the one-line `mkdir -p` and `mv` that move it (design §6). Verify the documented commands as written, in temporary homes.
  - Outcome on 2026-12-22, under `bash`: the three commands created `~/.config/litres-crosspoint/sid` with mode 600, and the check resolved and read it. In a home with only `~/.config/litres-sd-plugins/sid`, the check stopped with the help for a missing `~/.config/litres-crosspoint/sid`. After the documented move, it read the session from `~/.config/litres-crosspoint/sid`, still mode 600.
- [x] 2.3 On the developer's machine, where only `~/.config/litres-sd-plugins/sid` exists, run `npm run contract-check -- users.me`, and confirm it stops before any request, naming the new path. Then run it with `--sid-file ~/.config/litres-sd-plugins/sid` against production, and confirm production answers the new `User-Agent` as before. Record the verdicts here, without values.
  - Outcome on 2026-12-22: without `--sid-file`, the check exited 2 before contacting any server, with the help for a missing `~/.config/litres-crosspoint/sid`. With `--sid-file ~/.config/litres-sd-plugins/sid`, against litres.ru, with no proxy: production 200, fake 200, match, 91 key paths compared.

## 3. The simulator cache

- [x] 3.1 In `dev/simulator/lib.mjs`, make `cacheDir()` default to `~/.cache/litres-crosspoint/simulator`, with no lookup of the old path (design §2). Verify with the test in `test/simulator.test.mjs` that the default is below the home's `.cache/litres-crosspoint/simulator`, and that `$LITRES_SIM_DIR` still wins.
- [x] 3.2 In "Setup" in "Running in the simulator" in `docs/development.md`, name the new cache. In a paragraph at the end of "Setup", give developers with a cache at `~/.cache/litres-sd-plugin/simulator` the one-line `mkdir -p` and `mv` that move it, say that the next setup builds the simulator again, and that `LITRES_SIM_DIR` keeps the old cache in use instead (design §6). Verify the move as written in a temporary home that also holds `~/.cache/litres-crosspoint/simulator-2.1.0`.
  - Outcome on 2026-12-22: the move put the old cache's contents in `~/.cache/litres-crosspoint/simulator`, next to `simulator-2.1.0`, and `cacheDir()` resolved there. The paragraph naming the cache changes only its path, so the pins' lines below it are untouched for `move-to-crosspoint-2-1`, and the docs test of the pinned commits still passes.
- [x] 3.3 On the developer's machine, where only the old cache exists, confirm what the simulator commands do without a move, and that `LITRES_SIM_DIR` pointing at the old cache keeps its build. Don't run the setup there: the `drop-archive` worker uses that cache at the same time. Record the outcome here.
  - Outcome on 2026-12-22, read-only: `cacheDir()` resolved to `~/.cache/litres-crosspoint/simulator`, which doesn't exist, and `npm run simulator:check -- --reader-only` exited 2 with "The simulator isn't built yet. Run: npm run simulator:setup", before starting anything.
  - With `LITRES_SIM_DIR=$HOME/.cache/litres-sd-plugin/simulator`, the `platformio.local.ini` that `simulatorEnvironment()` now writes has the same 73 lines as the one in that cache, except line 1, the comment, which names litres-crosspoint. PlatformIO 6.2.0's own `compute_project_checksum()`, run from the uv cache against the firmware checkout with `python -I -B`, gave the checksum stored in `.pio/build/project.checksum`, `39c274f`, with either file. So a setup with `LITRES_SIM_DIR` keeps the build.

## 4. Integration

- [x] 4.1 On the branch rebased onto `main`, run `npm test` and confirm it passes offline, with `NODE_USE_ENV_PROXY=1`, `HTTP_PROXY` and `HTTPS_PROXY` at `http://127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only. Record the outcome here.
  - Outcome on 2026-12-22, rebased onto `main` at `bc086df`, after `exclude-pdf-books`: all 444 tests passed, with `NODE_USE_ENV_PROXY=1`, both proxies at `http://127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only. The run took about 203 s, with the machine's load average above 110 from other work; an earlier run on the same base took about 54 s. The rebase had no conflicts.
- [x] 4.2 Run `git grep -n 'litres-sd-plugin\|litres-sd-plugins' -- ':!openspec/changes/archive'` and confirm it finds only the leftovers design §3 lists. Record the outcome here.
  - Outcome on 2026-12-22, before the sync of the main specs: outside this change's own folder, the grep found `DEFAULT_SEED` in `dev/fake-litres/server.mjs`, the fake's startup line in `docs/development.md`, the two move notes in `docs/development.md` (five lines), and two lines of `openspec/specs/contract-check/spec.md`, which the sync replaces. Nothing in `dev/` or `test/` names the old paths.
  - After the sync and the archive: the grep finds only `dev/fake-litres/server.mjs:20` (`DEFAULT_SEED`), `docs/development.md:257` (the fake's startup line), and lines 609, 612 and 618 (the cache's move note) and 805 and 808 (the session file's move note) of `docs/development.md`.

## Developer follow-up

- After merging, move the session file and the simulator cache with the commands in `docs/development.md`, or set `LITRES_SIM_DIR=$HOME/.cache/litres-sd-plugin/simulator` to keep the cache where it is. The first `npm run simulator:setup` after moving the cache builds the simulator again.

## Workflow follow-up

- Open a PR for this change, titled `chore: rename the project to litres-crosspoint`: #33. It lands after `exclude-pdf-books` (#32) and before `move-to-crosspoint-2-1`, `add-ci` and `drop-archive`, which rebase onto it. `drop-archive` runs the simulator in the default cache, so after its rebase it needs `LITRES_SIM_DIR=$HOME/.cache/litres-sd-plugin/simulator`.
- Sync the delta spec into `openspec/specs/`, confirm `openspec validate --specs --strict` passes, and archive the change in the same PR. Done in #33: the sync changed "Session file outside the repository" in `contract-check`, and all eight specs pass.
