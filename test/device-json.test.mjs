import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { ApiError } from '../dev/fake-litres/errors.mjs';
import { raw } from '../dev/fake-litres/router.mjs';
import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import {
  FIRMWARE_COMMIT,
  createReader,
  escapeUrl,
  httpFailureDetail,
  parseBrowseResponse,
  parseManifest,
  placeholders,
  render,
  resolvePath,
  sanitizeFilename,
  variantToString,
} from './harness/device-json.mjs';
import { LIBRARY_MARKER, pagingOf } from './harness/firmware.mjs';
import { createSdCard } from './harness/sdcard.mjs';

const CATALOG = readFileSync(new URL('fixtures/device-json/catalog.json', import.meta.url), 'utf8');
const CONFIG_FILE = '/.crosspoint/fixture-config.json';
const TOKEN_FILE = '/.crosspoint/fixture.json';

// Public-domain books, invented ids.
const BOOKS = [
  { id: 'b1', title: 'War and Peace', author: 'Leo Tolstoy', genre: 'prose' },
  { id: 'b2', title: 'Eugene Onegin', author: 'Alexander Pushkin', genre: 'poetry' },
  { id: 'b3', title: 'Dead Souls', author: 'Nikolai Gogol', genre: 'prose' },
  { id: 'b4', title: 'The Demon', author: 'Mikhail Lermontov', genre: 'poetry' },
  { id: 'b5', title: 'What Is to Be Done?', author: 'Nikolai Chernyshevsky', genre: 'prose' },
];

// Pads a JSON document to exactly `size` bytes.
function sized(doc, size) {
  const base = Buffer.byteLength(JSON.stringify({ ...doc, pad: '' }));
  return JSON.stringify({ ...doc, pad: 'x'.repeat(size - base) });
}

// The bytes the fixture catalog serves for a file name.
const fileBytes = (name) => Buffer.from('Fixture file ' + name);

// Serves the fixture's files: GET /test/files/{name}.
function addFileRoutes(fake) {
  fake.router.add('GET', '/test/files/:name', (ctx) => raw({
    headers: { 'content-type': 'application/epub+zip' },
    body: fileBytes(ctx.params.name),
  }));
  return fake;
}

// Test-only endpoints for the fixture catalog: device-code sign-in, a paged
// book list with search, file links and the files, and responses of a chosen
// size or status.
function addCatalogRoutes(fake) {
  const control = { approved: false };
  fake.router.add('POST', '/test/device/code', () => ({
    data: {
      user_code: 'FAKE-1234',
      verification_uri: fake.baseUrl + '/test/device',
      device_code: 'fixture-device-code',
      interval: 5,
      expires_in: 600,
    },
  }));
  fake.router.add('POST', '/test/device/token', (ctx) => {
    if (new URLSearchParams(ctx.body).get('device_code') !== 'fixture-device-code') throw new ApiError(400, 'invalid_grant');
    if (!control.approved) throw new ApiError(400, 'authorization_pending');
    return { data: { access_token: fake.seededSession } };
  });
  fake.router.add('GET', '/test/books', (ctx) => {
    const page = Number(ctx.query.get('page'));
    const limit = Number(ctx.query.get('limit'));
    const genre = ctx.query.get('genre');
    const q = (ctx.query.get('q') || '').toLowerCase();
    const matching = BOOKS.filter((b) => (!genre || b.genre === genre) && b.title.toLowerCase().includes(q));
    const offset = (page - 1) * (limit - 1);
    return {
      data: matching.slice(offset, offset + limit)
        .map((b) => ({ id: b.id, title: b.title, authors: [{ name: b.author }], genre: b.genre })),
    };
  }, { session: true });
  fake.router.add('GET', '/test/books/:id/link', (ctx) => ({
    data: { url: fake.baseUrl + '/test/files/' + ctx.params.id + '.epub' },
  }), { session: true });
  addFileRoutes(fake);
  // A file behind `n` redirects on the same origin, with relative Locations.
  fake.router.add('GET', '/test/redirect/:n/:name', (ctx) => {
    const n = Number(ctx.params.n);
    const next = n > 1 ? '../' + (n - 1) + '/' + ctx.params.name : '../../files/' + ctx.params.name;
    return raw({ status: 302, headers: { location: next } });
  });
  // An answer with a chosen status and an empty or short body.
  fake.router.add('GET', '/test/status/:code/:name', (ctx) => raw({
    status: Number(ctx.params.code),
    body: ctx.params.code === '200' ? '' : 'error page',
  }));

  const json = (body) => raw({ headers: { 'content-type': 'application/json' }, body });
  fake.router.add('POST', '/test/sized-auth/:n', (ctx) => json(sized({
    payload: { data: { user_code: 'U', device_code: 'D', verification_uri: 'http://v.invalid' } },
  }, Number(ctx.params.n))));
  fake.router.add('GET', '/test/sized-link/:n', (ctx) => json(sized({
    payload: { data: { url: fake.baseUrl + '/test/files/b1.epub' } },
  }, Number(ctx.params.n))));
  fake.router.add('GET', '/test/sized-books/:n', (ctx) => json(sized({
    payload: { data: [{ id: 'b1', title: 'War and Peace', authors: [{ name: 'Leo Tolstoy' }] }] },
  }, Number(ctx.params.n))));
  return control;
}

// The fixture catalog with `edit` applied to its parsed JSON.
function variant(edit) {
  const doc = JSON.parse(CATALOG);
  edit(doc);
  return JSON.stringify(doc);
}

