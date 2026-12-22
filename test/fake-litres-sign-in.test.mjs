import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { DEVICE_CODE_GRANT, PLUGIN_CLIENT_ID } from '../dev/fake-litres/routes/oauth.mjs';
import { createFakeLitres } from '../dev/fake-litres/server.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// The device-code example in docs/development.md ("Fake Litres API") runs as
// one of these tests, with its relative imports pointed at the repository.
const docs = readFileSync(new URL('../docs/development.md', import.meta.url), 'utf8');
const example = /A test that signs in with a device code.*\n\n```js\n([\s\S]*?)```/.exec(docs);
assert.ok(example, 'docs/development.md should hold the device-code example');
await import('data:text/javascript;base64,' + Buffer.from(
  example[1].replaceAll("'../dev/", `'${new URL('../dev/', import.meta.url).href}`),
).toString('base64'));

async function withFake(fn, options) {
  const fake = createFakeLitres(options);
  await fake.listen(0);
  try {
    await fn(fake);
  } finally {
    await fake.close();
  }
}

async function reply(res) {
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, body: text ? JSON.parse(text) : undefined };
}

// A form-encoded POST, as the reader and the plugin send it.
async function postForm(fake, path, fields, headers = {}) {
  return reply(await fetch(fake.baseUrl + path, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
    body: new URLSearchParams(fields).toString(),
  }));
}

const authorize = (fake, clientId = PLUGIN_CLIENT_ID) => postForm(fake, '/oauth/authorize-device', { client_id: clientId });

const poll = (fake, deviceCode, clientId = PLUGIN_CLIENT_ID) =>
  postForm(fake, '/oauth/token', { grant_type: DEVICE_CODE_GRANT, device_code: deviceCode, client_id: clientId });

// A device code that is ready to poll.
async function newCode(fake, clientId) {
  const res = await authorize(fake, clientId);
  assert.equal(res.status, 200, res.text);
  return res.body.payload.data;
}

// --- Clients -----------------------------------------------------------------

test('the client_id in the plugin\'s config.json may use the device-code grant by default', async () => {
  await withFake(async (fake) => {
    const config = JSON.parse(readFileSync(new URL('../litres.crosspoint-plugin/config.json', import.meta.url), 'utf8'));
    assert.equal(PLUGIN_CLIENT_ID, config.client_id);
    assert.equal((await authorize(fake, config.client_id)).status, 200);
  });
});

test('an unknown client gets 401 InvalidClientIdError', async () => {
  await withFake(async (fake) => {
    const res = await authorize(fake, '1');
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, { status: 401, error: { type: 'InvalidClientIdError', detail: 'Invalid client id: 1' } });
  });
});

test('a client without the device-code grant gets 400 UnauthorizedClientAPIError', async () => {
  await withFake(async (fake) => {
    // `clients` replaces the default set, the plugin's client included.
    assert.equal((await authorize(fake, PLUGIN_CLIENT_ID)).status, 401);
    const res = await authorize(fake, '7');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.type, 'UnauthorizedClientAPIError');
    assert.deepEqual(Object.keys(res.body.error).sort(), ['detail', 'type']);
  }, { clients: { 7: ['authorization_code'] } });
});

// --- Device authorization ----------------------------------------------------------

test('POST /oauth/authorize-device returns a device code, a user code and the links', async () => {
  await withFake(async (fake) => {
    const res = await authorize(fake);
    assert.equal(res.status, 200);
    assert.equal(res.body.error, null);
    const data = res.body.payload.data;
    assert.deepEqual(Object.keys(data).sort(),
      ['device_code', 'expires_in', 'interval', 'user_code', 'verification_uri', 'verification_uri_complete']);
    assert.match(data.device_code, UUID);
    assert.match(data.user_code, /^[A-Z2-9]{6}$/);
    assert.doesNotMatch(data.user_code, /[GILO]/);
    assert.equal(data.verification_uri, `http://127.0.0.1:${fake.port}/connect`);
    assert.equal(data.verification_uri_complete, data.verification_uri + '?code=' + data.user_code);
    assert.equal(data.expires_in, 900);
    assert.equal(data.interval, 5);

    const other = await newCode(fake);
    assert.notEqual(other.device_code, data.device_code);
    assert.notEqual(other.user_code, data.user_code);
  });
});

