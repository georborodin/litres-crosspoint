import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError } from '../dev/fake-litres/errors.mjs';
import { createFakeLitres } from '../dev/fake-litres/server.mjs';

const TITLE = 'Permission required for this endpoint is missing';

async function withFake(fn, options) {
  const fake = createFakeLitres(options);
  await fake.listen(0);
  try {
    await fn(fake);
  } finally {
    await fake.close();
  }
}

async function get(fake, path, headers = {}) {
  const res = await fetch(fake.baseUrl + path, { headers });
  const text = await res.text();
  return { status: res.status, text, body: text ? JSON.parse(text) : undefined };
}

test('listens on a free port under /foundation/api and closes cleanly', async () => {
  const fake = createFakeLitres();
  const baseUrl = await fake.listen(0);
  assert.match(baseUrl, /^http:\/\/127\.0\.0\.1:\d+\/foundation\/api$/);
  assert.notEqual(fake.port, 0);
  const res = await fetch(baseUrl + '/users/me');
  await res.text();
  assert.equal(res.status, 403);
  await fake.close();
  await assert.rejects(fetch(baseUrl + '/users/me'));
});

test('success responses use the {status, error: null, payload} envelope', async () => {
  await withFake(async (fake) => {
    fake.router.add('GET', '/test/ok/:id', (ctx) => ({ id: ctx.params.id }));
    const { status, body } = await get(fake, '/test/ok/42');
    assert.equal(status, 200);
    assert.deepEqual(body, { status: 200, error: null, payload: { id: '42' } });
  });
});

test('error responses use the error envelope with no payload key', async () => {
  await withFake(async (fake) => {
    fake.router.add('GET', '/test/fail', () => {
      throw new ApiError(404, 'NotFound', { title: 'Not found' });
    });
    const { status, body } = await get(fake, '/test/fail');
    assert.equal(status, 404);
    assert.deepEqual(body, { status: 404, error: { type: 'NotFound', title: 'Not found' } });
    assert.equal('payload' in body, false);
  });
});

test('unknown routes get a bare 404 with an empty body', async () => {
  await withFake(async (fake) => {
    for (const path of ['/no/such/route', '/../outside']) {
      const { status, text } = await get(fake, path);
      assert.equal(status, 404);
      assert.equal(text, '');
    }
    const res = await fetch(fake.baseUrl.replace('/foundation/api', '/elsewhere'));
    assert.equal(res.status, 404);
    assert.equal(await res.text(), '');
  });
});

test('session ids are 32 lowercase hex characters', async () => {
  await withFake(async (fake) => {
    assert.match(fake.seededSession, /^[0-9a-f]{32}$/);
    assert.match(fake.sessions.issue(fake.state.user), /^[0-9a-f]{32}$/);
  });
});

test('a valid session reaches the endpoint as its user', async () => {
  await withFake(async (fake) => {
    const { status, body } = await get(fake, '/users/me', { 'Session-Id': fake.seededSession });
    assert.equal(status, 200);
    assert.equal(body.error, null);
    assert.deepEqual(body.payload.data, fake.state.user);
  });
});

for (const [name, header] of [
  ['missing', () => ({})],
  ['unknown', () => ({ 'Session-Id': '0123456789abcdef0123456789abcdef' })],
  ['revoked', (fake) => {
    const id = fake.sessions.issue(fake.state.user);
    fake.sessions.revoke(id);
    return { 'Session-Id': id };
  }],
]) {
  test(`403 PermissionMissing for a ${name} session`, async () => {
    await withFake(async (fake) => {
      const { status, body } = await get(fake, '/users/me', header(fake));
      assert.equal(status, 403);
      assert.deepEqual(body, { status: 403, error: { type: 'PermissionMissing', title: TITLE } });
    });
  });
}

test('the same seed gives the same data and seeded session id', async () => {
  const a = createFakeLitres({ seed: 'same' });
  const b = createFakeLitres({ seed: 'same' });
  const c = createFakeLitres({ seed: 'other' });
  assert.equal(a.seededSession, b.seededSession);
  assert.deepEqual(a.state, b.state);
  assert.notEqual(a.seededSession, c.seededSession);
  assert.notDeepEqual(a.state.user, c.state.user);

  await withFake(async (fa) => {
    await withFake(async (fb) => {
      const ra = await get(fa, '/users/me', { 'Session-Id': fa.seededSession });
      const rb = await get(fb, '/users/me', { 'Session-Id': fa.seededSession });
      assert.equal(ra.status, 200);
      assert.equal(ra.text, rb.text);
    }, { seed: 'same' });
  }, { seed: 'same' });
});

