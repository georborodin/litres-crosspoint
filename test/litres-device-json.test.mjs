// The plugin's device.json and config.json, run through the device.json checker
// against the fake API the way the reader runs them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { PLUGIN_CLIENT_ID } from '../dev/fake-litres/routes/oauth.mjs';
import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import { ARCHIVED, AUDIOBOOK, EPUB_BOOK, FINISHED, NOT_STARTED, PDF_BOOK, READING, TEXT_BOOK, readingState } from '../dev/fake-litres/state.mjs';
import { createReader, parseManifest } from './harness/device-json.mjs';
import { LIBRARY_MARKER, MAX_MANIFEST_SIZE, MAX_PAGE_SIZE, MAX_TOKEN_FILE_SIZE, pagingOf } from './harness/firmware.mjs';
import { createSdCard } from './harness/sdcard.mjs';

const CONFIG = readFileSync(new URL('../litres.crosspoint-plugin/config.json', import.meta.url), 'utf8');
const MANIFEST = readFileSync(new URL('../litres.crosspoint-plugin/device.json', import.meta.url), 'utf8');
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

// The headers that tell Litres the plugin sent a request.
const IDENTITY = [['App-Id', '196'], ['Device-Type', 'CROSSPOINT']];
const identityOf = (request) => IDENTITY.map(([name]) => request.headers[name.toLowerCase()]);

const signedIn = (sd, sid) => sd.write(SESSION_FILE, JSON.stringify({ sid }));

// The books in a reading state, the most recently read first.
function inState(state, wanted) {
  const at = (book) => readingState(state, book).at;
  return state.library.filter((b) => readingState(state, b).state === wanted).sort((a, b) => at(b).localeCompare(at(a)));
}

// The reader's three lists: what each requests, the seeded user's books it
// holds, in its order, and the reading state that puts a generated book in it.
const PRODUCTION_API = 'https://api.litres.ru/foundation/api';
const LISTS = [
  { title: 'Recent', path: '/users/me/arts', books: (state) => state.library.filter((b) => readingState(state, b).state !== ARCHIVED), state: NOT_STARTED },
  { title: 'Reading now', path: '/users/me/arts/in-progress', books: (state) => inState(state, READING), state: READING },
  { title: 'Finished', path: '/users/me/arts/finished', books: (state) => inState(state, FINISHED), state: FINISHED },
];

// --- Settings ----------------------------------------------------------------

test('the plugin\'s config.json holds production\'s API, the client Litres registered for the plugin and litres.ru', () => {
  const config = JSON.parse(CONFIG);
  assert.deepEqual(Object.keys(config).sort(), ['api', 'client_id', 'site']);
  const api = new URL(config.api);
  assert.equal(api.protocol, 'https:');
  assert.equal(config.api, 'https://api.litres.ru/foundation/api');
  assert.equal(config.client_id, '1334724024');
  assert.equal(PLUGIN_CLIENT_ID, config.client_id);
  // litres.ru as Litres expects it in Client-Host.
  assert.equal(config.site, 'www.litres.ru');
  // The reader reads config files of at most 2 KB.
  assert.ok(Buffer.byteLength(CONFIG) <= MAX_TOKEN_FILE_SIZE);
});

// --- Sign-in -----------------------------------------------------------------