test('the links point at the address the request came in on', async () => {
  await withFake(async (fake) => {
    // A reader on the LAN reaches the fake by its LAN address, not loopback.
    const res = await new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1',
        port: fake.port,
        method: 'POST',
        path: '/foundation/api/oauth/authorize-device',
        headers: { host: '192.168.1.20:8787', 'content-type': 'application/x-www-form-urlencoded' },
      }, (r) => {
        let body = '';
        r.on('data', (chunk) => (body += chunk));
        r.on('end', () => resolve(JSON.parse(body)));
      });
      req.on('error', reject);
      req.end('client_id=' + PLUGIN_CLIENT_ID);
    });
    const data = res.payload.data;
    assert.equal(data.verification_uri, 'http://192.168.1.20:8787/connect');
    assert.equal(data.verification_uri_complete, 'http://192.168.1.20:8787/connect?code=' + data.user_code);
  });
});

test('the interval and lifetime can be shortened for tests', async () => {
  await withFake(async (fake) => {
    const data = await newCode(fake);
    assert.equal(data.interval, 0.05);
    assert.equal(data.expires_in, 2);
  }, { deviceInterval: 0.05, deviceLifetime: 2 });
});

test('a body that is not form-encoded has no fields, as in production', async () => {
  await withFake(async (fake) => {
    const res = await reply(await fetch(fake.baseUrl + '/oauth/authorize-device', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'client_id=' + PLUGIN_CLIENT_ID,
    }));
    assert.equal(res.status, 422);
    assert.equal(res.body.error.type, 'ParamValidationError');
    assert.deepEqual(res.body.error.error_descriptions, [{ loc: ['body', 'client_id'], msg: 'Field required', type: 'missing' }]);
  });
});

// --- Token polls ----------------------------------------------------------------------

test('a code nobody has approved yet is pending', async () => {
  await withFake(async (fake) => {
    const { device_code: code } = await newCode(fake);
    const res = await poll(fake, code);
    assert.equal(res.status, 403);
    assert.deepEqual(res.body, { status: 403, error: { type: 'AuthorizationPendingError', detail: 'Waiting for the user to approve the code' } });
  });
});

test('an approved code returns a new session that the user endpoints accept', async () => {
  await withFake(async (fake) => {
    const data = await newCode(fake);
    fake.oauth.approve(data.user_code);
    const res = await poll(fake, data.device_code);
    assert.equal(res.status, 200);
    const token = res.body.payload.data;
    assert.deepEqual(Object.keys(token).sort(), ['access_token', 'expires_in', 'refresh_token', 'scope', 'sid', 'token_type']);
    assert.equal(typeof token.access_token, 'string');
    assert.equal(token.token_type, 'bearer');
    assert.equal(token.expires_in, 24 * 60 * 60);
    // As production for the plugin's client, which has refresh tokens off.
    assert.equal(token.refresh_token, null);
    assert.deepEqual(token.scope, []);
    assert.match(token.sid, /^[0-9a-f]{32}$/);
    assert.notEqual(token.sid, fake.seededSession);

    const me = await reply(await fetch(fake.baseUrl + '/users/me', { headers: { 'Session-Id': token.sid } }));
    assert.equal(me.status, 200);
    assert.equal(me.body.payload.data.id, fake.state.user.id);

    // The code stays usable until it expires; each poll gets a new session.
    const again = await poll(fake, data.device_code);
    assert.equal(again.status, 200);
    assert.notEqual(again.body.payload.data.sid, token.sid);
  }, { deviceInterval: 0 });
});

test('a denied code gets 403 AccessDeniedError', async () => {
  await withFake(async (fake) => {
    const data = await newCode(fake);
    fake.oauth.deny(data.user_code);
    const res = await poll(fake, data.device_code);
    assert.equal(res.status, 403);
    assert.equal(res.body.error.type, 'AccessDeniedError');
    assert.deepEqual(Object.keys(res.body.error).sort(), ['detail', 'type']);
  });
});

test('an expired code gets 403 ExpiredTokenError, even once approved', async () => {
  await withFake(async (fake) => {
    const pending = await newCode(fake);
    const approved = await newCode(fake);
    fake.oauth.approve(approved.user_code);
    await sleep(80);
    for (const data of [pending, approved]) {
      const res = await poll(fake, data.device_code);
      assert.equal(res.status, 403);
      assert.equal(res.body.error.type, 'ExpiredTokenError');
    }
  }, { deviceLifetime: 0.05 });
});