test('the seeded profile is invented test data', async () => {
  const { user } = createFakeLitres().state;
  assert.match(user.profile.email, /@example\.invalid$/);
  assert.match(user.profile.avatar_url, /^https:\/\/example\.invalid\//);
  assert.match(user.login, /^test-user-/);
});

// --- Sites -----------------------------------------------------------------------

// The hosts of the Litres sites the plugin offers, as Litres expects them in
// Client-Host.
const SITES = ['www.litres.ru', 'litres.com', 'litres.pl', 'litres.az', 'litres.uz', 'litres-tr.com'];

test('a request\'s site is its Client-Host, without a scheme, and litres.ru for no host or one the fake doesn\'t know', async () => {
  await withFake(async (fake) => {
    fake.router.add('GET', '/test/site', (ctx) => ({ site: ctx.site }));
    const siteFor = async (headers) => (await get(fake, '/test/site', headers)).body.payload.site;
    for (const host of SITES) assert.equal(await siteFor({ 'Client-Host': host }), host);
    assert.equal(await siteFor({ 'Client-Host': 'https://litres.pl' }), 'litres.pl');
    assert.equal(await siteFor({ 'Client-Host': 'http://litres.com' }), 'litres.com');
    for (const host of [undefined, '', 'www.litres.com', 'litres.ru', 'litres.de']) {
      assert.equal(await siteFor(host === undefined ? {} : { 'Client-Host': host }), 'www.litres.ru', String(host));
    }
  });
});

test('without Client-Host, or with a host Litres doesn\'t have, the books are litres.ru\'s', async () => {
  await withFake(async (fake) => {
    const books = (headers) => get(fake, '/users/me/arts?limit=100', { 'Session-Id': fake.seededSession, ...headers });
    const ru = await books({ 'Client-Host': 'www.litres.ru' });
    assert.equal(ru.status, 200);
    assert.equal((await books({})).text, ru.text);
    assert.equal((await books({ 'Client-Host': 'www.litres.com' })).text, ru.text);
    // A host with its scheme counts as the host.
    assert.equal((await books({ 'Client-Host': 'https://litres.pl' })).text, (await books({ 'Client-Host': 'litres.pl' })).text);
  });
});

test('GET /domains lists each site\'s domain and hosts without a session, in the success envelope', async () => {
  await withFake(async (fake) => {
    const { status, body } = await get(fake, '/domains');
    assert.equal(status, 200);
    assert.equal(body.error, null);
    const { data } = body.payload;
    assert.ok(Array.isArray(data) && data.length > 0);
    for (const entry of data) {
      assert.deepEqual(Object.keys(entry), ['domain', 'subdomains', 'default']);
      assert.equal(typeof entry.domain, 'string');
      assert.ok(entry.subdomains.length > 0 && entry.subdomains.every((host) => typeof host === 'string'), entry.domain);
      assert.ok(entry.subdomains.includes(entry.default), entry.domain);
    }
    const hosts = data.flatMap((entry) => entry.subdomains);
    for (const host of SITES) assert.ok(hosts.includes(host), host);
    // A session changes nothing.
    assert.deepEqual((await get(fake, '/domains', { 'Session-Id': fake.seededSession })).body, body);
  });
});

test('the request log records method, path, query and headers', async () => {
  await withFake(async (fake) => {
    await get(fake, '/users/me?x=1', { 'Session-Id': fake.seededSession });
    assert.equal(fake.requests.length, 1);
    const [entry] = fake.requests;
    assert.equal(entry.method, 'GET');
    assert.equal(entry.path, '/foundation/api/users/me');
    assert.deepEqual(entry.query, { x: '1' });
    assert.equal(entry.headers['session-id'], fake.seededSession);
    fake.clearRequests();
    assert.equal(fake.requests.length, 0);
  });
});

test('the request log keeps every value of a repeated parameter in search, and query as before', async () => {
  await withFake(async (fake) => {
    await get(fake, '/users/me/arts?art_types=0&art_types=24&page=1', { 'Session-Id': fake.seededSession });
    const [entry] = fake.requests;
    assert.equal(entry.search, 'art_types=0&art_types=24&page=1');
    assert.deepEqual(new URLSearchParams(entry.search).getAll('art_types'), ['0', '24']);
    // query keeps one value for each parameter, the last.
    assert.deepEqual(entry.query, { art_types: '24', page: '1' });
  });
});
