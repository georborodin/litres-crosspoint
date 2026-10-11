import assert from 'node:assert/strict';
import net from 'node:net';
import test from 'node:test';

import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import { raw } from '../dev/fake-litres/router.mjs';
import { createDeviceApi } from './harness/device-api.mjs';
import { loadPlugin } from './harness/sandbox.mjs';
import { createSdCard } from './harness/sdcard.mjs';

const fixture = (name) => new URL('fixtures/plugins/' + name + '/plugin.js', import.meta.url);

async function withFakes(count, fn) {
  const fakes = [];
  for (let i = 0; i < count; i++) {
    const fake = createFakeLitres();
    await fake.listen(0);
    fakes.push(fake);
  }
  try {
    await fn(...fakes);
  } finally {
    await Promise.all(fakes.map((f) => f.close()));
  }
}

// Serves `bytes` with Range support, as a file host would.
function fileRoute(bytes) {
  return (ctx) => {
    const m = /^bytes=(\d+)-$/.exec(ctx.headers.range || '');
    if (!m) return raw({ status: 200, headers: { 'content-type': 'application/epub+zip' }, body: bytes });
    const start = Number(m[1]);
    return raw({
      status: 206,
      headers: { 'content-range': `bytes ${start}-${bytes.length - 1}/${bytes.length}` },
      body: bytes.subarray(start),
    });
  };
}

test('the sandbox runs plugin.js and it renders into its container', async () => {
  const plugin = await loadPlugin(fixture('render'), { ids: ['fx-status', 'fx-go'], device: { name: 'fixture' } });
  const container = { innerHTML: '' };
  await plugin.render(container);
  assert.match(container.innerHTML, /<h2>Fixture<\/h2>/);
  assert.equal(plugin.document.elements['fx-status'].textContent, 'Hello from fixture');
  plugin.document.elements['fx-go'].onclick();
  assert.equal(plugin.document.elements['fx-status'].textContent, 'Clicked');
});

test('the fake document fails on an unexpected element id', async () => {
  const plugin = await loadPlugin(fixture('render'), { ids: ['fx-status'] });
  await assert.rejects(plugin.render(), /unexpected element lookup: fx-go/);
});

test('relay makes a real request and returns headers as [name, value] pairs', async () => {
  await withFakes(1, async (fake) => {
    const { api } = createDeviceApi();
    const res = await api.relay('GET', fake.baseUrl + '/users/me', { 'Session-Id': fake.seededSession });
    assert.equal(res.status, 200);
    assert.equal(typeof res.body, 'string');
    assert.equal(JSON.parse(res.body).payload.data.id, fake.state.user.id);
    assert.ok(res.headers.every((h) => Array.isArray(h) && h.length === 2));
    assert.deepEqual(res.headers.find(([k]) => k === 'content-type'), ['content-type', 'application/json']);
    assert.equal(fake.requests[0].headers['session-id'], fake.seededSession);
    assert.equal(fake.requests[0].headers['user-agent'], 'CrossPoint');
  });
});