test('the reader signs in with a device code and stores only the session id', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    // Signed out, opening the plugin asks for a code at once.
    assert.deepEqual(await reader.browse(), { state: 'signing-in' });

    const code = await reader.signIn();
    assert.match(code.userCode, /^[A-Z2-9]{6}$/);
    // The link and QR code open the approval page with the code filled in.
    assert.equal(code.verifyUrl, `http://${new URL(fake.baseUrl).host}/connect?code=${code.userCode}`);
    assert.equal(code.request.url, 'https://api.litres.ru/foundation/api/oauth/authorize-device');
    assert.equal(code.request.body, 'client_id=' + PLUGIN_CLIENT_ID);
    assert.deepEqual(code.request.headers, [['Content-Type', 'application/x-www-form-urlencoded'], ['Client-Host', 'www.litres.ru'], ...IDENTITY]);

    const pending = await reader.poll();
    assert.equal(pending.status, 403);
    assert.equal(pending.pending, 'AuthorizationPendingError');
    assert.equal(pending.request.url, 'https://api.litres.ru/foundation/api/oauth/token');
    assert.equal(pending.request.body,
      'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code&device_code=' + code.deviceCode + '&client_id=' + PLUGIN_CLIENT_ID);
    assert.equal(sd.exists(SESSION_FILE), false);

    fake.oauth.approve(code.userCode);
    const done = await reader.poll();
    assert.match(done.token, /^[0-9a-f]{32}$/);
    assert.equal(sd.readText(SESSION_FILE), JSON.stringify({ sid: done.token }));
    assert.equal(fake.sessions.lookup(done.token), fake.state.user);

    // Signed in, the reader offers the lists, and Recent opens with the new session.
    assert.equal((await reader.browse()).state, 'lists');
    const recent = await reader.browse({ list: 0 });
    assert.equal(recent.state, 'browsing');
    assert.deepEqual(recent.request.headers, [['Session-Id', done.token], ['Client-Host', 'www.litres.ru'], ...IDENTITY]);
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
  // A server that doesn't register the plugin's client_id refuses it.
  await withReader(async ({ sd, reader }) => {
    const res = await reader.signIn();
    assert.equal(res.error, 'sign-in failed');
    assert.equal(res.status, 401);
    assert.equal(sd.exists(SESSION_FILE), false);
  }, { clients: {} });
});

// --- The lists ------------------------------------------------------------------------

// The item the reader shows for a book. Its id is the book's file, for the download,
// and empty for a book without one.
const item = (b) => ({ title: b.title, author: b.persons[0].full_name, id: String(b.release_file_id ?? ''), url: '' });
// The books the reader lists: Litres' own format and EPUB books.
const READER_TYPES = [TEXT_BOOK, EPUB_BOOK];
const isShown = (b) => READER_TYPES.includes(b.art_type);

test('signed in, the reader offers Recent, Reading now and Finished, and sends nothing yet', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    fake.clearRequests();
    assert.deepEqual(await reader.browse(), { state: 'lists', lists: ['Recent', 'Reading now', 'Finished'] });
    assert.deepEqual(fake.requests, []);
    assert.deepEqual(reader.issues, []);
  });
});

test('signed out, opening the plugin goes straight to sign-in', async () => {
  await withReader(async ({ fake, reader }) => {
    fake.clearRequests();
    assert.deepEqual(await reader.browse(), { state: 'signing-in' });
    assert.deepEqual(fake.requests, []);
  });
});

for (const [i, list] of LISTS.entries()) {
  test(`${list.title} asks for its first page by number and shows its first books of the two types, with titles and authors`, async () => {
    await withReader(async ({ fake, sd, reader }) => {
      signedIn(sd, fake.seededSession);
      fake.clearRequests();
      const page = await reader.browse({ list: i });
      assert.equal(page.state, 'browsing');
      // Litres' own format and EPUB books, 16 a page, and one more, which
      // tells whether page 2 exists.
      assert.equal(page.request.url, `${PRODUCTION_API}${list.path}?art_types=0&art_types=24&page=1&page_size=16&limit=17`);
      assert.deepEqual(page.request.headers, [['Session-Id', fake.seededSession], ['Client-Host', 'www.litres.ru'], ...IDENTITY]);
      assert.deepEqual(fake.requests.map((r) => [r.path, r.search]),
        [[`/foundation/api${list.path}`, 'art_types=0&art_types=24&page=1&page_size=16&limit=17']]);
      assert.equal(fake.requests[0].query.art_groups, undefined);

      const shown = list.books(fake.state).filter(isShown);
      assert.ok(shown.length > 0);
      assert.deepEqual(page.items, shown.slice(0, 16).map(item));
      assert.equal(page.hasMore, shown.length > 16);
      assert.deepEqual(reader.issues, []);
    });
  });
}