async function withCatalog(fn, { signedIn = false } = {}) {
  const fake = createFakeLitres();
  await fake.listen(0);
  const control = addCatalogRoutes(fake);
  const sd = createSdCard({ [CONFIG_FILE]: JSON.stringify({ api: fake.baseUrl }) });
  if (signedIn) sd.write(TOKEN_FILE, JSON.stringify({ auth: { token: fake.seededSession } }));
  try {
    await fn({ fake, control, sd });
  } finally {
    await fake.close();
  }
}

// --- Templates ---------------------------------------------------------------

test('{token} is the saved token', () => {
  assert.equal(render('Bearer {token}', { token: 'abc' }), 'Bearer abc');
});

test('{cfg.KEY} takes its value from the config file', () => {
  assert.equal(render('{cfg.api}/books', { config: [['api', 'http://h.invalid']] }), 'http://h.invalid/books');
});

test('a {cfg.KEY} missing from the config stays literal and is reported', async () => {
  assert.equal(render('{cfg.api}/books', { config: [['other', 'x']] }), '{cfg.api}/books');
  assert.deepEqual(placeholders(render('{cfg.api}/books', {})), ['{cfg.api}']);

  await withCatalog(async ({ sd }) => {
    sd.write(CONFIG_FILE, JSON.stringify({ server: 'http://127.0.0.1' }));
    const reader = createReader({ manifest: CATALOG, sd });
    const page = await reader.browse({ list: 0 });
    assert.equal(page.state, 'error');
    assert.equal(page.request.url, '{cfg.api}/test/books?page=1&limit=3');
    assert.deepEqual(reader.issues.filter((i) => i.kind === 'placeholder').map((i) => i.where), ['browse.url']);
    assert.match(reader.issues[0].message, /\{cfg\.api\} is left in browse\.url/);
  }, { signedIn: true });
});

test('config values become text: strings and integers, others empty', async () => {
  await withCatalog(async ({ fake, sd }) => {
    sd.write(CONFIG_FILE, JSON.stringify({ api: fake.baseUrl, n: 5, f: 1.5, b: true }));
    const reader = createReader({
      manifest: variant((m) => { m.browse.url += '&n={cfg.n}&f={cfg.f}&b={cfg.b}'; }),
      sd,
    });
    const page = await reader.browse({ list: 0 });
    assert.match(page.request.url, /&n=5&f=&b=$/);
  }, { signedIn: true });
});

test('{page} counts from 1, and {limit} and {offset} follow how the request pages', () => {
  // {page} with {limit}: pages of page_size, with no row more.
  assert.equal(render('{page}/{limit}', { pageSize: 8 }), '1/8');
  assert.equal(render('{page}/{limit}', { page: 3, pageSize: 16 }), '3/16');
  // {offset}: the rows before the page, and one row more than a page.
  assert.equal(render('{offset}/{limit}', { page: 3, pageSize: 16 }), '32/17');
  assert.equal(render('{offset}', { pageSize: 16 }), '0');
  // A static list, and a template of another request: the browse request in use decides.
  assert.equal(render('{limit}', { pageSize: 8 }), '9');
  assert.equal(render('{limit}', { pageSize: 8, paging: 'sized-pages' }), '8');
  assert.equal(render('{limit}', { pageSize: 8, paging: 'page-number' }), '9');
});

test('the request\'s variables decide how it pages', () => {
  assert.equal(pagingOf('/books'), 'static');
  assert.equal(pagingOf('/books?limit={limit}'), 'static');
  assert.equal(pagingOf('/books?page={page}&page_size=16&limit=17'), 'page-number');
  assert.equal(pagingOf('/books?page={page}&per_page={limit}'), 'sized-pages');
  assert.equal(pagingOf('/books', '{"page":{page},"limit":{limit}}'), 'sized-pages');
  assert.equal(pagingOf('/books?page={page}', '', [['X-Limit', '{limit}']]), 'sized-pages');
  assert.equal(pagingOf('/books?page={page}&offset={offset}&limit={limit}'), 'offset');
});

test('the firmware\'s identity, list and encoded item variables are filled', () => {
  assert.equal(render('{firmware_family}/{firmware_version}/{plugin_api}', {}), 'crosspoint/2.1.0/1');
  assert.match(render('{plugin_capabilities}', {}), /^catalog\.lists,.*catalog\.server_paths$/);
  assert.equal(render('{list_id}|{list_id_enc}', { listId: 'a b/c' }), 'a b/c|a%20b%2Fc');
  assert.equal(render('{list_id}', {}), '');
  const item = { id: '7 8', title: 'Война и мир', author: 'Leo Tolstoy', url: 'http://f.invalid/?a=1&b=2' };
  assert.equal(render('{id_enc}|{title_enc}|{author_enc}|{url_enc}', { item }),
    '7%208|%D0%92%D0%BE%D0%B9%D0%BD%D0%B0%20%D0%B8%20%D0%BC%D0%B8%D1%80|Leo%20Tolstoy|http%3A%2F%2Ff.invalid%2F%3Fa%3D1%26b%3D2');
  assert.deepEqual(placeholders(render('{firmware_family}{plugin_api}{list_id}{list_id_enc}{offset}', {})), []);
});

test('a URL goes out with spaces, control characters and non-ASCII bytes percent-encoded', () => {
  assert.equal(escapeUrl('http://h.invalid/Лев Толстой?q=a b&c=%20#x'),
    'http://h.invalid/%D0%9B%D0%B5%D0%B2%20%D0%A2%D0%BE%D0%BB%D1%81%D1%82%D0%BE%D0%B9?q=a%20b&c=%20#x');
  assert.equal(escapeUrl('http://h.invalid/a\tb\u007f'), 'http://h.invalid/a%09b%7F');
});

