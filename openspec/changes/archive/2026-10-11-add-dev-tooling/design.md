# Design

## Context

- The repository has no code yet: only OpenSpec planning and the copied `create-plugin` skill. See proposal.md for why tooling comes first.
- The plugin will run in two places, both defined by the CrossPoint firmware. Commit `26ccbe2` of `crosspoint-reader/crosspoint-reader` is the reference for this design.
  - `plugin.js` runs in the browser, on the device's web UI. It reaches the network only through the device API: `relay` (it throws when a response exceeds 32 KB and never follows redirects), `fetchToSd` (2 MB segments; follows up to 5 redirects, sending the plugin's headers only while a hop stays on the starting origin) and `writeFile`.
  - `device.json` is interpreted on the reader. It uses string templates (`{token}`, `{cfg.KEY}`, `{page}`, `{limit}`, item fields), dotted JSON paths, at most 16 rows per page, and one extra API call to resolve a download URL. Mistakes show up as empty lists or generic errors on the device, with details only on the serial log.
- Facts about the Litres API in this design were observed against production:
  - the `Session-Id` header;
  - the `{status, error, payload}` envelope, with error bodies that carry no `payload` key;
  - `403 PermissionMissing` for both a missing and an unknown session;
  - a bare `404` for unknown routes;
  - `GET /users/me` being available only with a session.
- Production is the only Litres environment this project can reach, and the repository will be public.

## Goals / Non-Goals

**Goals:**

- One tool set that every later change extends: endpoints in the fake, tests in the harness, requests in the contract check.
- `npm test` runs offline, quickly, with Node only.
- A developer can run the fake on their LAN and point a real reader at it.

**Non-Goals:**

- A general Litres API emulator. The fake covers only what the plugin calls.
- A CrossPoint firmware emulator. The harness and the checker model only the device API and the `device.json` behaviour the plugin relies on.
- CI configuration. `npm test` is ready for it, but setting up CI is left for later.
- Product endpoints beyond `GET /users/me`.

## Decisions

### 1. Node built-ins only, as ES modules

`package.json` declares `"type": "module"`, `engines.node >= 22`, and three scripts: `test` (`node --test`), `fake` (LAN mode) and `contract-check`. There are no dependencies. This matches the sd-plugins repository, which runs `node --test test/*.test.mjs`, and keeps the supply-chain surface of a public repo at zero.

Alternatives considered: Express or a mocking library for the fake, and Vitest or Jest for tests. They're more convenient, but they add dependencies and drift from the conventions of the repository this plugin sits next to.

### 2. Layout

```
package.json
litres/manifest.json          the plugin folder; later changes add device.json and plugin.js
dev/fake-litres/              fake API: server, envelopes, sessions, routes/<area>.mjs, fixtures, CLI
dev/contract-check/           shape extraction and diff, session file loading, request registry, CLI
test/harness/                 plugin.js sandbox with device API emulation; device.json checker
test/*.test.mjs               tests
docs/development.md           running the tests, the fake on a LAN, and the contract check
```

Each later change adds its endpoints as its own route module, so changes don't collide in one file.

### 3. Fake server

- `createFakeLitres({ seed })` returns an object with `listen(port, host)`, `close()`, `baseUrl`, the session store, the request log and the seeded state. `listen(0)` picks a free port. Tests call it directly, and the CLI wraps it.
- A small router on `node:http` maps method and path pattern to a handler. A handler returns data or throws a typed API error. One place renders both envelopes, so their shapes can't diverge between endpoints. Unknown routes get a bare `404` with no body.
- Session gate: an endpoint that needs a user declares it. The router checks `Session-Id` against the session store before the handler runs and answers `403 PermissionMissing` otherwise. Production answers missing and unknown sessions identically, so the fake doesn't distinguish them either.
- Session ids are 32 lowercase hex characters. The seeded user's id is derived from the seed; other ids are random. Tests can revoke sessions.
- Seeded data comes from a small deterministic PRNG, never `Math.random()`, so the same seed always gives the same data.
- The request log keeps `{method, path, query, headers}` for each request. Tests read and clear it.
- `GET /users/me` returns an invented profile. Its keys and value types follow production's response, and the contract check keeps them aligned.

Alternative considered: recording production responses and replaying them. Rejected because recordings carry a real account's personal data, which must never enter a public repository.

### 4. LAN mode

`npm run fake -- --port 8787` listens on `0.0.0.0`. It prints `http://<address>:8787/foundation/api` for every non-internal IPv4 interface, plus the seeded user's session id. Plain HTTP is enough: the reader picks the transport from the URL scheme, and it doesn't verify certificates for plugin traffic anyway. Pages that later changes need, such as a device-code approval page, are served by the same process.

### 5. `plugin.js` harness with a device API emulation