test('Recent shows its 16 most recently acquired books of the two types and a next page, and page 2 the rest and none', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const recent = LISTS[0].books(fake.state).filter(isShown);
    assert.ok(recent.length > 16 && recent.length <= 32, recent.length + ' books of the two types');
    const first = await reader.browse({ list: 0 });
    assert.deepEqual(first.items, recent.slice(0, 16).map(item));
    assert.equal(first.hasMore, true);
    const second = await reader.browse({ list: 0, page: 2 });
    assert.equal(second.request.url, `${PRODUCTION_API}/users/me/arts?art_types=0&art_types=24&page=2&page_size=16&limit=17`);
    assert.deepEqual(second.items, recent.slice(16).map(item));
    assert.equal(second.hasMore, false);
    // Page 1 again, as the reader's previous page asks for it.
    assert.deepEqual((await reader.browse({ list: 0, page: 1 })).items, first.items);
    assert.deepEqual(reader.issues, []);
  });
});

// Moves `count` of the generated books, which are neither being read nor
// finished, into `state`, each read or archived before every seeded book.
function moveGenerated(fake, count, state) {
  const seeded = createFakeLitres().state.library.length;
  const free = fake.state.library.slice(seeded)
    .filter((b) => b.art_type === TEXT_BOOK && readingState(fake.state, b).state !== ARCHIVED &&
      readingState(fake.state, b).state !== READING && readingState(fake.state, b).state !== FINISHED);
  free.slice(0, count).forEach((book, n) => {
    const at = new Date(Date.UTC(2020, 0, 1) - n * 3600_000).toISOString().slice(0, 19);
    fake.state.readingStates.set(book.id, { state, at });
  });
}

// Moves the generated PDF book to the top of `list`: the most recently
// acquired book in Recent, and read after every seeded book in the others.
// Returns the book.
function movePdf(fake, list) {
  const { state } = fake;
  const pdf = state.library.find((b) => b.art_type === PDF_BOOK);
  if (list.state === NOT_STARTED) {
    state.library.splice(state.library.indexOf(pdf), 1);
    state.library.unshift(pdf);
  }
  state.readingStates.set(pdf.id, { state: list.state, at: list.state === NOT_STARTED ? null : '2026-10-01T00:00:00' });
  assert.equal(list.books(state)[0], pdf, list.title);
  return pdf;
}

// Every page of the reader's list `i`, one after another. Each page but the
// last holds 16 books.
async function allPages(reader, i, title) {
  const shown = [];
  for (let number = 1; ; number++) {
    const page = await reader.browse({ list: i, page: number });
    assert.equal(page.state, 'browsing');
    assert.ok(page.items.length === 16 || !page.hasMore, `${title} page ${number}`);
    shown.push(...page.items);
    if (!page.hasMore) return shown;
  }
}

test('every list\'s pages, one after another, hold each of its books of the two types once, in its order, and the PDF book on none', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    moveGenerated(fake, 30, READING);
    moveGenerated(fake, 30, FINISHED);
    // The PDF book at the top of each list in turn.
    for (const [i, list] of LISTS.entries()) {
      const pdf = movePdf(fake, list);
      const books = list.books(fake.state).filter(isShown);
      assert.ok(books.length > 32, `${list.title}: ${books.length} books of the two types`);
      const shown = await allPages(reader, i, list.title);
      assert.deepEqual(shown, books.map(item), list.title);
      assert.ok(!shown.some((it) => it.id === String(pdf.release_file_id)), list.title);
    }
    assert.deepEqual(reader.issues, []);
  }, { generatedBooks: 150 });
});

test('with the PDF book among Recent\'s first 16, page 1 still holds 16 books of the two types, and page 2 starts after its last', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    movePdf(fake, LISTS[0]);
    const recent = LISTS[0].books(fake.state).filter(isShown);
    const first = await reader.browse({ list: 0 });
    assert.deepEqual(first.items, recent.slice(0, 16).map(item));
    assert.equal(first.hasMore, true);
    const second = await reader.browse({ list: 0, page: 2 });
    assert.deepEqual(second.items[0], item(recent[16]));
    assert.deepEqual(reader.issues, []);
  }, { generatedBooks: 8 });
});