test('{query} is the search text as percent-encoded UTF-8', () => {
  assert.equal(render('q={query}', { query: 'Война и мир/1 ~ok' }),
    'q=%D0%92%D0%BE%D0%B9%D0%BD%D0%B0%20%D0%B8%20%D0%BC%D0%B8%D1%80%2F1%20~ok');
});

test('{query_raw} is the search text as typed', () => {
  assert.equal(render('{"q":"{query_raw}"}', { query: 'Война & мир' }), '{"q":"Война & мир"}');
});

test('item fields fill {id}, {title}, {author} and {url} only for an item', () => {
  const item = { id: '7', title: 'Dead Souls', author: 'Nikolai Gogol', url: 'http://f.invalid/7' };
  assert.equal(render('{id}|{title}|{author}|{url}', { item }), '7|Dead Souls|Nikolai Gogol|http://f.invalid/7');
  assert.equal(render('{id}|{title}', {}), '{id}|{title}');
});

test('{device_code}, {md5} and {dest} apply only where the firmware fills them', () => {
  assert.equal(render('{device_code}|{md5}|{dest}', {}), '{device_code}|{md5}|{dest}');
  assert.equal(render('{device_code}', { deviceCode: 'dc' }), 'dc');
  assert.equal(render('{md5}|{dest}', { md5: 'abc', dest: '/Books/x.epub' }), 'abc|/Books/x.epub');
});

test('{device_code} is filled in the poll URL and body but not its headers', async () => {
  await withCatalog(async ({ sd }) => {
    const reader = createReader({
      manifest: variant((m) => { m.auth.poll.headers = { 'X-Device-Code': '{device_code}' }; }),
      sd,
    });
    await reader.signIn();
    const polled = await reader.poll();
    assert.equal(polled.request.body, 'device_code=fixture-device-code');
    assert.deepEqual(polled.request.headers, [['X-Device-Code', '{device_code}']]);
    assert.deepEqual(reader.issues.map((i) => i.where), ['auth.poll.headers.X-Device-Code']);
  });
});

test('substitution follows the firmware order', () => {
  // {token} goes first, so a token holding {page} still gets the page...
  assert.equal(render('{token}', { token: 'p{page}', page: 2 }), 'p2');
  // ...and a title holding {token} is too late to get the token.
  assert.equal(render('{title}', { token: 't', item: { title: 'a {token}' } }), 'a {token}');
});

// --- JSON paths and lists --------------------------------------------------------

const RESPONSE = {
  payload: { data: [{ id: 7, title: 'War and Peace', authors: [{ name: 'Leo Tolstoy' }], free: true, rating: 4.5 }] },
};

test('dotted paths resolve object keys and numeric array indexes', () => {
  assert.equal(resolvePath(RESPONSE, 'payload.data.0.authors.0.name'), 'Leo Tolstoy');
  assert.equal(resolvePath(RESPONSE, 'payload.data.0.id'), 7);
  assert.equal(resolvePath(RESPONSE, ''), RESPONSE);
  assert.equal(resolvePath(RESPONSE, '.payload..data.0.id.'), 7);
});

test('a path that does not fit the response resolves to nothing', () => {
  assert.equal(resolvePath(RESPONSE, 'payload.data.title'), undefined);
  assert.equal(resolvePath(RESPONSE, 'payload.0'), undefined);
  assert.equal(resolvePath(RESPONSE, 'payload.data.5.id'), undefined);
  assert.equal(resolvePath(RESPONSE, 'missing.deep.path'), undefined);
});

test('resolved values become text the way the firmware converts them', () => {
  assert.equal(variantToString('x'), 'x');
  assert.equal(variantToString(7), '7');
  for (const value of [4.5, true, null, undefined, {}, []]) assert.equal(variantToString(value), '');
});

test('page_size is clamped to 1-16 and defaults to 8', () => {
  const pageSize = (value) => parseManifest(variant((m) => {
    if (value === undefined) delete m.browse.page_size;
    else m.browse.page_size = value;
  })).manifest.browse.pageSize;
  assert.equal(pageSize(5), 5);
  assert.equal(pageSize(0), 1);
  assert.equal(pageSize(-3), 1);
  assert.equal(pageSize(40), 16);
  assert.equal(pageSize(undefined), 8);
  assert.equal(pageSize('4'), 8);
  assert.equal(pageSize(2.5), 8);
});

const LIST = { items: 'payload.data', fields: { title: 'title', author: 'authors.0.name', id: 'id', url: 'free' }, pageSize: 2 };
const body = (data) => JSON.stringify({ payload: { data } });

test('list items without a title are dropped', () => {
  const parsed = parseBrowseResponse(body([
    { title: 'A' }, { title: '' }, { name: 'no title' }, 'not an object', { title: 'B' },
  ]), { ...LIST, pageSize: 8 });
  assert.deepEqual(parsed.items.map((i) => i.title), ['A', 'B']);
  assert.equal(parsed.hasMore, false);
});

test('on a server page, one row past page_size means a next page exists, and untitled rows count', () => {
  const four = parseBrowseResponse(body([{ title: 'A' }, { title: 'B' }, { title: 'C' }, { title: 'D' }]), LIST);
  assert.deepEqual(four.items.map((i) => i.title), ['A', 'B']);
  assert.equal(four.hasMore, true);
  const full = parseBrowseResponse(body([{ title: 'A' }, { title: 'B' }]), LIST);
  assert.equal(full.hasMore, false);
  // The server counted the untitled row in its page, so the page shows one book.
  const gap = parseBrowseResponse(body([{ title: 'A' }, { title: '' }, { title: 'B' }]), LIST);
  assert.deepEqual(gap.items.map((i) => i.title), ['A']);
  assert.equal(gap.hasMore, true);
  const offset = parseBrowseResponse(body([{ title: 'A' }, { title: 'B' }, { title: 'C' }]), { ...LIST, paging: 'offset', page: 2 });
  assert.deepEqual(offset.items.map((i) => i.title), ['A', 'B']);
  assert.equal(offset.hasMore, true);
});

