// litres/device.json and litres/config.json, run through the device.json
// checker against the fake API the way the reader runs them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { PLACEHOLDER_CLIENT_ID } from '../dev/fake-litres/routes/oauth.mjs';
import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import { AUDIOBOOK, TEXT_BOOK } from '../dev/fake-litres/state.mjs';
import { createReader, parseManifest } from './harness/device-json.mjs';
import { MAX_MANIFEST_SIZE, MAX_TOKEN_FILE_SIZE } from './harness/firmware.mjs';
import { createSdCard } from './harness/sdcard.mjs';

const CONFIG = readFileSync(new URL('../litres/config.json', import.meta.url), 'utf8');
const MANIFEST = readFileSync(new URL('../litres/device.json', import.meta.url), 'utf8');
const PLUGIN_DIR = '/.crosspoint/plugins/litres';
const SESSION_FILE = '/.crosspoint/litres-session.json';

// The reader with the shipped device.json and config.json. The config points
// at production; `origins` sends those requests to the fake instead.
async function withReader(fn, options = {}) {
  const fake = createFakeLitres({ deviceInterval: 0, ...options });
  await fake.listen(0);
  const sd = createSdCard({ [PLUGIN_DIR + '/config.json']: CONFIG });
  const reader = createReader({
    manifest: MANIFEST,
    sd,
    pluginDir: PLUGIN_DIR,
    origins: { 'https://api.litres.ru': new URL(fake.baseUrl).origin },
  });
  try {
    await fn({ fake, sd, reader });
  } finally {
    await fake.close();
  }
}

const signedIn = (sd, sid) => sd.write(SESSION_FILE, JSON.stringify({ sid }));

// --- Settings ----------------------------------------------------------------

test('litres/config.json holds production\'s API and the placeholder client', () => {
  const config = JSON.parse(CONFIG);
  assert.deepEqual(Object.keys(config).sort(), ['api', 'client_id']);
  const api = new URL(config.api);
  assert.equal(api.protocol, 'https:');
  assert.equal(config.api, 'https://api.litres.ru/foundation/api');
  assert.equal(config.client_id, PLACEHOLDER_CLIENT_ID);
  // The reader reads config files of at most 2 KB.
  assert.ok(Buffer.byteLength(CONFIG) <= MAX_TOKEN_FILE_SIZE);
});

// --- Sign-in -----------------------------------------------------------------

test('the reader signs in with a device code and stores only the session id', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    assert.deepEqual(await reader.browse(), { state: 'signed-out' });

    const code = await reader.signIn();
    assert.match(code.userCode, /^[A-Z2-9]{6}$/);
    // The link and QR code open the approval page with the code filled in.
    assert.equal(code.verifyUrl, `http://${new URL(fake.baseUrl).host}/connect?code=${code.userCode}`);
    assert.equal(code.request.url, 'https://api.litres.ru/foundation/api/oauth/authorize-device');
    assert.equal(code.request.body, 'client_id=0');
    assert.deepEqual(code.request.headers, [['Content-Type', 'application/x-www-form-urlencoded']]);

    const pending = await reader.poll();
    assert.equal(pending.status, 403);
    assert.equal(pending.pending, 'AuthorizationPendingError');
    assert.equal(pending.request.url, 'https://api.litres.ru/foundation/api/oauth/token');
    assert.equal(pending.request.body,
      'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code&device_code=' + code.deviceCode + '&client_id=0');
    assert.equal(sd.exists(SESSION_FILE), false);

    fake.oauth.approve(code.userCode);
    const done = await reader.poll();
    assert.match(done.token, /^[0-9a-f]{32}$/);
    assert.equal(sd.readText(SESSION_FILE), JSON.stringify({ sid: done.token }));
    assert.equal(fake.sessions.lookup(done.token), fake.state.user);

    // Signed in, the reader opens straight to the list.
    assert.equal((await reader.browse()).state, 'browsing');
    assert.deepEqual(reader.issues, []);
  });
});

test('a poll the server rate-limits reads as pending', async () => {
  await withReader(async ({ reader }) => {
    await reader.signIn();
    assert.equal((await reader.poll()).pending, 'AuthorizationPendingError');
    const limited = await reader.poll();
    assert.equal(limited.status, 429);
    assert.equal(limited.pending, 'TooManyRequests');
    assert.deepEqual(reader.issues, []);
  }, { deviceInterval: 5 });
});