test('an unknown device code, or one issued to another client, gets 400 InvalidAuthCodeError', async () => {
  await withFake(async (fake) => {
    const unknown = await poll(fake, '00000000-0000-4000-8000-000000000000');
    assert.equal(unknown.status, 400);
    assert.deepEqual(unknown.body, { status: 400, error: { type: 'InvalidAuthCodeError', detail: 'Invalid device code' } });

    const data = await newCode(fake);
    fake.oauth.approve(data.user_code);
    const foreign = await poll(fake, data.device_code, '42');
    assert.equal(foreign.status, 400);
    assert.equal(foreign.body.error.type, 'InvalidAuthCodeError');
  }, { clients: { [PLUGIN_CLIENT_ID]: [DEVICE_CODE_GRANT], 42: [DEVICE_CODE_GRANT] } });
});

test('a poll from an unknown client gets 401 InvalidClientIdError', async () => {
  await withFake(async (fake) => {
    const data = await newCode(fake);
    const res = await poll(fake, data.device_code, '1');
    assert.equal(res.status, 401);
    assert.equal(res.body.error.type, 'InvalidClientIdError');
  });
});

// --- Poll rate limit ---------------------------------------------------------------------

test('a second poll within the interval gets 429 TooManyRequests with Retry-After', async () => {
  await withFake(async (fake) => {
    const { device_code: code } = await newCode(fake);
    assert.equal((await poll(fake, code)).status, 403);
    const res = await poll(fake, code);
    assert.equal(res.status, 429);
    assert.equal(res.headers.get('retry-after'), '5');
    assert.deepEqual(res.body, { status: 429, error: { type: 'TooManyRequests', title: 'Too many requests', detail: '' } });
  });
});

test('polls are let through again once the interval has passed', async () => {
  await withFake(async (fake) => {
    const { device_code: code } = await newCode(fake);
    assert.equal((await poll(fake, code)).status, 403);
    const early = await poll(fake, code);
    assert.equal(early.status, 429);
    assert.equal(early.headers.get('retry-after'), '1');
    await sleep(120);
    assert.equal((await poll(fake, code)).status, 403);
  }, { deviceInterval: 0.1 });
});

// --- Test controls --------------------------------------------------------------------

test('a test approves the displayed user code and the next poll gets a session', async () => {
  await withFake(async (fake) => {
    const data = await newCode(fake);
    assert.equal((await poll(fake, data.device_code)).body.error.type, 'AuthorizationPendingError');
    const other = fake.sessions.issue({ ...fake.state.user, id: 1 });
    fake.oauth.approve(data.user_code, fake.sessions.lookup(other));
    const res = await poll(fake, data.device_code);
    assert.equal(res.status, 200);
    assert.equal(fake.sessions.lookup(res.body.payload.data.sid).id, 1);
  }, { deviceInterval: 0 });
});

test('the controls refuse codes that are unknown or already decided', async () => {
  await withFake(async (fake) => {
    assert.throws(() => fake.oauth.approve('AAAAAA'), /no pending device code/);
    const data = await newCode(fake);
    fake.oauth.deny(data.user_code);
    assert.throws(() => fake.oauth.approve(data.user_code), /no pending device code/);
  });
});

test('pending() lists the codes awaiting approval, newest last', async () => {
  await withFake(async (fake) => {
    assert.deepEqual(fake.oauth.pending(), []);
    const [a, b, c] = [await newCode(fake), await newCode(fake), await newCode(fake)];
    assert.deepEqual(fake.oauth.pending().map((p) => p.userCode), [a.user_code, b.user_code, c.user_code]);
    assert.ok(fake.oauth.pending().every((p) => p.expiresAt > Date.now()));
    fake.oauth.approve(a.user_code);
    fake.oauth.deny(b.user_code);
    assert.deepEqual(fake.oauth.pending().map((p) => p.userCode), [c.user_code]);
    await sleep(350);
    assert.deepEqual(fake.oauth.pending(), []);
  }, { deviceLifetime: 0.3 });
});

// --- Approval page ----------------------------------------------------------------------

const pageUrl = (fake, query = '') => new URL('/connect' + query, fake.baseUrl).href;

// The page is HTML, not the JSON envelope.
async function page(res) {
  return { status: res.status, type: res.headers.get('content-type'), html: await res.text() };
}

async function submitPage(fake, fields) {
  return page(await fetch(pageUrl(fake), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  }));
}