test('sized pages offer a next page whenever the page is full', () => {
  const sized = { ...LIST, paging: 'sized-pages' };
  assert.equal(parseBrowseResponse(body([{ title: 'A' }, { title: 'B' }]), sized).hasMore, true);
  assert.equal(parseBrowseResponse(body([{ title: 'A' }, { title: '' }]), sized).hasMore, true);
  assert.equal(parseBrowseResponse(body([{ title: 'A' }]), sized).hasMore, false);
  assert.equal(parseBrowseResponse(body([]), sized).hasMore, false);
});

test('a static list is paged on the reader, counting only rows with a title', () => {
  const rows = body([{ title: 'A' }, { title: '' }, { title: 'B' }, { title: 'C' }, { title: 'D' }, { title: 'E' }]);
  const first = parseBrowseResponse(rows, { ...LIST, paging: 'static' });
  assert.deepEqual(first.items.map((i) => i.title), ['A', 'B']);
  assert.equal(first.hasMore, true);
  const third = parseBrowseResponse(rows, { ...LIST, paging: 'static', page: 3 });
  assert.deepEqual(third.items.map((i) => i.title), ['E']);
  assert.equal(third.hasMore, false);
});

test('list fields capture strings and numbers as text', () => {
  const [item] = parseBrowseResponse(JSON.stringify(RESPONSE), LIST).items;
  assert.deepEqual(item, { title: 'War and Peace', author: 'Leo Tolstoy', id: '7', url: '' });
});

test('an empty items path reads the response root as the list', () => {
  const parsed = parseBrowseResponse(JSON.stringify([{ title: 'A' }]), { ...LIST, items: '' });
  assert.deepEqual(parsed.items.map((i) => i.title), ['A']);
});

test('file names are sanitized like the firmware does', () => {
  assert.equal(sanitizeFilename('Nikolai Chernyshevsky - What Is to Be Done?.epub'),
    'Nikolai Chernyshevsky - What Is to Be Done_.epub');
  assert.equal(sanitizeFilename(' ..a/b\\c:d*e"f<g>h|i\u0001j.epub'), 'a_b_c_d_e_f_g_h_ij.epub');
  assert.equal(sanitizeFilename('trailing dots... .epub'), 'trailing dots.epub');
  assert.equal(sanitizeFilename('...'), 'book');
  assert.equal(sanitizeFilename('no extension.'), 'no extension');
  const long = sanitizeFilename('Я'.repeat(80) + '.epub');
  assert.equal(Buffer.byteLength(long), 99);
  assert.ok(long.endsWith('Я.epub'));
});

// --- Size limits -------------------------------------------------------------------

test('a device.json over 8 KB is rejected', () => {
  const ofSize = (size) => {
    const base = Buffer.byteLength(variant((m) => { m.pad = ''; }));
    return variant((m) => { m.pad = 'x'.repeat(size - base); });
  };
  assert.ok(parseManifest(ofSize(8 * 1024)).manifest);
  const over = parseManifest(ofSize(8 * 1024 + 1));
  assert.equal(over.manifest, null);
  assert.match(over.issues[0].message, /8193 bytes; the reader reads at most 8192/);
  assert.throws(() => createReader({ manifest: ofSize(8 * 1024 + 1) }), /would reject this device\.json/);
});

test('a token file over 2 KB reads as signed out', async () => {
  await withCatalog(async ({ fake, sd }) => {
    const reader = createReader({ manifest: CATALOG, sd });
    sd.write(TOKEN_FILE, sized({ auth: { token: fake.seededSession } }, 2 * 1024));
    assert.equal((await reader.browse({ list: 0 })).state, 'browsing');
    assert.deepEqual(reader.issues, []);
    sd.write(TOKEN_FILE, sized({ auth: { token: fake.seededSession } }, 2 * 1024 + 1));
    assert.equal((await reader.browse({ list: 0 })).state, 'signed-out');
    assert.deepEqual(reader.issues.map((i) => [i.kind, i.where]), [['size', 'token.file']]);
  });
});

test('an auth response over 48 KB fails the sign-in', async () => {
  await withCatalog(async ({ sd }) => {
    const at = (size) => createReader({
      manifest: variant((m) => { m.auth.request.url = '{cfg.api}/test/sized-auth/' + size; }),
      sd,
    });
    const ok = at(48 * 1024);
    assert.equal((await ok.signIn()).userCode, 'U');
    assert.deepEqual(ok.issues, []);
    const over = at(48 * 1024 + 1);
    assert.equal((await over.signIn()).error, 'sign-in failed');
    assert.deepEqual(over.issues.map((i) => [i.kind, i.where]), [['size', 'auth.request']]);
  });
});

test('a download-hop response over 48 KB fails the download', async () => {
  await withCatalog(async ({ sd }) => {
    const at = (size) => createReader({
      manifest: variant((m) => { m.download.url = '{cfg.api}/test/sized-link/' + size; }),
      sd,
    });
    const item = { id: 'b1', title: 'War and Peace', author: 'Leo Tolstoy', url: '' };
    const ok = at(48 * 1024);
    assert.match((await ok.download(item)).url, /\/test\/files\/b1\.epub$/);
    const over = at(48 * 1024 + 1);
    assert.equal((await over.download(item)).error, 'download failed');
    assert.deepEqual(over.issues.map((i) => [i.kind, i.where]), [['size', 'download']]);
  }, { signedIn: true });
});