// The head of the next request a raw TCP server receives, as lines.
async function captureRequestHead(send) {
  let head;
  const server = net.createServer((socket) => {
    let data = '';
    socket.on('data', (chunk) => {
      data += chunk;
      if (!data.includes('\r\n\r\n')) return;
      head = data.slice(0, data.indexOf('\r\n\r\n')).split('\r\n');
      socket.end('HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await send('http://127.0.0.1:' + server.address().port);
  } finally {
    server.close();
  }
  return head;
}

test('requests go out as the firmware writes them: its User-Agent first, plugin headers after', async () => {
  const { api } = createDeviceApi();
  const head = await captureRequestHead((origin) =>
    api.relay('POST', origin + '/x', { 'User-Agent': 'Plugin/1', 'X-Order': 'a' }, 'k=v'));
  // Both Node and the firmware add a Connection header of their own.
  assert.deepEqual(head.slice(1).filter((line) => !line.startsWith('Connection:')), [
    'Host: ' + head[1].slice('Host: '.length),
    'User-Agent: CrossPoint',
    'User-Agent: Plugin/1',
    'X-Order: a',
    'Content-Length: 3',
  ]);
  assert.equal(head[0], 'POST /x HTTP/1.1');
  assert.match(head[1], /^Host: 127\.0\.0\.1:\d+$/);

  await withFakes(1, async (fake) => {
    await api.relay('GET', fake.baseUrl + '/users/me', { 'User-Agent': 'Plugin/1' });
    // Servers read the first User-Agent.
    assert.equal(fake.requests[0].headers['user-agent'], 'CrossPoint');
  });
});

test('relay keeps duplicate response headers', async () => {
  await withFakes(1, async (fake) => {
    fake.router.add('GET', '/test/cookies', () => raw({ headers: { 'set-cookie': ['a=1', 'b=2'] }, body: 'ok' }));
    const { api } = createDeviceApi();
    const res = await api.relay('GET', fake.baseUrl + '/test/cookies');
    assert.deepEqual(res.headers.filter(([k]) => k === 'set-cookie'), [['set-cookie', 'a=1'], ['set-cookie', 'b=2']]);
  });
});

test('relay does not follow redirects', async () => {
  await withFakes(1, async (fake) => {
    fake.router.add('GET', '/test/moved', () => raw({ status: 302, headers: { location: fake.baseUrl + '/users/me' } }));
    const { api } = createDeviceApi();
    const res = await api.relay('GET', fake.baseUrl + '/test/moved');
    assert.equal(res.status, 302);
    assert.deepEqual(res.headers.find(([k]) => k === 'location'), ['location', fake.baseUrl + '/users/me']);
    assert.equal(fake.requests.length, 1);
  });
});

test('relay throws an error with status 502 above 32 KB', async () => {
  await withFakes(1, async (fake) => {
    fake.router.add('GET', '/test/at-limit', () => raw({ body: 'x'.repeat(32 * 1024) }));
    fake.router.add('GET', '/test/too-big', () => raw({ body: 'x'.repeat(32 * 1024 + 1) }));
    const { api } = createDeviceApi();
    assert.equal((await api.relay('GET', fake.baseUrl + '/test/at-limit')).body.length, 32 * 1024);
    await assert.rejects(api.relay('GET', fake.baseUrl + '/test/too-big'), (err) => {
      assert.equal(err.status, 502);
      assert.match(err.message, /^\/api\/relay 502: relay failed/);
      return true;
    });
  });
});

test('relay refuses non-loopback hosts unless a test allows them', async () => {
  const { api } = createDeviceApi();
  await assert.rejects(api.relay('GET', 'https://api.litres.ru/foundation/api/users/me'), /refused non-loopback host/);
  // An allowed host passes the guard; this one then fails like a dead network.
  const allowed = createDeviceApi({ allowHosts: ['allowed.invalid'] }).api;
  await assert.rejects(allowed.relay('GET', 'http://allowed.invalid/'), (err) => err.status === 502);
});

test('fetchToSd downloads into the in-memory SD card', async () => {
  await withFakes(1, async (fake) => {
    fake.router.add('GET', '/test/book', fileRoute(Buffer.from('epub bytes')));
    const { api, sd } = createDeviceApi();
    const result = await api.fetchToSd(fake.baseUrl + '/test/book', '/Books/book.epub', { 'Session-Id': 'abc' });
    assert.deepEqual(result, { status: 200, bytes: 10, complete: true, total: 10 });
    assert.equal(sd.readText('/Books/book.epub'), 'epub bytes');
    assert.equal(sd.exists('/Books/book.epub.part'), false);
  });
});

test('fetchToSd fetches large files in 2 MB segments', async () => {
  await withFakes(1, async (fake) => {
    const bytes = Buffer.alloc(5 * 1024 * 1024 + 123, 7);
    fake.router.add('GET', '/test/big', fileRoute(bytes));
    const { api, sd } = createDeviceApi();
    const result = await api.fetchToSd(fake.baseUrl + '/test/big', '/Books/big.epub');
    assert.equal(result.complete, true);
    assert.equal(result.bytes, bytes.length);
    assert.deepEqual(sd.read('/Books/big.epub'), bytes);
    assert.deepEqual(fake.requests.map((r) => r.headers.range),
      [undefined, 'bytes=2097152-', 'bytes=4194304-']);
  });
});

test('fetchToSd follows a cross-origin redirect without the plugin headers', async () => {
  await withFakes(2, async (api1, files) => {
    files.router.add('GET', '/test/book', fileRoute(Buffer.from('book')));
    api1.router.add('GET', '/test/link', () => raw({ status: 302, headers: { location: files.baseUrl + '/test/book' } }));
    const { api, sd } = createDeviceApi();
    const result = await api.fetchToSd(api1.baseUrl + '/test/link', '/Books/b.epub', { 'Session-Id': 'secret' });
    assert.equal(result.complete, true);
    assert.equal(sd.readText('/Books/b.epub'), 'book');
    assert.equal(api1.requests[0].headers['session-id'], 'secret');
    assert.equal(files.requests[0].headers['session-id'], undefined);
  });
});

test('fetchToSd keeps the plugin headers on a same-origin redirect', async () => {
  await withFakes(1, async (fake) => {
    fake.router.add('GET', '/test/book', fileRoute(Buffer.from('book')));
    fake.router.add('GET', '/test/link', () => raw({ status: 307, headers: { location: '/foundation/api/test/book' } }));
    const { api } = createDeviceApi();
    await api.fetchToSd(fake.baseUrl + '/test/link', '/Books/b.epub', { 'Session-Id': 'secret' });
    assert.deepEqual(fake.requests.map((r) => r.headers['session-id']), ['secret', 'secret']);
  });
});

test('fetchToSd gives up after 5 redirects', async () => {
  await withFakes(1, async (fake) => {
    fake.router.add('GET', '/test/loop/:n', (ctx) =>
      raw({ status: 302, headers: { location: '/foundation/api/test/loop/' + (Number(ctx.params.n) + 1) } }));
    const { api, sd } = createDeviceApi();
    await assert.rejects(api.fetchToSd(fake.baseUrl + '/test/loop/0', '/Books/x.epub'), /made no progress/);
    assert.equal(fake.requests.length, 6);
    assert.equal(sd.exists('/Books/x.epub'), false);
  });
});

test('fetchToSd rejects a path outside plugin space', async () => {
  const { api } = createDeviceApi();
  await assert.rejects(api.fetchToSd('http://127.0.0.1:9/x', '/.crosspoint/wifi.json'), (err) => err.status === 400);
});

test('writeFile writes decoded bytes and rejects unsafe or empty files', async () => {
  const { api, sd } = createDeviceApi();
  assert.deepEqual(await api.writeFile('/.crosspoint/x.json', Buffer.from('{"a":1}').toString('base64')),
    { ok: true, bytes: 7 });
  assert.equal(sd.readText('/.crosspoint/x.json'), '{"a":1}');
  await assert.rejects(api.writeFile('relative.json', 'eA=='), (err) => err.status === 400);
  await assert.rejects(api.writeFile('/a/../b.json', 'eA=='), (err) => err.status === 400);
  await assert.rejects(api.writeFile('/.crosspoint/WIFI.json', 'eA=='), (err) => err.status === 400);
  await assert.rejects(api.writeFile('/x.json', ''), /empty body/);
  await assert.rejects(api.writeFile('/x.bin', Buffer.alloc(256 * 1024 + 1).toString('base64')), (err) => err.status === 413);
});

test('name, dir and pluginFile behave as on the device', () => {
  const { api } = createDeviceApi({ name: 'litres' });
  assert.equal(api.name, 'litres');
  assert.equal(api.dir, '/.crosspoint/plugins/litres');
  assert.equal(api.pluginFile('icons/a b.png'), '/plugin?name=litres&file=icons%2Fa%20b.png');
});

test('a plugin writes a file with writeFile and reads it back through fetch', async () => {
  const sd = createSdCard({ '/Books/one.epub': 'x', '/Books/.hidden': 'y' });
  const plugin = await loadPlugin(fixture('files'), { device: { sd } });
  const container = { innerHTML: '' };
  await plugin.render(container);
  assert.equal(container.innerHTML, 'Привет / one.epub');
});

test('the sandbox serves the plugin folder at pluginFile() URLs', async () => {
  const plugin = await loadPlugin(fixture('render'), {
    device: { name: 'render' },
    pluginRoot: new URL('fixtures/plugins/', import.meta.url).pathname,
  });
  const res = await plugin.context.fetch(plugin.api.pluginFile('plugin.js'));
  assert.match(await res.text(), /registerPlugin/);
  await assert.rejects(plugin.context.fetch('https://example.com/'), /unexpected fetch/);
});