test('the approval page is served outside the base path and pre-fills the code', async () => {
  await withFake(async (fake) => {
    const data = await newCode(fake);
    const res = await page(await fetch(data.verification_uri_complete));
    assert.equal(res.status, 200);
    assert.equal(res.type, 'text/html; charset=utf-8');
    assert.match(res.html, new RegExp(`<input name="code" value="${data.user_code}"`));
    assert.match(res.html, /<form method="post" action="\/connect">/);
    assert.match(res.html, /value="approve"/);
    assert.match(res.html, /value="deny"/);
  });
});

test('the approval page escapes the echoed code', async () => {
  await withFake(async (fake) => {
    const res = await page(await fetch(pageUrl(fake, '?code=' + encodeURIComponent('"><script>alert(1)</script>'))));
    assert.doesNotMatch(res.html, /<script>/);
    assert.match(res.html, /value="&#34;&#62;&#60;script&#62;alert\(1\)&#60;\/script&#62;"/);
  });
});

test('approving on the page signs the device in as the seeded user', async () => {
  await withFake(async (fake) => {
    const data = await newCode(fake);
    // Typed in lower case on a phone keyboard.
    const res = await submitPage(fake, { code: data.user_code.toLowerCase(), action: 'approve' });
    assert.match(res.html, /Approved/);
    const token = await poll(fake, data.device_code);
    assert.equal(token.status, 200);
    assert.equal(fake.sessions.lookup(token.body.payload.data.sid), fake.state.user);
  });
});

test('denying on the page denies the code', async () => {
  await withFake(async (fake) => {
    const data = await newCode(fake);
    assert.match((await submitPage(fake, { code: data.user_code, action: 'deny' })).html, /Denied/);
    assert.equal((await poll(fake, data.device_code)).body.error.type, 'AccessDeniedError');
  });
});

test('an unknown or expired code is invalid on the page and changes nothing', async () => {
  await withFake(async (fake) => {
    const unknown = await submitPage(fake, { code: 'ZZZZZZ', action: 'approve' });
    assert.match(unknown.html, /This code is invalid or has expired\./);

    const data = await newCode(fake);
    await sleep(80);
    const expired = await submitPage(fake, { code: data.user_code, action: 'approve' });
    assert.match(expired.html, /This code is invalid or has expired\./);
    assert.equal((await poll(fake, data.device_code)).body.error.type, 'ExpiredTokenError');
  }, { deviceLifetime: 0.05 });
});

test('other paths outside the base path still get a bare 404', async () => {
  await withFake(async (fake) => {
    for (const [method, path] of [['GET', '/'], ['GET', '/connect/x'], ['GET', '/connectx'], ['PUT', '/connect']]) {
      const res = await fetch(new URL(path, fake.baseUrl), { method });
      assert.equal(res.status, 404, method + ' ' + path);
      assert.equal(await res.text(), '');
    }
  });
});

// --- Sign-out ------------------------------------------------------------------------

const logout = async (fake, headers = {}) =>
  reply(await fetch(fake.baseUrl + '/auth/logout', { method: 'POST', headers }));

const me = async (fake, sid) => reply(await fetch(fake.baseUrl + '/users/me', { headers: { 'Session-Id': sid } }));

test('POST /auth/logout ends the session and returns a new anonymous session id', async () => {
  await withFake(async (fake) => {
    const sid = fake.sessions.issue(fake.state.user);
    assert.equal((await me(fake, sid)).status, 200);
    const res = await logout(fake, { 'Session-Id': sid });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body.payload.data), ['sid']);
    const anonymous = res.body.payload.data.sid;
    assert.match(anonymous, /^[0-9a-f]{32}$/);
    assert.notEqual(anonymous, sid);

    const revoked = await me(fake, sid);
    assert.equal(revoked.status, 403);
    assert.equal(revoked.body.error.type, 'PermissionMissing');
    // The anonymous session has no user behind it.
    assert.equal((await me(fake, anonymous)).status, 403);
    // Other sessions stay signed in.
    assert.equal((await me(fake, fake.seededSession)).status, 200);
  });
});

test('POST /auth/logout without a valid session gets 403 PermissionMissing', async () => {
  await withFake(async (fake) => {
    for (const headers of [{}, { 'Session-Id': '0123456789abcdef0123456789abcdef' }]) {
      const res = await logout(fake, headers);
      assert.equal(res.status, 403);
      assert.deepEqual(res.body, { status: 403, error: { type: 'PermissionMissing', title: 'Permission required for this endpoint is missing' } });
    }
  });
});