test('a browse response over 1 MB fails the page', async () => {
  await withCatalog(async ({ sd }) => {
    const at = (size) => createReader({
      manifest: variant((m) => { m.browse.url = '{cfg.api}/test/sized-books/' + size; }),
      sd,
    });
    const ok = at(1024 * 1024);
    assert.deepEqual((await ok.browse({ list: 0 })).items.map((i) => i.title), ['War and Peace']);
    const over = at(1024 * 1024 + 1);
    assert.equal((await over.browse({ list: 0 })).state, 'error');
    assert.deepEqual(over.issues.map((i) => [i.kind, i.where]), [['size', 'browse']]);
  }, { signedIn: true });
});

// --- Running a manifest --------------------------------------------------------------

test('a manifest runs sign-in, every list, search and a download against the fake', async () => {
  await withCatalog(async ({ fake, control, sd }) => {
    const reader = createReader({ manifest: CATALOG, sd });

    // Signed out: the list picker goes straight to the device-code sign-in.
    assert.deepEqual(await reader.browse(), { state: 'signing-in' });
    const code = await reader.signIn();
    assert.equal(code.userCode, 'FAKE-1234');
    assert.equal(code.verifyUrl, fake.baseUrl + '/test/device');
    assert.equal(code.interval, 5);
    assert.equal(code.expires, 600);
    assert.equal(code.request.body, 'client_id=fixture');

    assert.equal((await reader.poll()).pending, 'authorization_pending');
    control.approved = true;
    assert.equal((await reader.poll()).token, fake.seededSession);
    assert.deepEqual(JSON.parse(sd.readText(TOKEN_FILE)), { auth: { token: fake.seededSession } });

    // Signed in: the list picker, then each list with paging.
    assert.deepEqual(await reader.browse(), { state: 'lists', lists: ['All books', 'Poetry'] });
    fake.clearRequests();
    const all = await reader.browse({ list: 0 });
    assert.deepEqual(all.items.map((i) => i.title), ['War and Peace', 'Eugene Onegin']);
    assert.deepEqual(all.items[0], { title: 'War and Peace', author: 'Leo Tolstoy', id: 'b1', url: '' });
    assert.equal(all.hasMore, true);
    assert.equal(all.request.url, fake.baseUrl + '/test/books?page=1&limit=3');
    assert.equal(fake.requests[0].headers['session-id'], fake.seededSession);

    const second = await reader.browse({ list: 0, page: 2 });
    assert.deepEqual(second.items.map((i) => i.title), ['Dead Souls', 'The Demon']);
    assert.equal(second.hasMore, true);
    const last = await reader.browse({ list: 0, page: 3 });
    assert.deepEqual(last.items.map((i) => i.title), ['What Is to Be Done?']);
    assert.equal(last.hasMore, false);

    const poetry = await reader.browse({ list: 1 });
    assert.equal(poetry.request.url, fake.baseUrl + '/test/books?genre=poetry&page=1&limit=3');
    assert.deepEqual(poetry.items.map((i) => i.title), ['Eugene Onegin', 'The Demon']);
    assert.equal(poetry.hasMore, false);

    // Search, then a download through the url_path hop.
    const found = await reader.browse({ query: 'to be done' });
    assert.equal(found.request.url, fake.baseUrl + '/test/books?q=to%20be%20done&page=1&limit=3');
    assert.deepEqual(found.items.map((i) => i.id), ['b5']);

    fake.clearRequests();
    const file = await reader.download(found.items[0]);
    assert.equal(file.hop.request.url, fake.baseUrl + '/test/books/b5/link');
    assert.deepEqual(file.hop.request.headers, [['Session-Id', fake.seededSession]]);
    assert.equal(file.url, fake.baseUrl + '/test/files/b5.epub');
    assert.deepEqual(file.headers, []);
    assert.equal(file.filename, 'Nikolai Chernyshevsky - What Is to Be Done_.epub');
    assert.equal(file.dest, '/Books/Litres/Nikolai Chernyshevsky - What Is to Be Done_.epub');
    const md5 = createHash('md5').update(file.dest).digest('hex');
    assert.deepEqual(file.sidecar, {
      path: '/.crosspoint/fixture_' + md5 + '.json',
      body: JSON.stringify({ id: 'b5', dest: file.dest }),
    });
    // The file and its sidecar are on the card. The file request carried none
    // of the hop's headers.
    assert.equal(file.status, 200);
    assert.equal(file.bytes, fileBytes('b5.epub').length);
    assert.deepEqual(sd.read(file.dest), fileBytes('b5.epub'));
    assert.equal(sd.readText(file.sidecar.path), file.sidecar.body);
    assert.deepEqual(fake.requests.map((r) => [r.path, r.headers['session-id']]), [
      ['/foundation/api/test/books/b5/link', fake.seededSession],
      ['/foundation/api/test/files/b5.epub', undefined],
    ]);

    assert.deepEqual(reader.issues, []);
  });
});

test('signed out, the list picker starts device-code sign-in at once, and sends nothing', async () => {
  await withCatalog(async ({ fake, sd }) => {
    fake.clearRequests();
    assert.deepEqual(await createReader({ manifest: CATALOG, sd }).browse(), { state: 'signing-in' });
    // Without device-code sign-in the reader shows its sign-in screen.
    const noAuth = createReader({ manifest: variant((m) => { delete m.auth; }), sd });
    assert.deepEqual(await noAuth.browse(), { state: 'signed-out' });
    const noPoll = createReader({ manifest: variant((m) => { delete m.auth.poll; }), sd });
    assert.deepEqual(await noPoll.browse(), { state: 'signed-out' });
    assert.deepEqual(fake.requests, []);
  });
});

