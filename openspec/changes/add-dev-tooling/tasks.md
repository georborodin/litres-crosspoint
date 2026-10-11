# Tasks

## 1. Project setup

- [x] 1.1 Add `package.json` with `"type": "module"`, `engines.node >= 22`, the scripts `test` (`node --test`), `fake` and `contract-check`, and no dependencies; verify `npm test` runs without errors on a fresh checkout.
- [x] 1.2 Add `litres/manifest.json` (title, `settings` mount, one-line description, author `georborodin`, version `0.1.0`) and a test for the sd-plugins manifest contract (non-empty title, valid mount, `MAJOR.MINOR.PATCH` version); verify with `npm test`.

## 2. Fake Litres API core

- [x] 2.1 Implement the router with one place rendering the success envelope and the error envelope (no `payload` key), and a bare `404` with no body for unknown routes; verify with tests for both envelopes and for an unknown path.
- [x] 2.2 Implement `createFakeLitres({ seed })` with `listen(port, host)` and `close()`, serving under `/foundation/api`; verify that a test starts it on port 0, calls it, closes it, and the test process exits without hanging.
- [x] 2.3 Implement the session store and gate: 32-character lowercase hex ids, the seeded user's id derived from the seed, revocation, and `403 PermissionMissing` with production's title for a missing, unknown or revoked session; verify with a test for each case and for a valid session.
- [x] 2.4 Implement the deterministic PRNG, the seeded state and `GET /users/me` returning an invented profile with a provisional field set (task 5.6 aligns it with production); verify tests for the signed-in and signed-out cases, and that two instances with the same seed serve identical data and the same seeded session id.
- [x] 2.5 Implement the request log with method, path, query and headers, plus a way for tests to clear it; verify a test that reads a request's `Session-Id` from the log.
- [x] 2.6 Implement LAN mode (`npm run fake -- --port <n>`): listen on `0.0.0.0` and print a base URL for each non-internal IPv4 interface plus the seeded session id; verify by calling `GET /users/me` with that session from another device or process on the network.
- [x] 2.7 Write the "Fake Litres API" section of `docs/development.md` (starting it, LAN mode, the seeded session); verify the documented commands work as written.

## 3. `plugin.js` harness

- [x] 3.1 Implement the sandbox loader (a `node:vm` context with `CrossPoint.registerPlugin` and the usual globals) and the fake `document` that fails a test on an unexpected `getElementById`; verify with a fixture plugin that renders into its container.
- [x] 3.2 Implement the device API emulation: `relay` (real HTTP, no redirect following, headers as `[name, value]` pairs, throws an error with status 502 above 32 KB, refuses non-loopback hosts unless a test allows them), `fetchToSd` (in-memory SD card, 2 MB segments, up to 5 redirects with headers kept only on the starting origin), `writeFile`, `dir`, `name` and `pluginFile()`; verify each behaviour with a test against the fake, including a redirect `relay` doesn't follow, a cross-origin redirect `fetchToSd` follows without the headers, and an oversized relay response.
- [x] 3.3 Serve `/download?path=` and `/api/files` from the in-memory SD card through the sandbox's `fetch`; verify that a fixture plugin writes a file with `writeFile` and reads it back.
- [x] 3.4 Write the "Testing plugin.js" section of `docs/development.md`; verify its example test passes.

## 4. `device.json` checker

- [x] 4.1 Implement template substitution in the firmware's order (`{token}`, `{cfg.KEY}` for keys present in the config, `{page}`, `{limit}`, `{query}`, `{query_raw}`, item fields, `{device_code}`, `{md5}`, `{dest}`) and report any placeholder left after rendering; verify with a test per variable and a test where a missing `{cfg.KEY}` stays literal and is reported.
- [x] 4.2 Implement dotted-path resolution with numeric array indexes, and list parsing (page size clamped to 1–16, items without a title dropped, the extra row signalling a next page); verify with tests on fixture responses.
- [x] 4.3 Implement the size limits (manifest 8 KB, token file 2 KB, auth and download-hop responses 48 KB, browse responses 1 MB); verify with a test per limit.
- [x] 4.4 Implement running a manifest against the fake (auth request and poll, browse and each list, download hop, rendered and sanitized file name); verify with a fixture manifest that exercises each step.
- [x] 4.5 Record the pinned firmware commit in the checker, and write the "Checking device.json" section of `docs/development.md`, including how to re-verify against newer firmware; verify the section names the pinned commit.

## 5. Contract check

- [x] 5.1 Implement shape extraction (key paths with value types; arrays collapsed with merged element shapes) and the comparison rules (fake-only keys fail, type conflicts fail, null is compatible, production-only keys are informational, different statuses fail); verify with a unit test per rule.
- [x] 5.2 Implement session file loading: default `~/.config/litres-sd-plugins/sid`, `--sid-file` and `LITRES_SID_FILE` overrides, refusal of paths inside the repository and of group or other permissions, and reading only when a selected request needs a session; verify a test per case using temporary files.
- [x] 5.3 Implement the request registry with session and side-effect flags, and register `GET /users/me` without and with a session; verify that a default run sends only side-effect-free requests and that an explicitly named request with side effects is sent once.
- [x] 5.4 Implement the command: refusal when `CI` is set, a configurable target defaulting to production, an in-process fake, table output without values, and the exit status; verify with a test that runs it against a second fake holding known values and asserts that none of them or the session id appear in the output, and that `CI=1` exits non-zero without sending a request.
- [x] 5.5 Write the "Contract check" section of `docs/development.md` (creating the session file with `chmod 600`, what the check sends, what it never prints); verify the documented command runs with the fake as its target.
- [x] 5.6 Run the check against production with the developer's session and align the fake's `GET /users/me` fields until it passes; verify the check exits with status zero.

## 6. Integration

- [ ] 6.1 On a fresh clone without installing packages, run `npm test`; verify every test passes.
- [ ] 6.2 Start the fake in LAN mode and run the contract check with that LAN URL as its target; verify every registered request reports as matching.

## Workflow follow-up

- Commit each task group on the change's work branch with Conventional Commits, and merge into `main` when the change is complete.
- Archive the change after review; archiving creates the main specs for `fake-litres-api` and `contract-check`.
