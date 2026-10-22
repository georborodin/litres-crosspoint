# Proposal

## Why

`npm run simulator:check` fails now and then on a request the card sent correctly. The simulator loses the request's query or form fields, and the device answers as if the card had sent none.

The cause is a race between two threads. The firmware's main loop calls `server->handleClient()`, then `releaseRequestArguments()`, which deletes the last request's arguments (`CrossPointWebServer::handleClient()`). On the device that is safe: `handleClient()` runs the waiting request's handler, so the arguments are deleted only once it is done. The simulator's web server instead reads and handles each request on a worker thread of its own, and its `handleClient()` does nothing (`src/WebServer.cpp`). So the main loop can delete a request's arguments while its handler, on the worker thread, is reading them. The relay and fetch handlers also replace the WebSocket server from the worker thread while the main loop calls into it, so a crash is possible as well.

Every relay and fetch makes the race likelier. In `enrich-web-library`'s runs, the check passed 1 time in 5. In `move-library-refresh-upstream`'s, at today's pins, firmware `83f9cc0` and simulator `a4397d2`, it passed 4 times in 9, and every failure was a lost request: a write the device refused for `plugin=''`, a relay or a fetch it did nothing for, and a `/delete` that left the file. One earlier run crashed in `releaseRequestArguments()`. The check also loads the card's page a second time when the card isn't ready after 10 seconds, to get past the requests the race loses as the page opens.

The bug is in crosspoint-simulator, not in the firmware or the plugin, and crosspoint-simulator's `main` still has it at `a4397d2`. Nobody has reported it there. Every project that drives the simulator's web UI meets it.

## What Changes

The change comes in two parts.

**Part 1, in this repository:**

- `dev/simulator/main-loop-handlers.patch`, applied by `npm run simulator:setup` after `software-renderer.patch`, makes the simulator's web server run each request's handler in `handleClient()`, on the firmware's main loop, as on the device. The worker thread still accepts connections and reads requests, then waits until the main loop has answered before it closes the connection.
- The check loads the card's page once. The second load in `openCard()` goes, since the race was its reason.
- `npm run simulator:check` passes ten runs in a row at the pins, with no retries in the check.
- "Running in the simulator" in `docs/development.md` names the patch among the setup's fixes, and drops the two paragraphs on mishandled and lost requests. "Re-checking against newer firmware" says to drop the patch once a simulator commit has the fix.

**Part 2, in crosspoint-simulator:**

- An issue reports the race, with a reproduction that needs only the firmware and the simulator, not this plugin.
- A pull request from a fork fixes it. Its first commit is Part 1's patch unchanged. A second commit adds a step to the simulator's `test/web_manager_smoke.py` that fails without the fix.
- Both are drafted here for review first. Nothing is posted to crosspoint-simulator until the drafts are approved.
- This change records the issue's and the PR's links. It doesn't wait for the PR to merge. Once it merges, a later change moves `SIMULATOR_COMMIT` to a commit that has the fix and drops the patch.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `simulator-check`: the setup's fixes include running each request's handler on the firmware's main loop, as the device does, so no step fails on a request the simulator mishandled. The check opens the card's page once, without a second load.

## Impact

- In this repository: `dev/simulator/` (the new patch, `lib.mjs`, `setup.mjs` and `check.mjs`), `test/simulator.test.mjs` and `docs/development.md`. The next `npm run simulator:setup` rebuilds the simulator.
- Nothing in `litres/` changes, and nothing on the reader, so the plugin's version stays.
- Outside this repository: a fork of crosspoint-simulator under the maintainer's account, an issue and a pull request in crosspoint-reader/crosspoint-simulator.

## Roadmap position

Not scheduled. Builds on `add-simulator-check` (done). Can start any time. Every later change that runs the simulator check gains from it.
