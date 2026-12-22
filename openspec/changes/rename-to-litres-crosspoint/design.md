# Design

## Context

`git grep -n 'litres-sd-plugin\|litres-sd-plugins' -- ':!openspec/changes/archive'` on `main`, at `db95930` and again at `bc086df` after `exclude-pdf-books`, finds the old name in these places:

- `package.json`'s `name`, and the root `README.md`'s title.
- `USER_AGENT` in `dev/contract-check/run.mjs`, `litres-sd-plugin contract-check`, which every request of the contract check carries, to production and to the fake.
- The contract check's default session file, `~/.config/litres-sd-plugins/sid`: `DEFAULT_SID_FILE` and `sidFilePath()` in `dev/contract-check/sid-file.mjs`, a test in `test/contract-check.test.mjs`, "Your session file" in `docs/development.md`, and the requirement "Session file outside the repository" in `openspec/specs/contract-check/spec.md`. The folder's name is plural, `litres-sd-plugins`, unlike the project's.
- The simulator's default cache, `~/.cache/litres-sd-plugin/simulator`: `cacheDir()` in `dev/simulator/lib.mjs`, which `setup.mjs`, `run.mjs` and `check.mjs` each call once, a test in `test/simulator.test.mjs`, and "Setup" in `docs/development.md`. The requirement "Simulator built from pinned sources" says only that the cache is outside the repository.
- The comment `simulatorEnvironment()` writes at the top of `platformio.local.ini`: `; Written by npm run simulator:setup in litres-sd-plugin; rewritten on every setup.`
- The fake API's `DEFAULT_SEED`, `'litres-sd-plugin'`, in `dev/fake-litres/server.mjs`, the same string in `test/fake-litres-books.test.mjs`, and the fake's startup line in `docs/development.md`, `Fake Litres API (seed "litres-sd-plugin")`.

`docs/updating-dev-dependencies.md` and the main specs' Purposes don't name the project. `itsthisjustin/sd-plugins` and CrossPoint's `sd-plugins` catalog, which the docs, the `create-plugin` skill and `test/manifest.test.mjs` name, are other projects.

On the developer's machine on 2026-12-22, `~/.config/litres-sd-plugins/sid` and `~/.cache/litres-sd-plugin/simulator` exist, the cache at 1.5 GB with a built simulator, and neither new path does.

**What moving the cache costs.** The setup runs PlatformIO 6.2.0. Before each build, `clean_build_dir()` (`platformio/run/helpers.py`) compares `compute_project_checksum()` (`platformio/project/helpers.py`) with the checksum in `.pio/build/project.checksum`, and deletes the whole build folder when they differ. The checksum hashes the parsed project configuration, which includes `platformio.local.ini` and so the simulator checkout's absolute path in `simulator=symlink://…`, and the sorted absolute paths of the firmware's sources. Moving the cache changes both, so the first setup after a move builds the simulator again from scratch. The configuration is parsed with `configparser`, which drops comments, so the renamed comment in `platformio.local.ini` alone changes nothing.

## Goals / Non-Goals

**Goals:**

- The project calls itself `litres-crosspoint` everywhere in the repository, except where a deliberate leftover is justified here.
- The tools look for the session file and the cache only at the new paths, and the docs tell a developer with files at the old paths how to move them.

**Non-Goals:**

- The plugin's name. `litres/`, the "Litres" title, `manifest.json` and the plugin's version stay as they are, so this change raises no version.
- The fake API's default seed (§4).
- The developer's local checkout folder, `openspec/changes/prepare-release/` and the `feat/prepare-release` branch, and archived changes, which are history.
- Moving the developer's own files. That is theirs to do, with the documented commands.

## Decisions

### 1. What takes the new name

`package.json`'s `name`, the README's title, the contract check's `User-Agent` (`litres-crosspoint contract-check`), and the `platformio.local.ini` comment. The `User-Agent` is the only change Litres sees. Nothing in the fake or the plugin reads it, and the fake's request log records it, so a test holds it.

### 2. The session file and the cache: new paths, no fallback

The session file's default moves to `~/.config/litres-crosspoint/sid`, named after the project, singular. The simulator's default cache moves to `~/.cache/litres-crosspoint/simulator`. `--sid-file`, `LITRES_SID_FILE` and `LITRES_SIM_DIR` work as before.

