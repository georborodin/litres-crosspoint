# Design

## Context

- `add-sign-in` ran its device check in `crosspoint-reader/crosspoint-simulator` from a one-off setup (see proposal.md, Why). That run settled the facts this design relies on:
  - The simulator compiles the firmware natively as a PlatformIO `native` environment that the firmware project adds. The firmware reads an optional `platformio.local.ini`, so no tracked firmware file has to change.
  - The firmware at the pin needs one build fix: the simulator's `esp_sntp.h` shim lacks the `<sys/time.h>` that `lib/TrustedTime` relies on.
  - Headless runs need the `dummy` SDL video driver, which has no accelerated renderer. The simulator then saves no screenshots unless it falls back to SDL's software renderer.
  - The simulated SD card is `./fs_` in the working directory. The web UI is served on `127.0.0.1:8080` once File Transfer > Create Hotspot is open.
  - Network requests go through the host's `curl`. Loopback is fine, and production is reachable through the host's proxy settings.
- The repository's tooling is Node 22 with no packages, and the firmware pin lives in `test/harness/firmware.mjs`.

## Goals / Non-Goals

**Goals:**

- One command each to set up, to run by hand, and to run the scripted check.
- The same firmware the `device.json` checker models, so a failure in either points at the same code.

**Non-Goals:**

- Running in CI. It needs a native toolchain, SDL2 and a browser, and the check is timing-based.
- Making the simulator faithful where it isn't: e-ink timing, real Wi-Fi, or HTTP details that its `curl` bridge changes.
- Windows outside WSL, which the simulator doesn't support.

## Decisions

### 1. Sources and builds in a cache outside the repository

- The cache is `$LITRES_SIM_DIR`, or `~/.cache/litres-sd-plugin/simulator` by default. It holds:
  - `firmware/` and `simulator/`, the pinned sources;
  - `platformio/`, PlatformIO's own packages, set through `PLATFORMIO_CORE_DIR`;
  - `sd/fake/` and `sd/production/`, the simulated SD cards;
  - `checks/<time>/`, where each check run saves its screenshots and logs.
- Why outside: the firmware checkout and the build are hundreds of megabytes. The repository stays free of build output and of ignore rules for it.
- Alternative considered: a git-ignored folder inside the repository. Rejected: it adds weight to every editor search, and to accidental `git add` mistakes.

### 2. Pins and fetching

- The firmware pin stays `FIRMWARE_COMMIT` in `test/harness/firmware.mjs`, the single source. The simulator pin and the PlatformIO version, 6.2.0, live in `dev/simulator/`.
- Each pinned commit is fetched shallowly into an empty repository with `git fetch --depth 1 origin <commit>`. The firmware's `freeink-sdk` submodule is fetched at depth 1 too. A checkout already at the pinned commit is reused.
- Why shallow: a full firmware clone is over 400 MB. The pinned commit alone is a fraction of that.

### 3. The two fixes, applied without editing tracked firmware files

- **Firmware build fix.** The setup writes `platformio.local.ini` into the firmware checkout. It is generated from the pinned simulator's sample environment for the host OS, with three changes:
  - the simulator dependency points at the local checkout;
  - the content-protection hook path points at that checkout too;
  - `-include sys/time.h` is added.
  Generating it keeps it in step with the pinned simulator's own sample.
- **Simulator patch.** `dev/simulator/software-renderer.patch` adds the software-renderer fallback. The setup applies it with `git apply` unless `git apply --check --reverse` shows it is already there.
- Both fixes are small enough to offer upstream later, which would remove them here.

### 4. Build through `uv`

- `uvx --python 3.13 --from platformio==6.2.0 pio run -e simulator`.
- Why: it avoids depending on the machine's default Python and pins PlatformIO. `uv` is the one Python tool the developer needs.

### 5. One runner for interactive runs

- `npm run simulator` installs the current plugin files on the SD card for the chosen target and writes its `config.json`. It then starts the simulator in a window, with output going to a log file in the cache.
- **Fake target (the default).** The runner starts the fake in-process on `127.0.0.1:8787` and polls a new test control, `fake.oauth.pending()`, which returns the codes awaiting approval. It prints each new code with its approval link. Pressing Enter approves the newest one, and `--approve` approves every code at once.
- **Production target.** `--production` needs a client id from `--client-id` or `LITRES_CLIENT_ID`. The id goes only into the production SD card's `config.json`.
- The runner never reads the session file, so a production session id stays on the SD card. On exit it says how to sign out.

### 6. The scripted check as phases

- Each phase starts a fresh, windowless simulator process with an input script and scheduled screenshots. While it runs, the check acts on the fake: it approves codes and reads the request log.
- The phases follow add-sign-in's device scenario:
  1. reader sign-in;
  2. web sign-out;
  3. the reader signed out;
  4. web sign-in;
  5. the reader listing books.
- **Assertions:** on the fake's request log, and on whether the session file is empty or holds a session the fake knows. Not on pixels. Screenshots are saved for a person to look at.
- **Web phases:** the check drives Chrome headless over the DevTools protocol with Node's built-in WebSocket. It clicks the card's fixed element ids. It looks for Chrome in the usual places, or uses `$CHROME`. `--reader-only` skips the web phases.
- **Ports:** the fake listens on a free port. The simulator's web UI uses `CROSSPOINT_SIM_HTTP_PORT`, 18080 by default, which leaves port 8080 free for an interactive session.

Alternatives considered:
- Comparing screenshots with stored images. Rejected: fonts and the simulator's rendering change with the pins, and the request log already shows what happened.
- Playwright for the browser. Rejected: it would be the repository's first package dependency, for a few clicks.

## Risks / Trade-offs

- [Input scripts are timed, so a slow machine can press keys too early] → Generous delays, and each phase's failure names the step and points at its screenshots and log.
- [Moving the firmware pin can break the simulator build] → The docs' re-pinning steps now include rebuilding the simulator, and moving the simulator pin with it when needed.
- [Fetching a commit by hash depends on the host allowing it] → GitHub does. The setup reports the failing git command if a fetch fails.
- [Only tested on macOS] → The setup picks the simulator's Linux sample on Linux. The docs say Linux is untested.
- [A production session stays on the simulated SD card] → The runner points this out on exit, and the docs say to sign out on the web card.
