import assert from 'node:assert/strict';
import net from 'node:net';
import test from 'node:test';

import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import { raw } from '../dev/fake-litres/router.mjs';
import { createDeviceApi } from './harness/device-api.mjs';
import { LIBRARY_MARKER, isLibraryBookFile } from './harness/firmware.mjs';
import { deviceFetch, fakeDocument, fireEvent, loadPlugin } from './harness/sandbox.mjs';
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

test('registerPlugin counts only while the script runs, as the web UI\'s plugin host keeps it', async () => {
  const plugin = await loadPlugin('late.js', {
    source: 'CrossPoint.registerPlugin((c) => { c.innerHTML = "first"; });\n' +
      'setTimeout(() => CrossPoint.registerPlugin((c) => { c.innerHTML = "late"; }), 0);',
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  const container = { innerHTML: '' };
  await plugin.render(container);
  assert.equal(container.innerHTML, 'first');
  await assert.rejects(loadPlugin('deferred.js', { source: 'Promise.resolve().then(() => CrossPoint.registerPlugin(() => {}));' }),
    /should call CrossPoint\.registerPlugin/);
});

test('the fake document fails on an unexpected element id', async () => {
  const plugin = await loadPlugin(fixture('render'), { ids: ['fx-status'] });
  await assert.rejects(plugin.render(), /unexpected element lookup: fx-go/);
});

test('navigator.languages holds the languages a test gives, and American English without them', async () => {
  const source = 'const found = navigator.languages.join(); CrossPoint.registerPlugin((container) => { container.innerHTML = found; });';
  const languagesOf = async (options) => {
    const container = {};
    await (await loadPlugin('inline.js', { source, ...options })).render(container);
    return container.innerHTML;
  };
  assert.equal(await languagesOf({ languages: ['kk-KZ', 'ru'] }), 'kk-KZ,ru');
  assert.equal(await languagesOf({ languages: [] }), '');
  assert.equal(await languagesOf({}), 'en-US');
});

test('location.hash is the page\'s hash, and setHash changes it and fires hashchange at the window', async () => {
  const source = `CrossPoint.registerPlugin((container) => {
    const show = () => { container.innerHTML = 'hash=' + location.hash; };
    window.addEventListener('hashchange', show);
    show();
  });`;
  const plugin = await loadPlugin('inline.js', { source, hash: '#dev' });
  const container = { innerHTML: '' };
  await plugin.render(container);
  assert.equal(container.innerHTML, 'hash=#dev');
  plugin.setHash('');
  assert.equal(container.innerHTML, 'hash=');
  // Set directly, the hash fires nothing until the test fires hashchange.
  plugin.context.location.hash = '#other';
  assert.equal(container.innerHTML, 'hash=');
  fireEvent(plugin.context.window, 'hashchange');
  assert.equal(container.innerHTML, 'hash=#other');
  // Without the option the page has no hash.
  const plain = await loadPlugin('inline.js', { source });
  await plain.render(container);
  assert.equal(container.innerHTML, 'hash=');
});

test('a capture listener on a container gets an error event fired at an element inside it', () => {
  const list = fakeDocument(['fx-list']).getElementById('fx-list');
  const image = { tagName: 'IMG', hidden: false };
  const captured = [];
  const bubbled = [];
  const hide = (event) => {
    captured.push([event.type, event.target, event.currentTarget]);
    event.target.hidden = true;
  };
  list.addEventListener('error', hide, true);
  // The same listener once per phase, as in the browser.
  list.addEventListener('error', hide, { capture: true });
  list.addEventListener('error', (event) => bubbled.push(event.type));
  fireEvent(list, 'error', { target: image });
  assert.deepEqual(captured, [['error', image, list]]);
  assert.equal(image.hidden, true);
  // An image's error doesn't bubble, so a listener without capture misses it.
  assert.deepEqual(bubbled, []);
  // An event that bubbles, or one fired at the element itself, reaches both.
  fireEvent(list, 'error', { target: image, bubbles: true });
  fireEvent(list, 'error');
  assert.equal(captured.length, 3);
  assert.deepEqual(bubbled, ['error', 'error']);
  list.removeEventListener('error', hide, true);
  fireEvent(list, 'error', { target: image });
  assert.equal(captured.length, 3);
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

test('relay throws an error with status 502 above 64 KB', async () => {
  await withFakes(1, async (fake) => {
    fake.router.add('GET', '/test/at-limit', () => raw({ body: 'x'.repeat(64 * 1024) }));
    fake.router.add('GET', '/test/too-big', () => raw({ body: 'x'.repeat(64 * 1024 + 1) }));
    fake.router.add('GET', '/test/old-limit', () => raw({ body: 'x'.repeat(40 * 1024) }));
    const { api } = createDeviceApi();
    assert.equal((await api.relay('GET', fake.baseUrl + '/test/at-limit')).body.length, 64 * 1024);
    // Over the 32 KB that CrossPoint 2.0.0 relays, within 2.1.0's cap.
    assert.equal((await api.relay('GET', fake.baseUrl + '/test/old-limit')).body.length, 40 * 1024);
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
    await assert.rejects(api.fetchToSd(fake.baseUrl + '/test/loop/0', '/Books/x.epub'), /^Error: \/api\/fetch: http status \(HTTP 302\)$/);
    assert.equal(fake.requests.length, 6);
    assert.equal(sd.exists('/Books/x.epub'), false);
  });
});

test('fetchToSd throws on a non-2xx answer with its status, and leaves nothing at the destination', async () => {
  await withFakes(1, async (fake) => {
    const { api, sd } = createDeviceApi({ sd: createSdCard({ '/Books/old.epub': 'old copy' }) });
    for (const status of [401, 403, 404, 500]) {
      fake.router.add('GET', '/test/status/' + status, () => raw({ status, body: 'refused' }));
      for (const dest of ['/Books/new.epub', '/Books/old.epub']) {
        await assert.rejects(api.fetchToSd(fake.baseUrl + '/test/status/' + status, dest), (err) => {
          // The device answers 200 with the upstream status in its result.
          assert.equal(err.status, undefined);
          assert.equal(err.message, `/api/fetch: http status (HTTP ${status})`);
          assert.deepEqual(err.result, { error: 'http status', status, bytes: 0, complete: false });
          return true;
        });
        assert.equal(sd.exists(dest + '.part'), false, dest + '.part');
      }
      assert.equal(sd.exists('/Books/new.epub'), false);
      assert.equal(sd.readText('/Books/old.epub'), 'old copy');
    }
  });
});

test('fetchToSd finishes the whole file from the answer of a server that ignores Range', async () => {
  await withFakes(1, async (fake) => {
    const bytes = Buffer.alloc(3 * 1024 * 1024 + 5, 9);
    fake.router.add('GET', '/test/no-range', () => raw({ headers: { 'content-type': 'application/epub+zip' }, body: bytes }));
    const { api, sd } = createDeviceApi();
    const result = await api.fetchToSd(fake.baseUrl + '/test/no-range', '/Books/whole.epub');
    assert.deepEqual(result, { status: 200, bytes: bytes.length, complete: true, total: bytes.length });
    assert.deepEqual(sd.read('/Books/whole.epub'), bytes);
    assert.deepEqual(fake.requests.map((r) => r.headers.range), [undefined, 'bytes=2097152-']);
  });
});

test('fetchToSd with a method or a body isn\'t modelled', async () => {
  const { api } = createDeviceApi();
  await assert.rejects(api.fetchToSd('http://127.0.0.1:9/x', '/Books/x.epub', {}, { method: 'POST' }), /does not model/);
  await assert.rejects(api.fetchToSd('http://127.0.0.1:9/x', '/Books/x.epub', {}, { body: '{}' }), /does not model/);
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

// --- Library's marker ----------------------------------------------------------
// The firmware marks Library's index stale once a book file a plugin puts on
// the card is in place, so Library lists it the next time it opens.

const b64 = (text) => Buffer.from(text).toString('base64');

test('isLibraryBookFile judges a path as Library\'s scan does', () => {
  for (const path of ['/Litres/Лев Толстой - Война и мир.epub', '/book.EPUB', '/a/b/c/notes.txt', '/README.md',
    '/comic.Xtc', '/comic.xtch', '/./Litres/book.epub', 'book.epub', '/Books/fonts/book.epub', '/sleep.epub',
    '/Litres/clippings.txt']) {
    assert.equal(isLibraryBookFile(path), true, path);
  }
  for (const path of ['/Litres/book.pdf', '/Litres/book.epub.part', '/Litres/book.epub.meta.json',
    '/Litres/.book.epub', '/.hidden/book.epub', '/.crosspoint/plugins/litres/book.epub', '/Litres/epub',
    '/Litres/../book.epub', '/Litres/book.epub/',
    // Folders Library skips at the card's root, in any case, and the file manager's protected names.
    '/fonts/book.epub', '/Dictionaries/a.txt', '/Plugins/litres/README.md', '/sleep/a.epub', '/sleep-overlay/a.epub',
    '/XTCache/book.epub', '/System Volume Information/book.txt',
    // Text files the firmware writes itself.
    '/My Clippings.txt', '/Books/crash_report.txt']) {
    assert.equal(isLibraryBookFile(path), false, path);
  }
});

test('fetchToSd marks the index once a book file is in place, with an empty marker', async () => {
  await withFakes(1, async (fake) => {
    fake.router.add('GET', '/test/book', fileRoute(Buffer.from('epub bytes')));
    const { api, sd } = createDeviceApi();
    await api.fetchToSd(fake.baseUrl + '/test/book', '/Books/book.epub');
    assert.equal(sd.readText(LIBRARY_MARKER), '');
  });
});

test('fetchToSd marks the index for a file of several segments only after the last', async () => {
  await withFakes(1, async (fake) => {
    const bytes = Buffer.alloc(5 * 1024 * 1024 + 123, 7);
    fake.router.add('GET', '/test/big', fileRoute(bytes));
    const { api, sd } = createDeviceApi();
    const steps = [];
    const { write, append } = sd;
    // rename() writes its target through write(), so this sees it too.
    sd.write = (path, data) => {
      steps.push('write ' + path);
      return write(path, data);
    };
    sd.append = (path, data) => {
      steps.push('append ' + path);
      return append(path, data);
    };
    await api.fetchToSd(fake.baseUrl + '/test/big', '/Books/big.epub');
    const part = '/Books/big.epub.part';
    assert.deepEqual(steps, ['write ' + part, 'append ' + part, 'append ' + part, 'append ' + part,
      'write /Books/big.epub', 'write ' + LIBRARY_MARKER]);
  });
});

test('fetchToSd leaves no marker for a failed transfer, a file Library doesn\'t list, or a hidden one', async () => {
  await withFakes(1, async (fake) => {
    const bytes = Buffer.alloc(3 * 1024 * 1024, 7);
    fake.router.add('GET', '/test/book', fileRoute(Buffer.from('epub bytes')));
    fake.router.add('GET', '/test/broken', () => raw({ status: 500, body: 'broken' }));
    // The first segment arrives, and the next request fails.
    fake.router.add('GET', '/test/cut', (ctx) => (ctx.headers.range ? raw({ status: 500, body: 'broken' }) : fileRoute(bytes)(ctx)));
    const { api, sd } = createDeviceApi();
    await assert.rejects(api.fetchToSd(fake.baseUrl + '/test/broken', '/Books/book.epub'));
    await assert.rejects(api.fetchToSd(fake.baseUrl + '/test/cut', '/Books/cut.epub'));
    for (const dest of ['/Books/cover.jpg', '/Books/book.epub.json', '/.hidden/book.epub', '/Books/.book.epub']) {
      await api.fetchToSd(fake.baseUrl + '/test/book', dest);
      assert.equal(sd.readText(dest), 'epub bytes', dest);
    }
    assert.equal(sd.exists(LIBRARY_MARKER), false);
  });
});

test('writeFile marks the index for a book file, and not for another file', async () => {
  const { api, sd } = createDeviceApi();
  await api.writeFile('/.crosspoint/x.json', b64('{"a":1}'));
  await api.writeFile('/Books/.hidden.txt', b64('a story'));
  assert.equal(sd.exists(LIBRARY_MARKER), false);
  await api.writeFile('/Books/story.txt', b64('a story'));
  assert.equal(sd.readText(LIBRARY_MARKER), '');
});

test('a marker already there stays as it was', async () => {
  await withFakes(1, async (fake) => {
    fake.router.add('GET', '/test/book', fileRoute(Buffer.from('epub bytes')));
    const { api, sd } = createDeviceApi({ sd: createSdCard({ [LIBRARY_MARKER]: 'from before' }) });
    await api.fetchToSd(fake.baseUrl + '/test/book', '/Books/book.epub');
    await api.writeFile('/Books/story.txt', b64('a story'));
    assert.equal(sd.readText(LIBRARY_MARKER), 'from before');
  });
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

// --- POST /delete -----------------------------------------------------------------

const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };

// POST /delete with a form-encoded `path`, as the web UI's file manager sends it.
async function deletePath(fetch, path) {
  const res = await fetch('/delete', { method: 'POST', headers: FORM, body: 'path=' + encodeURIComponent(path) });
  return { status: res.status, text: await res.text() };
}

test('POST /delete removes a file and answers 200', async () => {
  const sd = createSdCard({ '/Books/one.epub': 'x', '/.crosspoint/plugins/litres/library-page.json': '{}' });
  const fetch = deviceFetch({ sd });
  assert.deepEqual(await deletePath(fetch, '/Books/one.epub'), { status: 200, text: 'All items deleted successfully' });
  assert.equal(sd.exists('/Books/one.epub'), false);
  // A file in a plugin's folder under /.crosspoint: only the last name counts.
  assert.equal((await deletePath(fetch, '/.crosspoint/plugins/litres/library-page.json')).status, 200);
  assert.equal(sd.exists('/.crosspoint/plugins/litres/library-page.json'), false);
  // URLSearchParams sends the same form, and the query works as well.
  sd.write('/Books/two.epub', 'y');
  sd.write('/Books/three.epub', 'z');
  assert.equal((await fetch('/delete', { method: 'POST', body: new URLSearchParams({ path: '/Books/two.epub' }) })).status, 200);
  assert.equal((await fetch('/delete?path=%2FBooks%2Fthree.epub', { method: 'POST' })).status, 200);
  assert.deepEqual(sd.list('/Books'), []);
});

test('POST /delete refuses credential stores, protected names and missing files with 500, and changes nothing', async () => {
  const files = {
    '/Books/.hidden.epub': 'a',
    '/.crosspoint/wifi.json': 'b',
    '/.crosspoint/litres-session.json': 'c',
    '/XTCache': 'd',
  };
  const sd = createSdCard(files);
  const fetch = deviceFetch({ sd });
  for (const path of ['/.crosspoint/wifi.json', '/.crosspoint/WIFI.json', '/XTCache', '/Books/missing.epub', '/']) {
    const res = await deletePath(fetch, path);
    assert.equal(res.status, 500, path);
    assert.match(res.text, /^Failed to delete some items: /, path);
  }
  assert.match((await deletePath(fetch, '/.crosspoint/wifi.json')).text, /\(protected file\)/);
  assert.match((await deletePath(fetch, '/XTCache')).text, /\(protected file\)/);
  // Hidden names can be deleted, and the session file isn't a credential store.
  delete files['/Books/.hidden.epub'];
  assert.equal((await deletePath(fetch, '/Books/.hidden.epub')).status, 200);
  delete files['/.crosspoint/litres-session.json'];
  assert.equal((await deletePath(fetch, '/.crosspoint/litres-session.json')).status, 200);
  assert.deepEqual(Object.fromEntries([...sd.files].map(([path, data]) => [path, data.toString()])), files);
});

test('POST /delete removes an empty folder, keeps one that isn\'t empty, and needs a path', async () => {
  const sd = createSdCard({ '/Books/one.epub': 'x' });
  sd.mkdir('/Empty');
  const fetch = deviceFetch({ sd });
  const res = await deletePath(fetch, '/Books');
  assert.equal(res.status, 500);
  assert.match(res.text, /folder not empty/);
  assert.equal(sd.readText('/Books/one.epub'), 'x');
  assert.equal((await deletePath(fetch, '/Empty')).status, 200);
  assert.equal(sd.exists('/Empty'), false);
  // Without a form content type the device reads no `path` from the body.
  assert.equal((await fetch('/delete', { method: 'POST', body: 'path=%2FBooks%2Fone.epub' })).status, 400);
  assert.equal((await fetch('/delete', { method: 'POST' })).status, 400);
  assert.equal(sd.readText('/Books/one.epub'), 'x');
});