test('the generated EPUB book is listed', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const epub = fake.state.library.find((b) => b.art_type === EPUB_BOOK);
    assert.ok((await allPages(reader, 0, 'Recent')).some((it) => it.id === String(epub.release_file_id)));
    assert.deepEqual(reader.issues, []);
  }, { generatedBooks: 8 });
});

test('a list of exactly 16 books of the two types has no next page, and one of 17 a page 2 of one book', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const reading = () => LISTS[1].books(fake.state).filter(isShown);
    moveGenerated(fake, 16 - reading().length, READING);
    assert.equal(reading().length, 16);
    const full = await reader.browse({ list: 1 });
    assert.equal(full.items.length, 16);
    assert.equal(full.hasMore, false);

    moveGenerated(fake, 1, READING);
    const first = await reader.browse({ list: 1 });
    assert.equal(first.hasMore, true);
    const second = await reader.browse({ list: 1, page: 2 });
    assert.deepEqual(second.items, [item(reading()[16])]);
    assert.equal(second.hasMore, false);
  }, { generatedBooks: 40 });
});

test('every list asks for as many books a page as the reader shows, and one more', () => {
  // The firmware has no {page_size} placeholder, so page_size is written in
  // each URL. A larger one than the reader's gets 422 for limit below it,
  // and a smaller one makes pages overlap. limit is written too: with {page}
  // and {limit}, CrossPoint 2.0.0 and later make {limit} page_size and offer
  // a next page after every full page, so a list of 16 books would end in an
  // empty page. With {page} alone, the 17th book shows that a next page
  // exists, as {limit} did before 2.0.0.
  const device = JSON.parse(MANIFEST);
  assert.ok(device.browse.page_size >= 1 && device.browse.page_size <= MAX_PAGE_SIZE, String(device.browse.page_size));
  const urls = [device.browse.url, ...device.browse.lists.map((list) => list.url).filter(Boolean)];
  assert.equal(urls.length, 3);
  for (const url of urls) {
    assert.ok(!url.includes('{limit}'), url);
    assert.equal(pagingOf(url), 'page-number', url);
    const query = new URL(url.replace('{cfg.api}', 'https://api.invalid')).searchParams;
    assert.equal(query.get('page_size'), String(device.browse.page_size), url);
    assert.equal(query.get('page'), '{page}', url);
    assert.equal(query.get('limit'), String(device.browse.page_size + 1), url);
  }
});

test('every list asks for the book types the web UI card can send, and no art group', () => {
  // EPUB_TYPES, as plugin.js declares it.
  const declared = /const EPUB_TYPES = (\[[^\]]*\]);/.exec(readFileSync(new URL('../litres.crosspoint-plugin/plugin.js', import.meta.url), 'utf8'))[1];
  const epubTypes = new Function('return ' + declared)();
  assert.deepEqual(epubTypes, READER_TYPES);
  const device = JSON.parse(MANIFEST);
  const urls = [device.browse.url, ...device.browse.lists.map((list) => list.url).filter(Boolean)];
  assert.equal(urls.length, 3);
  for (const url of urls) {
    const query = new URL(url.replace('{cfg.api}', 'https://api.invalid')).searchParams;
    assert.deepEqual(query.getAll('art_types'), epubTypes.map(String), url);
    assert.equal(query.has('art_groups'), false, url);
  }
});

test('no audiobook appears in any list', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const audio = new Set(fake.state.library.filter((b) => b.art_type === AUDIOBOOK).map((b) => String(b.id)));
    for (const [i, list] of LISTS.entries()) {
      // Each list holds an audiobook among the books the reader would show.
      assert.ok(list.books(fake.state).slice(0, 16).some((b) => b.art_type === AUDIOBOOK), list.title);
      const page = await reader.browse({ list: i });
      assert.ok(page.items.length > 0);
      assert.ok(page.items.every((it) => !audio.has(it.id)), list.title);
    }
    assert.deepEqual(reader.issues, []);
  });
});

// The release_file_ids on every page of each of the reader's lists.
async function shownIds(reader) {
  const ids = [];
  for (const [i, list] of LISTS.entries()) ids.push(...(await allPages(reader, i, list.title)).map((it) => it.id));
  return new Set(ids);
}