- `plugin.js` is loaded into a `node:vm` context that exposes `CrossPoint.registerPlugin`, the usual globals, and a fake `document` that fails the test on any unexpected `getElementById`. This is the sd-plugins pattern.
- The `api` object emulates the firmware's plugin host at the pinned commit:
  - `relay(method, url, headers, body)` makes a real HTTP request (normally to the in-process fake). It doesn't follow redirects, and resolves to `{status, headers: [[name, value], ...], body}`. When the response exceeds 32 KB it throws an `Error` whose `status` is 502, as the device does.
  - `fetchToSd(url, dest, headers)` downloads into an in-memory SD card in 2 MB segments and resolves to `{status, bytes, complete, total}`. Like the device, it follows up to 5 redirects and sends the plugin's headers only while a hop stays on the starting URL's scheme, host and port. (The upstream `create-plugin` reference says it doesn't follow redirects; the firmware at the pinned commit does.)
  - `writeFile(path, base64)` writes to the same in-memory SD card.
  - `dir`, `name` and `pluginFile()` behave as on the device.
- The sandbox's `fetch` serves the device's same-origin endpoints (`/download?path=…`, `/api/files`) from the in-memory SD card, so plugin code that reads its own files runs unchanged.

Alternative considered: stubbing each call in each test, as sd-plugins does. That remains possible for narrow unit tests. The default runs real HTTP against the fake, so tests also catch mistakes in envelopes and headers.

### 6. `device.json` checker modelled on the firmware

- **Substitutions.** It applies the firmware's substitutions in the firmware's order:
  - `{token}`, and `{cfg.KEY}` only for keys present in the config file;
  - `{page}` (1-based), and `{limit}` as `page_size + 1`;
  - `{query}` and `{query_raw}`;
  - the item fields `{id}`, `{title}`, `{author}` and `{url}`;
  - `{device_code}` in the poll request, and `{md5}` and `{dest}` in the sidecar.
- **Parsing rules.** It resolves dotted paths, where numeric segments index arrays. It clamps `page_size` to 1–16, drops items without a title, and treats the one extra row as the "next page exists" signal.
- **Errors it reports.** A placeholder still present after rendering (the firmware would send it literally), a manifest over 8 KB, a token file over 2 KB, an auth or download-hop response over 48 KB, a browse response over 1 MB, and a JSON path that resolves to nothing in a fake response.
- **Driving the requests.** It runs the manifest's requests against the fake API: the auth request and poll, browsing and each list, and the download hop. A test can then assert what the reader would show and which file it would fetch.
- **Firmware pin.** The firmware commit is recorded in the code. Re-checking against newer firmware is a manual step.

Alternative considered: testing manifests only on hardware. Rejected as the main loop, because it's slow and failures are silent without a serial console. A real reader stays the final check.

### 7. Contract check

- **Registry.** Each checked request is registered with a name, method and path, and two flags: whether it needs a session and whether it has side effects. This change registers two side-effect-free requests: `GET /users/me` without a session and with one.
- **Comparison.** For each request, the check sends it to the target (production by default) and to an in-process fake. It then reduces each response to its HTTP status plus key paths with value types; arrays are collapsed to `[]` with their element shapes merged. The two results are diffed by the rules in the spec.
- **Session file.** The default is `~/.config/litres-sd-plugins/sid`, overridable with `--sid-file` or `LITRES_SID_FILE`. The check reads it only when a selected request needs a session. It refuses the file if its resolved path is inside the repository, or if its mode grants any group or other access.
- **Output.** A table of request names, statuses, verdicts, and key paths with types. Response headers never reach the output, since they can carry session data.
- **Guards.** The check refuses to start when `CI` is set, and it is not part of `npm test`.
- **Its own test.** The check is run against a second fake instance standing in for production, seeded with known values. The test asserts that none of those values, and not the session id, appear in the output.

### 8. Keeping the public repository clean

Fixtures contain only invented data: placeholder people and, for book data in later changes, public-domain titles. The developer's session file lives outside the repository, and the check refuses paths inside it. Planning documents and docs describe API behaviour as observed in production.

## Risks / Trade-offs

- [The fake drifts from production] → The contract check compares shapes, and each later change registers its endpoints there. Requests with side effects, such as file links, are checked only on explicit request, so drift there can go unnoticed longer.
- [The harness and the checker drift from the firmware] → Both cite the pinned firmware commit. A test on a real reader against the fake in LAN mode stays part of each change's verification.
- [A shape check can't see a change in meaning] → A field that keeps its type but changes meaning goes unnoticed. Accepted; testing on a real reader and real use catch these.
- [Production responses vary by account] → Fields that are null for one user and filled for another are treated as compatible, and extra production keys are informational only.
- [Mishandling the session file] → Permissive modes and paths inside the repository are refused, and the output redaction is covered by a test.
- [Rate limits or account flags from production calls] → The check sends a handful of requests per run, and only when started by hand.

## Open Questions

- The `author` value in `litres/manifest.json`: GitHub handle or full name. This change uses the GitHub handle `georborodin`; `prepare-release` can change it.
