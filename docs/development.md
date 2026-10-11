# Development

Everything here runs on Node 22 or newer with no packages to install.

```bash
npm test
```

runs every test under `test/`. The tests run offline: they start the fake Litres API
in-process and never contact Litres.

## Fake Litres API

`dev/fake-litres/` is a small stand-in for the parts of the Litres API the plugin uses.
It serves the same paths as production under `/foundation/api`, uses the same response
envelope (`status`, `payload`, `error`) and the same error format, and identifies the
user from the `Session-Id` header. Everything it serves is invented test data.

### In tests

```js
import { createFakeLitres } from '../dev/fake-litres/server.mjs';

const fake = createFakeLitres({ seed: 'my-test' });
const baseUrl = await fake.listen(0);   // a free port; http://127.0.0.1:<port>/foundation/api
// ... call baseUrl + '/users/me' with { 'Session-Id': fake.seededSession } ...
await fake.close();
```

The object also exposes:

- `seededSession`: the seeded user's session id. The same seed always gives the same id
  and the same data.
- `sessions`: `issue(user)` for another session, `revoke(id)` to end one.
- `requests` and `clearRequests()`: the request log, one `{method, path, query, headers}`
  entry per request (header names are lowercase, so read `headers['session-id']`).
- `router.add(method, path, handler, { session })`: a test-only endpoint.

### On a real reader (LAN mode)

```bash
npm run fake -- --port 8787
```

It listens on every network interface and prints a base URL for each LAN address, plus
the seeded session id:

```
Fake Litres API (seed "litres-sd-plugin")
  http://192.168.1.20:8787/foundation/api
Seeded session id: 472c72de7712ef198c6e7672ff318f3d
```

Point the plugin at one of the printed base URLs and use the session id as its token.
The reader and the computer must be on the same network, and the computer's firewall
must allow incoming connections on the port. Plain HTTP is fine: the reader picks the
transport from the URL scheme.

`--seed <text>` changes the seeded data and session id. To check the fake from another
machine:

```bash
curl -H 'Session-Id: <seeded session id>' http://<address>:8787/foundation/api/users/me
```

## Testing plugin.js

`test/harness/` runs `plugin.js` the way the reader's web UI does, modelled on the
firmware at the commit pinned in `test/harness/firmware.mjs`:

- `loadPlugin(file, options)` runs the file in its own `node:vm` context with
  `CrossPoint.registerPlugin`, the usual browser globals and a fake `document`.
- The fake document knows only the element ids you list in `ids`. Any other
  `getElementById` fails the test, so list every id the code path touches.
- `api` emulates the device API with real HTTP, normally against the in-process fake:
  - `relay` doesn't follow redirects, returns headers as `[name, value]` pairs with
    lowercase names, and throws an `Error` with `status` 502 when the body exceeds
    32 KB.
  - `fetchToSd` writes to an in-memory SD card in 2 MB segments (using `Range`). It
    follows up to 5 redirects and drops the plugin's headers once a hop leaves the
    starting origin.
  - `writeFile` writes to the same SD card. `name`, `dir` and `pluginFile()` behave as
    on the device. `crypto` isn't emulated.
  - Both network calls refuse hosts other than loopback, so tests stay offline. Pass
    `device: { allowHosts: ['example.org'] }` to allow one.
- The sandbox's `fetch` answers the device's own endpoints from the SD card:
  `/download?path=…`, `/api/files?path=…`, and `/plugin?name=…&file=…` when you pass
  `pluginRoot`. Any other URL fails the test unless you pass a `fetch` fallback.

A test that renders a plugin and checks what it sent to the fake:

```js
import assert from 'node:assert/strict';
import test from 'node:test';

import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import { loadPlugin } from './harness/sandbox.mjs';
import { createSdCard } from './harness/sdcard.mjs';

test('the plugin shows who is signed in', async () => {
  const fake = createFakeLitres();
  await fake.listen(0);
  try {
    const plugin = await loadPlugin('test/fixtures/plugins/whoami/plugin.js', {
      ids: ['who'],
      device: { sd: createSdCard({ '/.crosspoint/litres.json': JSON.stringify({ api: fake.baseUrl, sid: fake.seededSession }) }) },
    });
    await plugin.render();
    assert.match(plugin.document.elements.who.textContent, new RegExp(fake.state.user.first_name));
    assert.equal(fake.requests[0].headers['session-id'], fake.seededSession);
  } finally {
    await fake.close();
  }
});
```

Here `whoami` is a fixture that reads its config from the SD card, calls `GET /users/me`
through `api.relay`, and writes the name into `#who`.