test('signed out, a list, a search or a catalog without lists shows the sign-in screen', async () => {
  await withCatalog(async ({ fake, sd }) => {
    fake.clearRequests();
    const reader = createReader({ manifest: CATALOG, sd });
    assert.deepEqual(await reader.browse({ list: 0 }), { state: 'signed-out' });
    assert.deepEqual(await reader.browse({ list: 1 }), { state: 'signed-out' });
    assert.deepEqual(await reader.browse({ query: 'Onegin' }), { state: 'signed-out' });
    const noLists = createReader({ manifest: variant((m) => { delete m.browse.lists; }), sd });
    assert.deepEqual(await noLists.browse(), { state: 'signed-out' });
    assert.deepEqual(fake.requests, []);
  });
});

test('a poll response matching neither token_path nor error_path is reported', async () => {
  await withCatalog(async ({ control, sd }) => {
    const reader = createReader({
      manifest: variant((m) => {
        m.auth.token_path = 'payload.token';
        m.auth.error_path = 'error.code';
      }),
      sd,
    });
    await reader.signIn();
    assert.equal((await reader.poll()).pending, '');
    // Approved, but the token sits under another path: the reader keeps polling.
    control.approved = true;
    assert.equal((await reader.poll()).pending, '');
    assert.equal(sd.exists(TOKEN_FILE), false);
    assert.deepEqual(reader.issues.map((i) => i.where), ['auth.poll']);
  });
});

test('a User-Agent in the manifest is reported, and the server still sees the reader\'s', async () => {
  await withCatalog(async ({ fake, sd }) => {
    const reader = createReader({
      manifest: variant((m) => { m.auth.poll.headers = { 'User-Agent': 'Plugin/1' }; }),
      sd,
    });
    await reader.signIn();
    fake.clearRequests();
    await reader.poll();
    assert.equal(fake.requests[0].headers['user-agent'], 'CrossPoint');
    assert.deepEqual(reader.issues.map((i) => [i.kind, i.where]), [['header', 'auth.poll.headers.User-Agent']]);
    assert.match(reader.issues[0].message, /sends its own User-Agent: CrossPoint first/);
  });
});

test('wrong browse and download paths are reported', async () => {
  await withCatalog(async ({ sd }) => {
    const reader = createReader({
      manifest: variant((m) => {
        m.browse.fields.title = 'name';
        m.browse.fields.author = 'author';
        m.download.url_path = 'payload.data.link';
      }),
      sd,
    });
    const page = await reader.browse({ list: 0 });
    assert.deepEqual(page.items, []);
    const file = await reader.download({ id: 'b1', title: 'War and Peace', author: '', url: '' });
    assert.equal(file.error, 'download failed');
    assert.deepEqual(reader.issues.map((i) => i.where),
      ['browse.fields.title', 'browse.fields.author', 'download.url_path']);

    const wrongItems = createReader({ manifest: variant((m) => { m.browse.items = 'payload.items'; }), sd });
    await wrongItems.browse({ list: 0 });
    assert.deepEqual(wrongItems.issues.map((i) => i.where), ['browse.items']);
  }, { signedIn: true });
});

test('origins point a manifest with production URLs at the fake', async () => {
  await withCatalog(async ({ fake, sd }) => {
    const production = variant((m) => { m.browse.url = 'https://api.litres.ru/foundation/api/test/books?page={page}&limit=3'; });
    const reader = createReader({ manifest: production, sd, origins: { 'https://api.litres.ru': new URL(fake.baseUrl).origin } });
    const page = await reader.browse({ list: 0 });
    assert.equal(page.request.url, 'https://api.litres.ru/foundation/api/test/books?page=1&limit=3');
    assert.deepEqual(page.items.map((i) => i.id), ['b1', 'b2']);
    await assert.rejects(createReader({ manifest: production, sd }).browse({ list: 0 }), /refused non-loopback host api\.litres\.ru/);
  }, { signedIn: true });
});

test('the reader refuses a file name containing ".."', async () => {
  await withCatalog(async ({ sd }) => {
    const reader = createReader({ manifest: CATALOG, sd });
    const file = await reader.download({ id: 'b1', title: 'Wait.. What', author: 'Anon', url: '' });
    assert.equal(file.error, 'unsafe file name');
    assert.equal(file.filename, 'Anon - Wait.. What.epub');
    assert.deepEqual(reader.issues.map((i) => [i.kind, i.where]), [['filename', 'download.filename']]);
  }, { signedIn: true });
});

test('a dest_dir in the config overrides the manifest folder', async () => {
  await withCatalog(async ({ fake, sd }) => {
    sd.write(CONFIG_FILE, JSON.stringify({ api: fake.baseUrl, dest_dir: 'Books/Mine/' }));
    const reader = createReader({ manifest: CATALOG, sd });
    const file = await reader.download({ id: 'b2', title: 'Eugene Onegin', author: 'Alexander Pushkin', url: '' });
    assert.equal(file.dest, '/Books/Mine/Alexander Pushkin - Eugene Onegin.epub');
  }, { signedIn: true });
});

// --- Downloads ------------------------------------------------------------------------

const ONEGIN = { id: 'b2', title: 'Eugene Onegin', author: 'Alexander Pushkin', url: '' };
const ONEGIN_DEST = '/Books/Litres/Alexander Pushkin - Eugene Onegin.epub';