The developer decided that the tools look only at the new paths, with no lookup of the old ones, on 2026-12-22, after a fallback to the old paths had been drafted. The old paths then appear nowhere in the code, the tests or the specs, and the docs carry the move.

The docs give one line for each move, with `mkdir -p` first:

- the session file: `mkdir -p ~/.config/litres-crosspoint && mv ~/.config/litres-sd-plugins/sid ~/.config/litres-crosspoint/sid`;
- the cache: `mkdir -p ~/.cache/litres-crosspoint && mv ~/.cache/litres-sd-plugin/simulator ~/.cache/litres-crosspoint/simulator`. `~/.cache/litres-crosspoint` may already exist: `move-to-crosspoint-2-1` builds at its new pins in `~/.cache/litres-crosspoint/simulator-2.1.0`. So the line moves the `simulator` folder into it rather than renaming the parent.

Moving the cache keeps the firmware and simulator checkouts and the simulated SD cards with their sessions, but the next setup builds the simulator again from scratch (Context). The docs say so, so the build isn't a surprise, and name the way around it: `LITRES_SIM_DIR=$HOME/.cache/litres-sd-plugin/simulator` keeps the old cache in use where it is, with the paths PlatformIO already knows.

### 3. Where the leftovers live

After this change, the grep finds the old name only in:

- `DEFAULT_SEED` in `dev/fake-litres/server.mjs`, with a comment, and the fake's startup line in `docs/development.md`, which shows what the command prints (§4);
- the two notes in `docs/development.md` for developers with files at the old paths, which have to name those paths to move them.

`test/fake-litres-books.test.mjs` imports `DEFAULT_SEED` instead of repeating the string, so the test reads as "the default seed and another", which is what it means.

### 4. The fake's seed stays `litres-sd-plugin`

The seed is a random seed that happens to be the old name. Every generated book's id, title and reading state, and the seeded session id that `docs/development.md` prints (`472c72de…`), derive from it, and tests, the docs' examples and the simulator check's expectations rely on them. A new value would reshuffle all of them for no user-visible gain. A comment at `DEFAULT_SEED` says so, so a later grep doesn't take it for a missed rename.

### 5. The specs

- `contract-check`, "Session file outside the repository": the default is the new path. Its scenarios stay as they were, with the new path in "Default location".
- `simulator-check` names no cache path, so it doesn't change.

### 6. The docs

In `docs/development.md`, only the paragraphs that name the paths change, so the other changes of the day rebase onto this one easily:

- "Your session file" names the new path in its text and commands, then gives the move for a file at the old path.
- "Setup" in "Running in the simulator" names the new cache. A paragraph at the end of "Setup", away from the pins that `move-to-crosspoint-2-1` changes, gives the move for an old cache, what the next setup then rebuilds, and `LITRES_SIM_DIR` as the way to keep the old cache in place.

## Risks / Trade-offs

- [After merging, the developer's contract check stops until the session file moves] → It stops before sending any request, naming the new path and how to create a file there. The docs' move is one line.
- [After merging, the simulator commands ask for a setup until the cache moves] → `npm run simulator` and the check exit with "Run: npm run simulator:setup" rather than run anything. Running the setup at the new path without moving fetches and builds everything again, so the docs give the move, and `LITRES_SIM_DIR` for keeping the old cache.
- [Moving the cache rebuilds the simulator once] → The docs say so. `LITRES_SIM_DIR` avoids it.
- [Workers that rebase onto this change and use the default cache] → `drop-archive` runs the simulator in `~/.cache/litres-sd-plugin/simulator` today. After its rebase it needs `LITRES_SIM_DIR=$HOME/.cache/litres-sd-plugin/simulator`, or the cache moved. `move-to-crosspoint-2-1` already names its own cache with `LITRES_SIM_DIR`.

## Migration Plan

After merging, on each machine with files at the old paths, either:

```bash
mkdir -p ~/.config/litres-crosspoint && mv ~/.config/litres-sd-plugins/sid ~/.config/litres-crosspoint/sid
mkdir -p ~/.cache/litres-crosspoint && mv ~/.cache/litres-sd-plugin/simulator ~/.cache/litres-crosspoint/simulator
npm run simulator:setup   # builds the simulator again, once
```

or keep the cache where it is with `LITRES_SIM_DIR=$HOME/.cache/litres-sd-plugin/simulator`. Rollback is the reverse `mv`.
