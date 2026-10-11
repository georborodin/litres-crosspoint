# Tasks

## 1. Fake API

- [x] 1.1 Add `fake.oauth.pending()`, which lists the user codes awaiting approval with their expiry times, newest last. Verify with a test that a new code is listed and that approved, denied and expired codes aren't. Add it to the controls in `docs/development.md` ("Fake Litres API").

## 2. Setup

- [x] 2.1 Add `dev/simulator/lib.mjs`. It holds the cache layout (`$LITRES_SIM_DIR`, or `~/.cache/litres-sd-plugin/simulator`), the simulator pin, the PlatformIO version, and the prerequisite check for git, curl, `uv` and SDL2. Verify with tests that the cache path honours `LITRES_SIM_DIR`, and that a missing tool is reported with how to install it.
- [x] 2.2 Generate `platformio.local.ini` from the pinned simulator's sample for the host OS: the local simulator path, the hook path, and `-include sys/time.h`. Fail if the sample no longer has the expected lines. Verify with tests on sample text.
- [x] 2.3 Add `dev/simulator/software-renderer.patch` and `npm run simulator:setup` (`dev/simulator/setup.mjs`). The setup:
  - checks the prerequisites;
  - fetches the pinned firmware with `freeink-sdk`, and the pinned simulator, at depth 1;
  - writes `platformio.local.ini`;
  - applies the patch unless it is already applied;
  - builds.

  Verify by running it on an empty cache and then again with nothing changed: the second run reuses the sources and rebuilds quickly. Confirm the repository is unchanged both times.
- [x] 2.4 Start the "Running in the simulator" section of `docs/development.md` with the prerequisites, the setup command, the cache, and the pinned simulator commit. Verify with a test that the section names the pinned simulator commit.

## 3. Interactive runs

- [x] 3.1 Prepare the simulated SD card for a target: copy the plugin's files from `litres/`, write `config.json`, and keep the session file. Verify with tests on a temporary directory that the files and settings are written, that an existing session file survives, and that the fake and production cards are separate directories.
- [x] 3.2 Add `npm run simulator` (`dev/simulator/run.mjs`) for the fake. It:
  - starts the fake on `127.0.0.1:8787`;
  - prints each new code with its approval link;
  - approves the newest code on Enter, or every code with `--approve`;
  - starts the simulator in a window, with its output in a log file;
  - stops the fake when the window closes.

  Verify by running it windowless with an input script and `--approve`, and checking that the reader lists books.
- [x] 3.3 Add `--production` with `--client-id` or `LITRES_CLIENT_ID`. Without an id the runner refuses. The id goes only to the production card, and on exit the runner says how to sign out. Verify the refusal, and that a run with a made-up id writes the production card's `config.json` and changes nothing in the repository.
- [x] 3.4 Add interactive runs to the docs section: the commands, the keys and the menu path to the plugin, approving codes, the web UI address, and production with a test client and its live session. Verify the documented commands as written.

## 4. Scripted check

- [x] 4.1 Add `dev/simulator/browser.mjs`, which drives headless Chrome (found in the usual places, or `$CHROME`) over the DevTools protocol with Node built-ins only. It opens a page, reads and clicks elements by id, and takes screenshots. Verify by driving the Litres card on the simulator's web UI.
- [x] 4.2 Add `npm run simulator:check` (`dev/simulator/check.mjs`). It covers:
  - five phases: reader sign-in, web sign-out, the reader signed out, web sign-in, and the reader listing books;
  - assertions on the fake's request log and on the session file;
  - screenshots in `checks/<time>/`;
  - `--reader-only`, and `--plugin <dir>` to check another copy of the plugin;
  - a non-zero exit that names the failing step.

  Verify that it passes, that it fails and names the step for a plugin copy whose `device.json` can't store the session, and that `--reader-only` runs without Chrome.
- [x] 4.3 Add the check to the docs section: what each phase verifies, where the screenshots go, and the simulator's fidelity gaps. Verify the documented command as written.

## 5. Integration

- [x] 5.1 Run `npm test` on a machine without the simulator set up. Confirm it passes offline and fetches or builds nothing.
- [x] 5.2 Extend the firmware re-pinning steps in "Checking device.json" with rebuilding the simulator, and moving its pin when needed. Verify that `npm run simulator:setup` and `npm run simulator:check` pass at the current pins when following them.

## Workflow follow-up

- Archive `add-sign-in` and `add-simulator-check` after review.
