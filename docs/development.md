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