// The fixture catalog downloading straight from `url`, with its headers.
const direct = (url) => variant((m) => {
  m.download.url = url;
  delete m.download.url_path;
});

test('a download creates the folder and saves the file at dest with the bytes the server sent', async () => {
  await withCatalog(async ({ sd }) => {
    assert.equal(sd.exists('/Books/Litres'), false);
    const reader = createReader({ manifest: CATALOG, sd });
    const file = await reader.download(ONEGIN);
    assert.equal(file.dest, ONEGIN_DEST);
    assert.deepEqual(sd.read(ONEGIN_DEST), fileBytes('b2.epub'));
    assert.equal(sd.isDirectory('/Books/Litres'), true);
    assert.equal(sd.exists(ONEGIN_DEST + '.part'), false);
    assert.deepEqual(reader.issues, []);
  }, { signedIn: true });
});

test('a redirect to another origin is followed without the manifest\'s headers', async () => {
  await withCatalog(async ({ fake, sd }) => {
    const host = addFileRoutes(createFakeLitres());
    await host.listen(0);
    try {
      fake.router.add('GET', '/test/elsewhere/:name', (ctx) => raw({ status: 302, headers: { location: host.baseUrl + '/test/files/' + ctx.params.name } }));
      const reader = createReader({ manifest: direct('{cfg.api}/test/elsewhere/{id}.epub'), sd });
      fake.clearRequests();
      const file = await reader.download(ONEGIN);
      assert.equal(file.status, 200);
      assert.deepEqual(file.headers, [['Session-Id', fake.seededSession]]);
      assert.deepEqual(sd.read(ONEGIN_DEST), fileBytes('b2.epub'));
      assert.equal(fake.requests[0].headers['session-id'], fake.seededSession);
      assert.deepEqual(host.requests.map((r) => [r.path, r.headers['session-id']]), [['/foundation/api/test/files/b2.epub', undefined]]);
    } finally {
      await host.close();
    }
  }, { signedIn: true });
});

test('redirects on the starting origin keep the manifest\'s headers, up to five of them', async () => {
  await withCatalog(async ({ fake, sd }) => {
    fake.clearRequests();
    const five = await createReader({ manifest: direct('{cfg.api}/test/redirect/5/{id}.epub'), sd }).download(ONEGIN);
    assert.equal(five.status, 200);
    assert.deepEqual(sd.read(ONEGIN_DEST), fileBytes('b2.epub'));
    assert.equal(fake.requests.length, 6);
    assert.ok(fake.requests.every((r) => r.headers['session-id'] === fake.seededSession));
  }, { signedIn: true });
});

test('a chain of more than five redirects fails the download', async () => {
  await withCatalog(async ({ fake, sd }) => {
    fake.clearRequests();
    const six = await createReader({ manifest: direct('{cfg.api}/test/redirect/6/{id}.epub'), sd }).download(ONEGIN);
    assert.equal(six.error, 'download failed');
    assert.equal(six.status, 302);
    // The reader stops at the sixth redirect.
    assert.equal(fake.requests.length, 6);
    assert.equal(sd.exists(ONEGIN_DEST), false);
    assert.equal(sd.exists(ONEGIN_DEST + '.part'), false);
  }, { signedIn: true });
});

test('a failed or empty answer keeps the file already there and writes no sidecar', async () => {
  await withCatalog(async ({ sd }) => {
    for (const [code, status] of [['500', 500], ['404', 404], ['401', 401], ['200', 200]]) {
      sd.write(ONEGIN_DEST, 'the copy already on the card');
      const reader = createReader({ manifest: direct('{cfg.api}/test/status/' + code + '/{id}.epub'), sd });
      const file = await reader.download(ONEGIN);
      assert.equal(file.error, 'download failed', code);
      assert.equal(file.status, status);
      assert.equal(sd.readText(ONEGIN_DEST), 'the copy already on the card');
      assert.equal(sd.exists(ONEGIN_DEST + '.part'), false);
      assert.deepEqual([...sd.files.keys()].filter((p) => p.startsWith('/.crosspoint/fixture_')), []);
    }
    // A file URL the reader can't fetch at all.
    const unreachable = createReader({ manifest: direct('http://127.0.0.1:1/{id}.epub'), sd });
    assert.equal((await unreachable.download(ONEGIN)).status, -1);
    assert.equal(sd.readText(ONEGIN_DEST), 'the copy already on the card');
  }, { signedIn: true });
});

test('a failed download carries the detail the reader shows after "Download failed"', async () => {
  await withCatalog(async ({ fake, sd }) => {
    // The file GET: its status only, since the reader discards its body.
    const file = (code) => createReader({ manifest: direct('{cfg.api}/test/status/' + code + '/{id}.epub'), sd }).download(ONEGIN);
    assert.equal((await file('404')).failure, 'HTTP 404');
    assert.equal((await file('200')).failure, '');
    assert.equal((await createReader({ manifest: direct('http://127.0.0.1:1/{id}.epub'), sd }).download(ONEGIN)).failure, '');

    // The url_path request: its status, and a JSON answer's error or message string.
    const answers = {
      text: [403, { error: 'Downloads used up' }],
      message: [404, { error: '', message: 'No such file' }],
      object: [401, { error: { type: 'Unauthorized' } }],
      long: [400, { error: 'Я'.repeat(70) }],
    };
    fake.router.add('GET', '/test/refused/:kind/:id', (ctx) => {
      const [status, doc] = answers[ctx.params.kind];
      return raw({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(doc) });
    });
    const hop = (kind) => createReader({
      manifest: variant((m) => { m.download.url = '{cfg.api}/test/refused/' + kind + '/{id}'; }),
      sd,
    }).download(ONEGIN);
    assert.equal((await hop('text')).failure, 'HTTP 403: Downloads used up');
    assert.equal((await hop('message')).failure, 'HTTP 404: No such file');
    assert.equal((await hop('object')).failure, 'HTTP 401');
    // Cut to 120 bytes, at a character boundary.
    assert.equal((await hop('long')).failure, 'HTTP 400: ' + 'Я'.repeat(60));
    assert.equal(httpFailureDetail(502, 'not json'), 'HTTP 502');
  }, { signedIn: true });
});

