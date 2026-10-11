# Proposal

## Why

`npm run simulator:check` fails now and then on a request the card sent correctly. The simulator loses the request's query or form fields, and the device answers as if the card had sent none.

The cause is a race between two threads. The firmware's main loop calls `server->handleClient()`, then `releaseRequestArguments()`, which deletes the last request's arguments (`CrossPointWebServer::handleClient()`). On the device that is safe: `handleClient()` runs the waiting request's handler, so the arguments are deleted only once it is done. The simulator's web server instead reads and handles each request on a worker thread of its own, and its `handleClient()` does nothing (`src/WebServer.cpp`). So the main loop can delete a request's arguments while its handler, on the worker thread, is reading them. The fetch and relay handlers also replace the WebSocket server from the worker thread while the main loop calls into it, so a crash is possible as well.

Every relay and fetch makes the race likelier, and `enrich-web-library` takes loading the library from three fetches to five. In its runs, the check passed 1 time in 5. Each failure was one lost request: the session check after the card's sign-in, a page of Reading now or Finished, and the listing of `/Litres`, which the simulator answered with the root folder.

## What Changes

- A patch to the simulator, applied by `npm run simulator:setup` as `software-renderer.patch` is, makes its web server run each request's handler in `handleClient()`, on the firmware's main loop, as on the device. The worker thread still accepts connections and reads requests, then waits until the main loop has answered before it closes the connection.
- `npm run simulator:check` passes on every run, with no retries in the check.
- "Running in the simulator" in `docs/development.md` names the patch, and drops the paragraph on lost requests.
- Outside this repository: report the race to crosspoint-simulator, with the patch.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `simulator-check`: the simulator answers each request on the firmware's main loop, so no step fails on a request it mishandled.

## Impact

- Changes `dev/simulator/` and `docs/development.md`. The next `npm run simulator:setup` rebuilds the simulator.
- Nothing in `litres/` changes, and nothing on the reader.

## Roadmap position

Backlog, not scheduled. Depends on `add-simulator-check`. Can start any time. Every later change that extends the simulator check gains from it, starting with `enrich-web-library`.
