# Design

## Context

What the firmware does at the pin, `develop` at `83f9cc0`:

- **The main loop.** `CrossPointWebServer::handleClient()` (`src/network/CrossPointWebServer.cpp`) calls `server->handleClient()`, then `releaseRequestArguments()`, then `wsServer->loop()`. `releaseRequestArguments()` deletes the protected `_currentArgs` and `_postArgs` of Arduino's `WebServer`, so that a JSON body doesn't stay allocated between requests. On the web transfer screen, `CrossPointWebServerActivity::loop()` calls `handleClient()` up to 500 times in each pass, yielding every 64 calls.
- **Relay and fetch.** `handleRelay()` and `handleFetch()` call `releaseRequestArguments()` themselves once they have read the body. Then `suspendTransferServices()` closes and drops `wsServer`, and `resumeTransferServices()` creates a new one when the handler returns. Both run on whatever thread runs the handler.
- **On the device**, Arduino's `WebServer::handleClient()` reads the waiting request and runs its handler on the main loop, so everything above happens on one thread.

What the simulator does at the pin, crosspoint-simulator `main` at `a4397d2`, which is also its head today:

- **`WebServer`** (`src/WebServer.cpp`). `begin()` starts a worker thread. For each connection, the worker reads the headers and the body, calls `clearArguments()`, sets the request in `Impl`, emits raw events to `RequestHandler`s, runs multipart upload callbacks, then the route's handler, a `RequestHandler` or the not-found handler, and closes the connection. `handleClient()` is empty. A request's fields wait in `impl_->currentArgs` until the first `hasArg()`, `arg()`, `args()` or `argName()` moves them into `_currentArgs` (`publishArguments()`).
- **Since `097f44e`** (2026-10-04, "fix: run firmware web manager in simulator"), the shim keeps fields in the protected `_currentArgs` that the firmware's `releaseRequestArguments()` deletes, and current firmware compiles its own `CrossPointWebServer.cpp` against the shim (`CROSSPOINT_SIMULATOR_PROJECT_WEBSERVER`, set in both sample build settings). The same commit added `test/web_manager_smoke.py`, which runs a built simulator headless and requests the web manager's pages, the settings API, a JSON POST, a WebDAV PUT and GET, and a WebSocket handshake.
- **`WebSocketsServer`** (`src/WebSocketsServer.cpp`) has its own accept and client threads, guarded by mutexes, and hands events to the firmware in `loop()`, on the main loop.
- **The legacy substitute**, `src/CrossPointWebServer.cpp`, is compiled only without `CROSSPOINT_SIMULATOR_PROJECT_WEBSERVER`, and has threads of its own.

How the two threads collide:

1. The main loop's `releaseRequestArguments()` runs between a handler's `publishArguments()` and its read, and the handler sees no fields. `handleFileListData()` calls `hasArg("path")` and then `arg("path")`, so `/api/files?path=/Litres` lists the root folder. The plugin's writes are refused for `plugin=''`.
2. Both threads delete `_currentArgs`: the worker in `clearArguments()` or `publishArguments()`, the main loop in `releaseRequestArguments()`. One of `move-library-refresh-upstream`'s runs crashed there.
3. The worker drops and replaces `wsServer` in a relay or a fetch while the main loop calls `wsServer->loop()`. In `move-library-refresh-upstream`'s runs, each lost request arrived 3 to 29 ms after such a restart.

In this repository:

- `npm run simulator:setup` applies `PATCH_FILE`, `dev/simulator/software-renderer.patch`, with `applyPatch()`, which skips a patch that is already applied. `44269cb` once made it a list, `PATCH_FILES`, for a second patch, and `71f1b0c` made it one file again.
- `openCard()` in `dev/simulator/check.mjs` loads the card's page a second time when the card isn't ready after 10 seconds, and waits 20 seconds after that. Its comment and two paragraphs of "Running in the simulator" put this down to the simulator mishandling requests.

Upstream:

- No issue or pull request in crosspoint-reader/crosspoint-simulator mentions the race. The repository owner has no push access there, so a pull request comes from a fork. Outside contributors' PRs all come from forks.
- Bug reports there use Symptom, Root cause, Scope and Fix (as in #16). PR titles follow Conventional Commits (`fix: ...`).
- Its `CLAUDE.md` asks contributors to re-read its design notes before changing threading, and lists the web server shims among them.

## Goals / Non-Goals

**Goals:**

- Every handler runs on the firmware's main loop, inside `handleClient()`, as on the device. The worker thread only does socket I/O.
- `npm run simulator:check` passes ten runs in a row, with no retries left in the check.
- One diff: the patch the setup applies is the upstream PR's first commit, unchanged.
- A report upstream that anyone can reproduce with crosspoint-reader and the simulator alone.

**Non-Goals:**

- Streaming request bodies to handlers as they arrive, as the device does (Risks).
- The WebSocket shim's own threads, which already hand events over on the main loop.
- The legacy substitute, `src/CrossPointWebServer.cpp`.
- Waiting for the upstream PR to merge, and moving `SIMULATOR_COMMIT`.
- Other ways the check can fail, such as key presses that come too early on a slow machine.

## Decisions

### 1. The worker reads, the main loop answers

| | Fixes lost fields | Fixes the WebSocket race | Threads like the device |
|---|---|---|---|
| A. Run handlers in `handleClient()` | yes | yes | yes |
| B. Lock around handlers | no: `releaseRequestArguments()` is firmware code, which the shim can't lock | no | no |
| C. Keep fields away from `_currentArgs` | yes | no | no |

**The patch uses A:**

- `WebServer::Impl` gets a mutex, a condition variable and a slot for one waiting request: the client socket, method, path, headers, query fields, body, content type, and how reading ended (complete, too large, or incomplete).
- The worker accepts a connection and reads the request as it does now. It runs no firmware code. It fills the slot, wakes the main loop, and waits until the request has been answered or the server stops. Then it closes the connection. It reads one request at a time, as Arduino's `WebServer` does. Others wait in the listen backlog of 16.
- `handleClient()` returns at once when the slot is empty. Otherwise it makes the request the current one (`clearArguments()`, `resetRequest()`, then its fields) and does what the worker does now, in the same order: raw events, multipart upload callbacks, then the route's handler, a `RequestHandler` or the not-found handler. A request that was too large or incomplete gets the abort events and the 413 or 400 instead. Then it resets the request, marks the slot answered and wakes the worker.
- So `publishArguments()`, `clearArguments()` and the firmware's `releaseRequestArguments()` all run on the main loop, and so do `suspendTransferServices()` and `resumeTransferServices()`.
- **Alternative C** would leave the fields readable, but the relay's WebSocket restart would still race the main loop, and so would any other state that handlers share with it.

### 2. The main loop replays the body

The worker reads the whole body before handing the request over, as it already buffers it whole, up to 256 MB. The main loop then emits `RAW_START`, `RAW_WRITE` in 4 KB chunks and `RAW_END`, and the multipart parts, as the worker does now. Today the first raw events start while the body is still arriving. After the patch they all come once it has arrived. Handlers see the same events in the same order.

### 3. Stopping

`CrossPointWebServer::stop()` calls `server->stop()` on the main loop. `stop()` sets `active` to false, shuts the listening socket, wakes the worker and joins it. A worker that is waiting on an unanswered request closes that connection without a response and exits. Since only the main loop runs handlers, none runs after `stop()` returns. The destructor stops the same way.

### 4. The patch in this repository

- `dev/simulator/main-loop-handlers.patch`, against `a4397d2`, changes `src/WebServer.cpp` only, in that file's own style. It is written in a clone of crosspoint-simulator outside the setup's cache, since the setup discards edits in its own checkouts, and exported with `git diff`.
- `lib.mjs` makes `PATCH_FILE` a list again, `PATCH_FILES`, as `44269cb` did. The setup applies each patch in turn and skips one already applied. `software-renderer.patch` comes first. The two change different files.
- A test in `test/simulator.test.mjs` holds that each file in `PATCH_FILES` exists and that "Running in the simulator" names it.
- **Alternative:** pin a fork commit that has the fix. `SIMULATOR_REPO` would then point at a personal fork, and the setup would depend on it staying up. A patch keeps the pin on crosspoint-simulator's own commit, and shows exactly what differs from it.

### 5. The check loads the card once

`openCard()` loads `/settings#litres-dev` once and waits up to 20 seconds for the card to show the fake's address, the longer of its two waits today. Then it fails, naming what the card shows. The comment about the simulator mishandling requests goes.

Ten runs in a row are the bar. At 4 passes in 9, the rate at the same pins before the patch, ten passes in a row by chance have a probability of about 0.03%. If a run fails, its log and screenshots show the cause. The cause gets fixed and the count starts again. The check gets no retry.

### 6. The developer docs

- "Running in the simulator" lists the patch among the setup's fixes: the simulator runs each web request's handler on the firmware's main loop, as the device does. The two paragraphs on the web server mishandling the page's first requests and losing a request's fields go.
- "Re-checking against newer firmware" says the setup stops if one of its patches no longer applies. Once a simulator commit has the fix, the next step is to move `SIMULATOR_COMMIT` to it and drop `main-loop-handlers.patch` from `PATCH_FILES`. Part 2 adds the PR's link.

### 7. The reproduction

The report needs a failure that crosspoint-simulator's maintainers can see without this plugin. The smoke test already starts the firmware's web manager headless, with `fs_/books/` on its card, and puts a file there over WebDAV. A new step requests `/api/files?path=/books` many times and checks that each answer lists that file. If an answer lists the root folder instead, the request lost its `path`.

The step's count is chosen from measurements: high enough that the simulator without the fix fails it in nearly every run, low enough that the step takes seconds. The measurements are made at the firmware pin, `83f9cc0`. They are repeated at crosspoint-reader `develop`'s head on the day of filing, since that is what the simulator's maintainers build. If `develop` no longer builds with simulator `main`, the report says so and uses the pin.

If that endpoint doesn't fail often enough, another request with fields that the web manager answers from takes its place. The report states whichever one is used, with its numbers.

### 8. The upstream drafts

- The issue is drafted in `upstream/issue.md` in this change's folder, under Symptom, Root cause, Scope and Fix. Symptom: the web manager's requests lose their query or form fields, now and then, and the simulator can crash in `releaseRequestArguments()`. Root cause: the three collisions above. Scope: every build of current firmware against the shim, since `097f44e`. Fix: the approach in §1, and the PR's link once it is open. It gives the reproduction steps, the commits and the numbers.
- The PR is a branch on upstream `main` with two commits:
  1. `fix: run web handlers on the firmware's main loop`: `src/WebServer.cpp`, byte for byte the patch in `dev/simulator/`.
  2. `test: catch lost request fields in the web manager smoke test`: the step from §7, and one line in `CLAUDE.md`'s design notes saying that handlers run in `handleClient()`, on the main loop.
- The PR body is drafted in `upstream/pull-request.md`. It covers what changes and why, `Fixes #<issue>`, and how it was tested: the smoke test before and after, the simulator build, and this repository's ten runs of its check.
- The drafts stay in the change's folder and are archived with it, as a record of what was sent.
- **Who posts.** The repository owner reviews both drafts and the branch first. Only after their approval does anything happen on GitHub under their account: the fork, the push, then the issue, then the PR. The issue goes first, so that the report stands even if the PR is reworked.

## Risks / Trade-offs

- [A request waits while the main loop is busy, or while it doesn't call `handleClient()`] → The device behaves the same way. The worker waits without a timeout, and `stop()` wakes it.
- [Handlers get the body only once all of it has arrived] → An upload that the reader cancels mid-way isn't cut short in the simulator, as it isn't today. The order of events is unchanged, and the smoke test's WebDAV PUT and GET cover it.
- [A deadlock between the two threads] → The worker waits only on the main loop. The main loop never waits on the worker, except in `stop()`, which wakes it first.
- [Crosspoint-simulator's maintainers prefer another fix, or ask for changes] → The patch stays until a simulator commit has a fix. Whatever lands, the change that moves the pin runs the check ten times again before it drops the patch.
- [A later simulator commit changes `src/WebServer.cpp`] → The setup stops, naming the patch, as "Re-checking against newer firmware" describes.
- [Without the reload, a failure that isn't the race shows] → It is found and fixed, not retried. The note on key presses coming too early on a slow machine stays in the docs.
- [Posting in public from the owner's account] → Drafts are reviewed first, and nothing is posted before the owner approves.

## Migration Plan

The next `npm run simulator:setup` applies the new patch to the cached checkout and rebuilds. Taking the patch out of `PATCH_FILES` leaves it applied in the cache, since the setup doesn't undo patches. To roll back, discard the edit in the cache's `simulator/src/WebServer.cpp`, or delete the cache, and run the setup again.

## Open Questions

- Which request the smoke test step uses, and its count. Both are settled by the measurements in §7.
- Whether crosspoint-reader `develop`'s head builds with simulator `main` on the day of filing.