test('no list shows a book the user archived, on any page, and one taken out of the archive shows again', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    moveGenerated(fake, 30, ARCHIVED);
    const archived = fake.state.library.filter((b) => isShown(b) && readingState(fake.state, b).state === ARCHIVED);
    assert.ok(archived.length > 30, archived.length + ' archived books of the two types');
    const shown = await shownIds(reader);
    assert.deepEqual(archived.filter((b) => shown.has(String(b.release_file_id))).map((b) => b.title), []);
    // Taken out of the archive on Litres, a book is in Recent again.
    const [back] = archived;
    fake.state.readingStates.set(back.id, { state: NOT_STARTED, at: null });
    back.is_archived = false;
    assert.ok((await allPages(reader, 0, 'Recent')).some((it) => it.id === String(back.release_file_id)));
    assert.deepEqual(reader.issues, []);
  }, { generatedBooks: 150 });
});

test('a book being read, once archived, leaves Reading now', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const [book] = LISTS[1].books(fake.state).filter(isShown);
    assert.deepEqual((await reader.browse({ list: 1 })).items[0], item(book));
    fake.state.readingStates.set(book.id, { state: ARCHIVED, at: '2026-10-01T00:00:00' });
    book.is_archived = true;
    assert.ok(!(await reader.browse({ list: 1 })).items.some((it) => it.id === String(book.release_file_id)));
    assert.ok(!(await shownIds(reader)).has(String(book.release_file_id)));
    assert.deepEqual(reader.issues, []);
  });
});

test('a user without books gets three empty lists, not errors', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.sessions.issue({ ...fake.state.user, id: 1 }));
    for (const i of LISTS.keys()) {
      const page = await reader.browse({ list: i });
      assert.equal(page.state, 'browsing');
      assert.deepEqual(page.items, []);
      assert.equal(page.hasMore, false);
    }
    assert.deepEqual(reader.issues, []);
  });
});

test('a session Litres rejects sends the reader from a list back to sign-in', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    const sid = fake.sessions.issue(fake.state.user);
    signedIn(sd, sid);
    assert.equal((await reader.browse({ list: 0 })).state, 'browsing');
    fake.sessions.revoke(sid);
    // The picker sends nothing, so the revoked session shows once a list opens.
    assert.equal((await reader.browse()).state, 'lists');
    for (const i of LISTS.keys()) {
      const page = await reader.browse({ list: i });
      assert.equal(page.state, 'signed-out');
      assert.equal(page.status, 403);
    }
    assert.deepEqual(reader.issues, []);
  });
});

test('an emptied session file reads as signed out', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    sd.write(SESSION_FILE, '{}');
    fake.clearRequests();
    assert.deepEqual(await reader.browse(), { state: 'signing-in' });
    assert.deepEqual(await reader.browse({ list: 0 }), { state: 'signed-out' });
    assert.deepEqual(fake.requests, []);
    assert.deepEqual(reader.issues, []);
  });
});

// --- Downloads ------------------------------------------------------------------------

// The first book in Recent, as the fake holds it.
const firstRecent = (fake) => LISTS[0].books(fake.state).find((b) => b.art_type === TEXT_BOOK);
const linkRequests = (fake) => fake.requests.filter((r) => r.path.startsWith('/foundation/api/arts/files/'));

test('browsing the three lists requests no file link, and nothing from the archive', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    fake.clearRequests();
    await reader.browse();
    for (const i of LISTS.keys()) await reader.browse({ list: i });
    assert.deepEqual(fake.requests.map((r) => r.path), LISTS.map((l) => '/foundation/api' + l.path));
    assert.ok(!fake.requests.some((r) => r.path.endsWith('/archive')));
    assert.deepEqual(reader.issues, []);
  });
});

