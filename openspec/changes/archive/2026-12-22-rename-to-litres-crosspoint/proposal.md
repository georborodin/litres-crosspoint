# Proposal

## Why

The GitHub repository is now `georborodin/litres-crosspoint`, renamed from `georborodin/litres-sd-plugin` on 2026-12-22. Inside the repository the project still uses the old name, in its package name, its README, the contract check's requests, and the folders the developer tools keep outside the repository: the contract check's session file, `~/.config/litres-sd-plugins/sid`, and the simulator's cache, `~/.cache/litres-sd-plugin/simulator`.

## What Changes

- The project's own name becomes `litres-crosspoint` wherever it appears: `package.json`'s `name`, the root `README.md`'s title, the contract check's `User-Agent`, and the comment the simulator setup writes into `platformio.local.ini`.
- The contract check's default session file moves to `~/.config/litres-crosspoint/sid`. The check no longer looks at the old path. `docs/development.md` gives developers who have a file there the one-line `mkdir -p` and `mv` that move it.
- The simulator's default cache moves to `~/.cache/litres-crosspoint/simulator`. The simulator commands no longer look at the old path. `docs/development.md` gives the one-line `mkdir -p` and `mv` for an existing cache, says that the next setup then builds the simulator again from scratch, and that `LITRES_SIM_DIR` keeps the old cache in use without that build.
- The fake API's default seed stays `litres-sd-plugin`. It is a seed, not the project's name, and changing it would reshuffle the generated books and the seeded session id that the docs, the tests and the simulator check rely on.
- The plugin keeps its name: `litres/`, its "Litres" title, `manifest.json` and its version don't change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `contract-check`: the session file's default path is `~/.config/litres-crosspoint/sid`.

`simulator-check` doesn't change: its requirements say only that the cache is outside the repository, which stays true.

## Impact

- In this repository: `package.json`, `README.md`, `dev/contract-check/run.mjs` and `sid-file.mjs`, `dev/simulator/lib.mjs`, a comment in `dev/fake-litres/server.mjs`, `test/contract-check.test.mjs`, `test/simulator.test.mjs`, `test/fake-litres-books.test.mjs` and `docs/development.md`.
- The developer's machine: until the session file is moved, the contract check stops before any request and says how to create the file. Until the cache is moved or named in `LITRES_SIM_DIR`, the simulator commands ask for `npm run simulator:setup`.
- Production sees a new `User-Agent` on the contract check's requests, `litres-crosspoint contract-check`. Nothing else changes for Litres.
- Nothing under `litres/` changes, so the plugin's version stays at 0.10.0.
- Out of scope: the developer's local checkout folder, `openspec/changes/prepare-release/` and the `feat/prepare-release` branch, and archived changes.

## Roadmap position

Lands first among the changes of 2026-12-22, after `exclude-pdf-books` (#32): `move-to-crosspoint-2-1`, `add-ci` and `drop-archive` rebase onto it.
