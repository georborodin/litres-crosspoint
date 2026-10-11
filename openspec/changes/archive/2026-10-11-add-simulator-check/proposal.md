# Proposal

## Why

The reader side of the plugin runs inside the firmware, which the `device.json` checker and the `plugin.js` harness only model. For `add-sign-in`, the CrossPoint simulator ran the real firmware code at the pinned commit against the fake API. It covered sign-in on the reader, the book list, and the web UI card in a browser, and it replaced the real-reader check. That run used a one-off setup outside the repository, so later changes would have to rebuild it by hand.

## What Changes

- A script that prepares the simulator:
  - the firmware at the commit pinned in `test/harness/firmware.mjs`, and the simulator at a pinned commit;
  - a simulator build environment, plus the two local fixes the pinned firmware needs: a missing `<sys/time.h>` include, and a software-renderer fallback for headless runs;
  - PlatformIO run through `uv`, with its packages kept outside the repository.
- A scripted scenario that runs headless:
  - the fake API, and the plugin on a simulated SD card;
  - key presses and screenshots on the reader;
  - the web UI card driven in headless Chrome over the DevTools protocol, with Node built-ins only.
  - It covers sign-in and sign-out on both sides, and the recent-books list.
- A way to open the simulator in a window by hand, against the fake or against production. For production, the developer supplies a test client id outside the repository.
- A section in `docs/development.md`.

The check stays out of `npm test`, because it needs a native build, SDL2 and Chrome.

## Capabilities

### New Capabilities

- `simulator-check`: running the plugin on the CrossPoint simulator against the fake API, scripted and headless.

### Modified Capabilities

None.

## Impact

- New files under `dev/simulator/`, and a new section in `docs/development.md`.
- Host requirements: SDL2, `uv`, and Google Chrome for the web UI part.
- Moving the firmware pin now also means rebuilding the simulator. Newer firmware may need new simulator stubs.

## Roadmap position

Tooling between steps 2 and 3. Depends on `add-sign-in`, whose device check it automates. `add-reader-library` and later changes can use it for their own device checks.