test('selecting a book requests one EPUB link with the session, and fetches the file without it', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const book = firstRecent(fake);
    const page = await reader.browse({ list: 0 });
    assert.equal(page.items[0].id, String(book.release_file_id));
    fake.clearRequests();
    const file = await reader.download(page.items[0]);

    assert.equal(file.hop.request.url, `${PRODUCTION_API}/arts/files/${book.release_file_id}/link?extension=epub`);
    assert.deepEqual(file.hop.request.headers, [['Session-Id', fake.seededSession], ['Client-Host', 'www.litres.ru'], ...IDENTITY]);
    assert.deepEqual(fake.requests.map((r) => [r.path, r.query, r.headers['session-id']]), [
      [`/foundation/api/arts/files/${book.release_file_id}/link`, { extension: 'epub' }, fake.seededSession],
      [new URL(file.url).pathname, {}, undefined],
    ]);
    assert.equal(fake.files.downloads(book.id), 1);

    assert.equal(file.dest, `/Litres/${book.persons[0].full_name} - ${book.title}.epub`);
    assert.equal(file.status, 200);
    assert.deepEqual(sd.read(file.dest), fake.files.epub(book));
    assert.deepEqual(reader.issues, []);
  });
});

test('selecting a book again requests a second link and replaces the file', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const book = firstRecent(fake);
    const [selected] = (await reader.browse({ list: 0 })).items;
    const first = await reader.download(selected);
    sd.write(first.dest, 'an older copy');
    fake.clearRequests();
    const again = await reader.download(selected);
    assert.equal(again.dest, first.dest);
    assert.equal(linkRequests(fake).length, 1);
    assert.equal(fake.files.downloads(book.id), 2);
    assert.deepEqual(sd.read(first.dest), fake.files.epub(book));
    assert.deepEqual(reader.issues, []);
  });
});

test('once a book\'s downloads are used up, selecting it fails, and the file and the session stay', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const book = firstRecent(fake);
    const [selected] = (await reader.browse({ list: 0 })).items;
    const first = await reader.download(selected);
    assert.equal(first.status, 200);
    const session = sd.readText(SESSION_FILE);

    const refused = await reader.download(selected);
    assert.equal(refused.error, 'download failed');
    assert.equal(refused.hop.status, 401);
    assert.deepEqual(sd.read(first.dest), fake.files.epub(book));
    assert.equal(sd.readText(SESSION_FILE), session);
    assert.equal(fake.files.downloads(book.id), 1);
    // The reader stays signed in.
    assert.equal((await reader.browse({ list: 0 })).state, 'browsing');
    assert.deepEqual(reader.issues, []);
  }, { downloadLimit: 1 });
});

test('a Cyrillic title and author stay Cyrillic in the file name', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const book = firstRecent(fake);
    book.title = 'Война и мир';
    book.persons[0].full_name = 'Лев Толстой';
    const [selected] = (await reader.browse({ list: 0 })).items;
    assert.deepEqual([selected.title, selected.author], ['Война и мир', 'Лев Толстой']);
    const file = await reader.download(selected);
    assert.equal(file.dest, '/Litres/Лев Толстой - Война и мир.epub');
    assert.deepEqual(sd.read(file.dest), fake.files.epub(book));
    assert.deepEqual(reader.issues, []);
  });
});

test('characters a file name can\'t hold become _, and a long name is cut to 100 bytes', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const book = firstRecent(fake);
    book.title = 'Who Is to Blame? Part: One';
    book.persons[0].full_name = 'Alexander Herzen';
    let [selected] = (await reader.browse({ list: 0 })).items;
    assert.equal((await reader.download(selected)).dest, '/Litres/Alexander Herzen - Who Is to Blame_ Part_ One.epub');

    // Cyrillic letters take two bytes each.
    book.title = 'Повесть '.repeat(12).trim();
    book.persons[0].full_name = 'Иван Тургенев';
    [selected] = (await reader.browse({ list: 0 })).items;
    const file = await reader.download(selected);
    const name = file.dest.slice('/Litres/'.length);
    assert.ok(Buffer.byteLength(name) <= 100, Buffer.byteLength(name) + ' bytes');
    assert.ok(name.startsWith('Иван Тургенев - Повесть') && name.endsWith('.epub'), name);
    assert.deepEqual(sd.read(file.dest), fake.files.epub(book));
    assert.deepEqual(reader.issues, []);
  });
});

// --- Library ----------------------------------------------------------------------------

// Library lists books from an index it rebuilds on entry while the marker
// exists. The firmware creates the marker once a downloaded book's file is in
// place, so device.json writes none.