test('a url_path answer that is a server path is fetched from the request\'s origin with the download headers', async () => {
  await withCatalog(async ({ fake, sd }) => {
    const path = new URL(fake.baseUrl).pathname;
    fake.router.add('GET', '/test/path-link/:id', (ctx) => ({ data: { url: path + '/test/files/' + ctx.params.id + '.epub' } }), { session: true });
    const reader = createReader({ manifest: variant((m) => { m.download.url = '{cfg.api}/test/path-link/{id}'; }), sd });
    fake.clearRequests();
    const file = await reader.download(ONEGIN);
    assert.equal(file.url, fake.baseUrl + '/test/files/b2.epub');
    assert.deepEqual(file.headers, [['Session-Id', fake.seededSession]]);
    assert.deepEqual(sd.read(ONEGIN_DEST), fileBytes('b2.epub'));
    assert.deepEqual(fake.requests.map((r) => r.headers['session-id']), [fake.seededSession, fake.seededSession]);
    assert.deepEqual(reader.issues, []);
  }, { signedIn: true });
});

test('a token file the reader would save over 2 KB fails the sign-in', async () => {
  await withCatalog(async ({ fake, sd }) => {
    fake.router.add('POST', '/test/device/big-token', () => ({ data: { access_token: 'x'.repeat(2 * 1024) } }));
    const reader = createReader({ manifest: variant((m) => { m.auth.poll.url = '{cfg.api}/test/device/big-token'; }), sd });
    await reader.signIn();
    assert.equal((await reader.poll()).error, 'sign-in failed');
    assert.equal(sd.exists(TOKEN_FILE), false);
    assert.deepEqual(reader.issues.map((i) => [i.kind, i.where]), [['size', 'token.file']]);
  });
});

test('a catalog with one list opens it without the picker', async () => {
  await withCatalog(async ({ fake, sd }) => {
    const one = variant((m) => { m.browse.lists = [{ title: 'All books' }]; });
    assert.equal((await createReader({ manifest: one, sd }).browse()).state, 'signing-in');
    sd.write(TOKEN_FILE, JSON.stringify({ auth: { token: fake.seededSession } }));
    const page = await createReader({ manifest: one, sd }).browse();
    assert.equal(page.state, 'browsing');
    assert.deepEqual(page.items.map((i) => i.id), ['b1', 'b2']);
  });
});

test('a manifest paging with {limit} or {offset} gets the values the firmware gives them', async () => {
  await withCatalog(async ({ sd }) => {
    const sized = createReader({ manifest: variant((m) => { m.browse.url = '{cfg.api}/test/books?page={page}&limit={limit}'; }), sd });
    const page = await sized.browse({ list: 0 });
    assert.equal(new URL(page.request.url).search, '?page=1&limit=2');
    assert.equal(page.items.length, 2);
    assert.equal(page.hasMore, true);
    const offset = createReader({ manifest: variant((m) => { m.browse.url = '{cfg.api}/test/books?offset={offset}&limit={limit}'; }), sd });
    assert.equal(new URL((await offset.browse({ list: 0, page: 2 })).request.url).search, '?offset=2&limit=3');
  }, { signedIn: true });
});

test('a search typed raw into the URL goes out percent-encoded', async () => {
  await withCatalog(async ({ fake, sd }) => {
    const reader = createReader({ manifest: variant((m) => { m.browse.search.url = '{cfg.api}/test/books?q={query_raw}&page={page}&limit=3'; }), sd });
    fake.clearRequests();
    const found = await reader.browse({ query: 'to be done' });
    assert.equal(found.request.url, fake.baseUrl + '/test/books?q=to%20be%20done&page=1&limit=3');
    assert.deepEqual(found.items.map((i) => i.id), ['b5']);
  }, { signedIn: true });
});

test('Library\'s marker and then the sidecar are written only after the file is in place', async () => {
  await withCatalog(async ({ sd }) => {
    const writes = [];
    const { write } = sd;
    // rename() writes its target through write(), so this sees both.
    sd.write = (path, data) => {
      writes.push(path);
      return write(path, data);
    };
    const file = await createReader({ manifest: CATALOG, sd }).download(ONEGIN);
    assert.ok(file.sidecar);
    assert.deepEqual(writes, [ONEGIN_DEST + '.part', ONEGIN_DEST + '.part', ONEGIN_DEST, LIBRARY_MARKER, file.sidecar.path]);
    // The firmware's marker holds nothing.
    assert.equal(sd.readText(LIBRARY_MARKER), '');
  }, { signedIn: true });
});

test('docs/development.md names the pinned firmware commit', () => {
  const docs = readFileSync(new URL('../docs/development.md', import.meta.url), 'utf8');
  const section = docs.slice(docs.indexOf('## Checking device.json'));
  assert.ok(section.includes(FIRMWARE_COMMIT), 'the "Checking device.json" section should name ' + FIRMWARE_COMMIT);
  assert.ok(section.includes('git diff ' + FIRMWARE_COMMIT.slice(0, 7) + ' '), 'the re-check command should start from the pin');
});
