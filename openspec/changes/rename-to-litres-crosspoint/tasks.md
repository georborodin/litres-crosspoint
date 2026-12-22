# Tasks

The one production request here is task 2.3's: a read-only `users.me` through the contract check, with the developer's session file named by `--sid-file`. Nothing touches `litres/`, so nothing needs a reader or the developer's phone. Nothing here moves the developer's own files: that is theirs to do, with the documented commands.

## 1. The project's name

- [x] 1.1 Rename the project in `package.json`'s `name`, the root `README.md`'s title, `USER_AGENT` in `dev/contract-check/run.mjs`, and the comment `simulatorEnvironment()` writes in `dev/simulator/lib.mjs` (design §1). Verify:
  - a test in `test/simulator.test.mjs` holds that `platformio.local.ini` starts with `; Written by npm run simulator:setup in litres-crosspoint`;
  - a test in `test/contract-check.test.mjs` holds that the check's requests carry `User-Agent: litres-crosspoint contract-check`;
  - `npm test` passes.
- [x] 1.2 At `DEFAULT_SEED` in `dev/fake-litres/server.mjs`, add a comment that the seed is the project's old name and stays, and why (design §4). In `test/fake-litres-books.test.mjs`, use `DEFAULT_SEED` instead of the string. Verify that `npm test` passes and the fake's startup line in `docs/development.md` still matches what `npm run fake` prints.

## 2. The session file

- [x] 2.1 In `dev/contract-check/sid-file.mjs`, make `~/.config/litres-crosspoint/sid` the default, with no lookup of the old path (design §2). Verify with tests in `test/contract-check.test.mjs`:
  - with a file at `~/.config/litres-crosspoint/sid` in a temporary home, the check resolves and reads it;
  - `--sid-file` and `LITRES_SID_FILE` still win.
- [x] 2.2 In "Your session file" in `docs/development.md`, name the new path in the text and the commands, and give developers with a file at `~/.config/litres-sd-plugins/sid` the one-line `mkdir -p` and `mv` that move it (design §6). Verify the documented commands as written, in temporary homes.
- [ ] 2.3 On the developer's machine, where only `~/.config/litres-sd-plugins/sid` exists, run `npm run contract-check -- users.me`, and confirm it stops before any request, naming the new path. Then run it with `--sid-file ~/.config/litres-sd-plugins/sid` against production, and confirm production answers the new `User-Agent` as before. Record the verdicts here, without values.

## 3. The simulator cache

- [x] 3.1 In `dev/simulator/lib.mjs`, make `cacheDir()` default to `~/.cache/litres-crosspoint/simulator`, with no lookup of the old path (design §2). Verify with the test in `test/simulator.test.mjs` that the default is below the home's `.cache/litres-crosspoint/simulator`, and that `$LITRES_SIM_DIR` still wins.
- [ ] 3.2 In "Setup" in "Running in the simulator" in `docs/development.md`, name the new cache. In a paragraph at the end of "Setup", give developers with a cache at `~/.cache/litres-sd-plugin/simulator` the one-line `mkdir -p` and `mv` that move it, say that the next setup builds the simulator again, and that `LITRES_SIM_DIR` keeps the old cache in use instead (design §6). Verify the move as written in a temporary home that also holds `~/.cache/litres-crosspoint/simulator-2.1.0`.
- [ ] 3.3 On the developer's machine, where only the old cache exists, confirm what the simulator commands do without a move, and that `LITRES_SIM_DIR` pointing at the old cache keeps its build. Don't run the setup there: the `drop-archive` worker uses that cache at the same time. Record the outcome here.

## 4. Integration

- [ ] 4.1 On the branch rebased onto `main`, run `npm test` and confirm it passes offline, with `NODE_USE_ENV_PROXY=1`, `HTTP_PROXY` and `HTTPS_PROXY` at `http://127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only. Record the outcome here.
- [ ] 4.2 Run `git grep -n 'litres-sd-plugin\|litres-sd-plugins' -- ':!openspec/changes/archive'` and confirm it finds only the leftovers design §3 lists. Record the outcome here.

## Developer follow-up

- After merging, move the session file and the simulator cache with the commands in `docs/development.md`, or set `LITRES_SIM_DIR=$HOME/.cache/litres-sd-plugin/simulator` to keep the cache where it is. The first `npm run simulator:setup` after moving the cache builds the simulator again.

## Workflow follow-up

- Open a PR for this change, titled `chore: rename the project to litres-crosspoint`. It lands before `move-to-crosspoint-2-1`, `add-ci` and `drop-archive`, which rebase onto it. `drop-archive` runs the simulator in the default cache, so after its rebase it needs `LITRES_SIM_DIR=$HOME/.cache/litres-sd-plugin/simulator`.
- Sync the delta spec into `openspec/specs/`, confirm `openspec validate --specs --strict` passes, and archive the change in the same PR.