test('selecting a book writes its file and then the firmware\'s Library marker, and nothing else', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const [selected] = (await reader.browse({ list: 0 })).items;
    const writes = [];
    const { write } = sd;
    // rename() writes its target through write(), so this sees both.
    sd.write = (path, data) => {
      writes.push(path);
      return write(path, data);
    };
    const file = await reader.download(selected);
    assert.equal(file.status, 200);
    assert.equal(file.sidecar, null);
    assert.deepEqual(writes, [file.dest + '.part', file.dest + '.part', file.dest, LIBRARY_MARKER]);
    // The firmware's marker holds nothing.
    assert.equal(sd.readText(LIBRARY_MARKER), '');
    assert.deepEqual(reader.issues, []);
  });
});

test('selecting a book again marks the index again', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const [selected] = (await reader.browse({ list: 0 })).items;
    await reader.download(selected);
    // As Library's rebuild does.
    sd.remove(LIBRARY_MARKER);
    const again = await reader.download(selected);
    assert.equal(again.status, 200);
    assert.ok(sd.exists(LIBRARY_MARKER));
    assert.deepEqual(reader.issues, []);
  });
});

test('a download that fails leaves no Library marker', async () => {
  // Litres refuses the link: the book's downloads are used up.
  await withReader(async ({ fake, sd, reader }) => {
    signedIn(sd, fake.seededSession);
    const [selected] = (await reader.browse({ list: 0 })).items;
    const refused = await reader.download(selected);
    assert.equal(refused.error, 'download failed');
    assert.equal(refused.hop.status, 401);
    assert.equal(sd.exists(LIBRARY_MARKER), false);
    assert.deepEqual(reader.issues, []);
  }, { downloadLimit: 0 });

  // Litres issues the link, but the file can't be fetched: this reader
  // reaches the fake at Litres' address only, not at the link's.
  await withReader(async ({ fake, sd }) => {
    signedIn(sd, fake.seededSession);
    const origin = new URL(fake.baseUrl).origin;
    const reader = createReader({
      manifest: MANIFEST,
      sd,
      pluginDir: PLUGIN_DIR,
      origins: { 'https://api.litres.ru': origin, [origin]: 'http://127.0.0.1:1' },
    });
    const [selected] = (await reader.browse({ list: 0 })).items;
    const failed = await reader.download(selected);
    assert.equal(failed.error, 'download failed');
    assert.equal(failed.hop.status, 200);
    assert.equal(failed.status, -1);
    assert.equal(sd.exists(failed.dest), false);
    assert.equal(sd.exists(LIBRARY_MARKER), false);
    assert.deepEqual(reader.issues, []);
  });
});

test('device.json stays under the reader\'s 8 KB limit', () => {
  assert.ok(Buffer.byteLength(MANIFEST) <= MAX_MANIFEST_SIZE, Buffer.byteLength(MANIFEST) + ' bytes');
  assert.deepEqual(parseManifest(MANIFEST, PLUGIN_DIR).issues, []);
});

// --- The Litres site ------------------------------------------------------------------

// config.json with another site, as the web UI card writes it.
const withSite = (sd, site) => sd.write(PLUGIN_DIR + '/config.json', JSON.stringify({ ...JSON.parse(CONFIG), site }));

for (const site of ['www.litres.ru', 'litres.pl']) {
  test(`with ${site} chosen, every request to Litres carries it in Client-Host and the plugin's identity, and the book's file neither`, async () => {
    await withReader(async ({ fake, sd, reader }) => {
      if (site !== 'www.litres.ru') withSite(sd, site);
      const code = await reader.signIn();
      assert.ok((await reader.poll()).pending);
      fake.oauth.approve(code.userCode);
      assert.ok((await reader.poll()).token);
      for (const i of LISTS.keys()) assert.equal((await reader.browse({ list: i })).state, 'browsing');
      const [book] = (await reader.browse({ list: 0 })).items;
      assert.equal((await reader.download(book)).status, 200);

      const sent = fake.requests.map((r) => [r.path.replace(/\/files\/\w+$/, '/files/<token>'), r.headers['client-host']]);
      assert.deepEqual(sent, [
        ['/foundation/api/oauth/authorize-device', site],
        ['/foundation/api/oauth/token', site],
        ['/foundation/api/oauth/token', site],
        ...LISTS.map((list) => ['/foundation/api' + list.path, site]),
        ['/foundation/api/users/me/arts', site],
        [`/foundation/api/arts/files/${book.id}/link`, site],
        ['/files/<token>', undefined],
      ]);
      for (const r of fake.requests) {
        assert.deepEqual(identityOf(r), r.path.startsWith('/files/') ? [undefined, undefined] : ['196', 'CROSSPOINT'], r.path);
      }
      assert.deepEqual(reader.issues, []);
    });
  });
}