// Litres' error types aren't the RFC 8628 codes the firmware stops on, so the
// reader keeps polling until its own copy of the lifetime runs out
// (the backlog change end-sign-in-on-denial).
test('a denied or expired code keeps the reader polling', async () => {
  await withReader(async ({ fake, reader }) => {
    const code = await reader.signIn();
    fake.oauth.deny(code.userCode);
    assert.equal((await reader.poll()).pending, 'AccessDeniedError');
    await sleep(80);
    assert.equal((await reader.poll()).pending, 'ExpiredTokenError');
    assert.deepEqual(reader.issues, []);
  }, { deviceLifetime: 0.05 });
});

test('a server that refuses the client fails the sign-in', async () => {
  // Production refuses the placeholder client_id; a fake without it does too.
  await withReader(async ({ sd, reader }) => {
    const res = await reader.signIn();
    assert.equal(res.error, 'sign-in failed');
    assert.equal(res.status, 401);
    assert.equal(sd.exists(SESSION_FILE), false);
  }, { clients: {} });
});

// --- The book list ---------------------------------------------------------------

test('a signed-in reader lists the 16 most recent text books with titles and authors', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const page = await reader.browse();
    assert.equal(page.state, 'browsing');
    assert.equal(page.request.url, 'https://api.litres.ru/foundation/api/users/me/arts?art_groups=1&limit=16');
    assert.deepEqual(page.request.headers, [['Session-Id', fake.seededSession]]);

    const text = fake.state.library.filter((b) => b.art_type === TEXT_BOOK && !b.is_archived);
    assert.ok(text.length > 16);
    assert.deepEqual(page.items, text.slice(0, 16).map((b) => ({
      title: b.title, author: b.persons[0].full_name, id: String(b.id), url: '',
    })));
    // Litres pages by cursor, so the reader must never offer a page 2.
    assert.equal(page.hasMore, false);
    const audio = new Set(fake.state.library.filter((b) => b.art_type === AUDIOBOOK).map((b) => String(b.id)));
    assert.ok(page.items.every((item) => !audio.has(item.id)));
    assert.deepEqual(reader.issues, []);
  });
});

test('a session Litres rejects sends the reader back to sign-in', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    const sid = fake.sessions.issue(fake.state.user);
    signedIn(sd, sid);
    assert.equal((await reader.browse()).state, 'browsing');
    fake.sessions.revoke(sid);
    const page = await reader.browse();
    assert.equal(page.state, 'signed-out');
    assert.equal(page.status, 403);
    assert.deepEqual(reader.issues, []);
  });
});

test('an emptied session file reads as signed out', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    sd.write(SESSION_FILE, '{}');
    fake.clearRequests();
    assert.deepEqual(await reader.browse(), { state: 'signed-out' });
    assert.deepEqual(fake.requests, []);
    assert.deepEqual(reader.issues, []);
  });
});

test('a user without text books gets an empty list, not an error', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.sessions.issue({ ...fake.state.user, id: 1 }));
    const page = await reader.browse();
    assert.equal(page.state, 'browsing');
    assert.deepEqual(page.items, []);
    assert.equal(page.hasMore, false);
    assert.deepEqual(reader.issues, []);
  });
});

test('device.json has no download block, so browsing and selecting request no file link', async () => {
  assert.equal(JSON.parse(MANIFEST).download, undefined);
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    fake.clearRequests();
    const page = await reader.browse();
    assert.deepEqual(fake.requests.map((r) => r.method + ' ' + r.path), ['GET /foundation/api/users/me/arts']);
    fake.clearRequests();
    assert.equal((await reader.download(page.items[0])).error, 'download failed');
    assert.deepEqual(fake.requests, []);
  });
});

test('device.json stays under the reader\'s 8 KB limit', () => {
  assert.ok(Buffer.byteLength(MANIFEST) <= MAX_MANIFEST_SIZE, Buffer.byteLength(MANIFEST) + ' bytes');
  assert.deepEqual(parseManifest(MANIFEST, PLUGIN_DIR).issues, []);
});