test('with litres.pl chosen, a downloaded book is named after its author as litres.pl gives the name', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    withSite(sd, 'litres.pl');
    signedIn(sd, fake.seededSession);
    const page = await reader.browse({ list: 0 });
    const selected = page.items.find((it) => it.title === 'War and Peace');
    assert.equal(selected.author, 'Lew Tołstoj');
    const file = await reader.download(selected);
    assert.equal(file.dest, '/Litres/Lew Tołstoj - War and Peace.epub');
    const book = fake.state.library.find((b) => b.title === 'War and Peace');
    assert.deepEqual(sd.read(file.dest), fake.files.epub(book));
    // litres.ru's name, the default, gives another file.
    assert.equal(sd.exists('/Litres/Leo Tolstoy - War and Peace.epub'), false);
    assert.deepEqual(reader.issues, []);
  });
});

// --- The plugin's identity ------------------------------------------------------------

// Every object in device.json that names a URL, with where it is: a request,
// or a list, which is sent with browse's headers.
function requestsIn(node, where = [], headers = undefined) {
  if (!node || typeof node !== 'object') return [];
  const own = node.headers || headers;
  const here = typeof node.url === 'string' ? [{ where: where.join('.'), url: node.url, headers: own || {} }] : [];
  return [...here, ...Object.entries(node).flatMap(([key, value]) => requestsIn(value, [...where, key], own))];
}

test('every request to the Litres API in device.json carries the plugin\'s identity, as strings', () => {
  const requests = requestsIn(JSON.parse(MANIFEST)).filter((r) => r.url.startsWith('{cfg.api}'));
  assert.deepEqual(requests.map((r) => r.where),
    ['browse', 'browse.lists.1', 'browse.lists.2', 'download', 'auth.request', 'auth.poll']);
  // The firmware sends a header whose value isn't a string empty.
  const without = requests.filter((r) => !IDENTITY.every(([name, value]) => r.headers[name] === value));
  assert.deepEqual(without.map((r) => r.where), [], 'requests without App-Id "196" and Device-Type "CROSSPOINT"');
});

test('the reader\'s identity is the card\'s', () => {
  // IDENTITY, as plugin.js declares it.
  const declared = /const IDENTITY = (\{[^}]*\});/.exec(readFileSync(new URL('../litres.crosspoint-plugin/plugin.js', import.meta.url), 'utf8'))[1];
  assert.deepEqual(Object.entries(new Function('return ' + declared)()), IDENTITY);
});

test('the identity isn\'t a setting: config.json can\'t change what the reader sends', async () => {
  await withReader(async ({ fake, sd, reader }) => {
    const config = { ...JSON.parse(CONFIG), app_id: '115', device_type: 'OTHER', 'App-Id': '115', 'Device-Type': 'OTHER' };
    sd.write(PLUGIN_DIR + '/config.json', JSON.stringify(config));
    const code = await reader.signIn();
    fake.oauth.approve(code.userCode);
    assert.ok((await reader.poll()).token);
    const [book] = (await reader.browse({ list: 0 })).items;
    assert.equal((await reader.download(book)).status, 200);
    const api = fake.requests.filter((r) => r.path.startsWith('/foundation/api/'));
    assert.equal(api.length, 4);
    for (const r of api) assert.deepEqual(identityOf(r), ['196', 'CROSSPOINT'], r.path);
    assert.deepEqual(reader.issues, []);
  });
});
