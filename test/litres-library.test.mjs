// The library on litres/plugin.js's card in the CrossPoint web UI: loading
// every text book, which books can be sent, marks for books on the reader,
// search and sending, run in the harness against the fake API.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { COVER_HOSTS, coverAddress } from '../dev/contract-check/registry.mjs';
import { raw } from '../dev/fake-litres/router.mjs';
import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import {
  ARCHIVED, AUDIOBOOK, EPUB_BOOK, FINISHED, NOT_STARTED, PDF_BOOK, READING, TEXT_BOOK, TEXT_BOOK_TYPES, readingState,
} from '../dev/fake-litres/state.mjs';
import { createReader, render, sanitizeFilename } from './harness/device-json.mjs';
import { LIBRARY_MARKER } from './harness/firmware.mjs';
import { fireEvent, loadPlugin } from './harness/sandbox.mjs';
import { createSdCard } from './harness/sdcard.mjs';

const PLUGIN = new URL('../litres/plugin.js', import.meta.url);
const MANIFEST = readFileSync(new URL('../litres/device.json', import.meta.url), 'utf8');
const DEVICE = JSON.parse(MANIFEST);
const PLUGIN_DIR = '/.crosspoint/plugins/litres';
const CONFIG_FILE = PLUGIN_DIR + '/config.json';
const SESSION_FILE = '/.crosspoint/litres-session.json';
const PAGE_FILE = PLUGIN_DIR + '/library-page.json';
const DETAILS_FILE = PLUGIN_DIR + '/book-details.json';
// Every element id the card uses.
const IDS = [
  'litres-account', 'litres-site', 'litres-site-msg', 'litres-address', 'litres-api', 'litres-save', 'litres-restore',
  'litres-settings-msg',
  'litres-signin', 'litres-signout', 'litres-cancel', 'litres-retry',
  'litres-library', 'litres-books-load', 'litres-books-status', 'litres-books-search', 'litres-books-count',
  'litres-books-list', 'litres-books-more', 'litres-books-refresh', 'litres-books-shelf', 'litres-books-sort',
];
const COST = "Each send uses one of the book's downloads on Litres.";
const PRODUCTION = 'https://api.litres.ru/foundation/api';
// Every site's API address on production, litres.ru's first.
const PRODUCTION_APIS = [PRODUCTION, ...['litres.com', 'litres.pl', 'litres.az', 'litres.uz', 'litres-tr.com']
  .map((site) => `https://api.${site}/foundation/api`)];

// Renders the card against a fake, signed in with `sid(fake)` (the seeded
// session by default; none when `sid` is null), with config.json pointing at
// `api(fake)` (the fake itself by default) with `site` (litres.ru by default).
// With `api` set to one of production's addresses, the device sends the
// card's requests on to the fake. The Settings page opens with `hash`, such
// as '#litres-dev'.
// `prepare(fake, sd)` runs before the card renders. `card.calls` records in
// order each relay() as {relay: url, headers}, each fetchToSd() as {fetch:
// url, dest, headers} then {fetched: dest} or {failed: dest}, each
// writeFile() as {write: path}, and each device request as {device: 'METHOD
// url'}, with the card's own URLs.
async function withLibrary(fn, {
  fakeOptions = { generatedBooks: 250 }, sid = (fake) => fake.seededSession, prepare, api, site = 'www.litres.ru', hash = '',
} = {}) {
  const fake = createFakeLitres(fakeOptions);
  await fake.listen(0);
  const container = { innerHTML: '', isConnected: true };
  try {
    const sd = createSdCard();
    sd.write(CONFIG_FILE, JSON.stringify({ api: api ? api(fake) : fake.baseUrl, client_id: '0', site }));
    if (sid) sd.write(SESSION_FILE, JSON.stringify({ sid: sid(fake) }));
    if (prepare) await prepare(fake, sd);
    // The card's timers run 100 times faster, so a sign-in polls every 10 ms.
    const plugin = await loadPlugin(PLUGIN, {
      ids: IDS,
      device: { sd },
      hash,
      globals: { setTimeout: (fn, ms, ...args) => setTimeout(fn, ms / 100, ...args) },
    });
    const calls = [];
    const { relay, fetchToSd } = plugin.api;
    const toFake = (url) => {
      const production = PRODUCTION_APIS.find((address) => url.startsWith(address));
      return production ? fake.baseUrl + url.slice(production.length) : url;
    };
    plugin.api.relay = async (method, url, headers, body) => {
      calls.push({ relay: url, headers });
      return relay(method, toFake(url), headers, body);
    };
    plugin.api.fetchToSd = async (url, dest, headers) => {
      calls.push({ fetch: url, dest, headers });
      try {
        const result = await fetchToSd(toFake(url), dest, headers);
        calls.push({ fetched: dest });
        return result;
      } catch (err) {
        calls.push({ failed: dest });
        throw err;
      }
    };
    // `card.refusals[path] = n` makes the device refuse the next n writes of a
    // path, as it does a request that lost its fields: 400, and nothing written.
    const refusals = {};
    const { writeFile } = plugin.api;
    plugin.api.writeFile = async (path, data) => {
      calls.push({ write: path });
      if (refusals[path] > 0) {
        refusals[path]--;
        throw Object.assign(new Error('/api/plugin-fs 400: bad path'), { status: 400 });
      }
      return writeFile(path, data);
    };
    // `card.failures[path] = n` makes the next n /download reads of a path
    // get no answer.
    const failures = {};
    const deviceFetch = plugin.context.fetch;
    plugin.context.fetch = (input, options = {}) => {
      calls.push({ device: (options.method || 'GET') + ' ' + input });
      const url = new URL(String(input), 'http://crosspoint.local');
      const path = url.pathname === '/download' ? url.searchParams.get('path') : null;
      if (path !== null && failures[path] > 0) {
        failures[path]--;
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      return deviceFetch(input, options);
    };
    const el = (id) => plugin.document.elements[id];
    const card = {
      fake, sd, plugin, container, calls, el, relay, failures, refusals,
      library: () => el('litres-library').innerHTML,
      account: () => el('litres-account').innerHTML,
      session: () => sd.readText(SESSION_FILE),
      links: () => fake.requests.filter((r) => r.path.startsWith('/foundation/api/arts/files/')),
      files: () => fake.requests.filter((r) => r.path.startsWith('/files/')),
      lists: () => fake.requests.filter((r) => r.path.startsWith('/foundation/api/users/me/arts')),
    };
    await plugin.render(container);
    await fn(card);
  } finally {
    container.isConnected = false;
    await fake.close();
  }
}

// Presses Show my books (or Try again) and waits for the load to end.
async function showBooks(card) {
  assert.match(card.library(), /<button id="litres-books-load">(Show my books|Try again)<\/button>/);
  await card.el('litres-books-load').onclick();
}

const decode = (html) => html.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));

// A tag's attributes, as {name: value}.
const attributes = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)(?:="([^"]*)")?/g)]
  .map(([, name, value]) => [name, value === undefined ? '' : decode(value)]));

// The rows the card shows now: the cover's attributes, or null without one,
// what each row says, its second line or null, which buttons it has besides
// Details, the Details button's label, and the paragraphs of its details, or
// null while they are hidden.
function rows(card) {
  const html = card.el('litres-books-list').innerHTML;
  return html.split('<div data-book="').slice(1).map((row) => {
    const image = /<img ([^>]*)>/.exec(row);
    const [, title, author, archived] = /<strong>(.*?)<\/strong>(?: — (.*?))?( <em>\(archived\)<\/em>)?<br>/.exec(row);
    const line = /<span data-status>(.*?)<\/span>/.exec(row)[1];
    const details = / ?<button data-action="details" data-id="[^"]*">(.*?)<\/button>/.exec(line);
    const status = details ? line.replace(details[0], '') : line;
    const about = /<span data-about>(.*?)<\/span><br>/.exec(row);
    const panel = /<div data-details="[^"]*">(.*?)<\/div>/.exec(row);
    return {
      id: decode(row.slice(0, row.indexOf('"'))),
      cover: image ? attributes(image[1]) : null,
      title: decode(title),
      author: author === undefined ? '' : decode(author),
      archived: !!archived,
      about: about ? decode(about[1]) : null,
      onReader: status.includes('<strong>On the reader.</strong>'),
      reason: decode(/<em>(.*?)<\/em>/.exec(status)?.[1] ?? ''),
      actions: [...status.matchAll(/<button data-action="(\w+)" data-id="[^"]*">/g)].map((m) => m[1]),
      text: decode(status.replace(/<[^>]+>/g, '')).trim(),
      detailsButton: details ? details[1] : null,
      details: panel ? [...panel[1].matchAll(/<p>(.*?)<\/p>/g)].map((m) => decode(m[1].replace(/<[^>]+>/g, ''))) : null,
      panel: panel ? panel[1] : null,
    };
  });
}

// Every row, pressing Show more until it goes.
function allRows(card) {
  while (card.el('litres-books-more').hidden === false) card.el('litres-books-more').onclick();
  return rows(card);
}

const rowOf = (card, book) => allRows(card).find((r) => r.id === String(book.id));

// Presses a row's button, as the browser hands the list's click handler the
// button. Returns what the handler returns: the send queue's promise for a send.
function press(card, action, book) {
  const id = String(book.id);
  assert.ok(card.el('litres-books-list').innerHTML.includes(`<button data-action="${action}" data-id="${id}">`),
    `no ${action} button on the row of ${book.title}`);
  const button = { getAttribute: (name) => ({ 'data-action': action, 'data-id': id })[name] };
  return card.el('litres-books-list').onclick({ target: { closest: (selector) => (selector === 'button[data-action]' ? button : null) } });
}

function search(card, text) {
  card.el('litres-books-search').value = text;
  card.el('litres-books-search').oninput();
}

const isText = (book) => TEXT_BOOK_TYPES.includes(book.art_type);
const authorOf = (book) => (book.persons[0] ? book.persons[0].full_name : '');

// The seeded user's text books as the card should list them: "my books" in
// its order, then the archive, the most recently archived first.
function expectedBooks(state) {
  const at = (book) => readingState(state, book).at;
  const archived = (book) => readingState(state, book).state === ARCHIVED;
  const mine = state.library.filter((b) => isText(b) && !archived(b));
  const archive = state.library.filter((b) => isText(b) && archived(b)).sort((a, b) => at(b).localeCompare(at(a)));
  return [...mine, ...archive];
}

// The file name the device.json checker gives a book's download, and where.
function readerName(book) {
  const item = { id: String(book.release_file_id), title: book.title, author: authorOf(book) };
  return sanitizeFilename(render(DEVICE.download.filename, { item }));
}
const readerPath = (book) => DEVICE.download.dest_dir + '/' + readerName(book);

// A book added first to "my books", an own text book in Litres' own format
// unless `fields` say otherwise.
let added = 0;
function addBook(fake, fields) {
  added++;
  const template = fake.state.library.find((b) => b.art_type === TEXT_BOOK);
  const book = { ...structuredClone(template), id: added, release_file_id: 1000 + added, series: [], ...fields };
  fake.state.library.unshift(book);
  return book;
}

// Routes under /proxy that pass the card's requests on to the fake, unless
// `answer(ctx)` gives a reply of its own. Point the card at them with
// `api: (fake) => fake.baseUrl + '/proxy'`.
function proxy(fake, answer = () => null) {
  const pass = async (ctx) => {
    const own = await answer(ctx);
    if (own) return own;
    const query = ctx.query.toString();
    const res = await fetch(fake.baseUrl + ctx.path.slice('/proxy'.length) + (query ? '?' + query : ''), {
      headers: { 'session-id': ctx.headers['session-id'] || '' },
    });
    return raw({ status: res.status, headers: { 'content-type': 'application/json' }, body: Buffer.from(await res.arrayBuffer()) });
  };
  for (const path of ['/users/me', '/users/me/arts', '/users/me/arts/archive', '/users/me/arts/in-progress',
    '/users/me/arts/finished', '/arts/files/:fileId/link', '/arts/:artId', '/arts/:artId/files/grouped']) {
    fake.router.add('GET', '/proxy' + path, pass);
  }
}

// A page of `books` as Litres serves a list, with a next page at `after`.
const pageOf = (books, after) => raw({
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    status: 200,
    error: null,
    payload: { data: books, pagination: { next_page: after ? '/api/users/me/arts?art_groups=1&limit=100&after=' + after : null, previous_page: null } },
  }),
});

// --- Loading -------------------------------------------------------------------

test('signed in, the card offers to show the books and requests no list until asked', async () => {
  await withLibrary(async (card) => {
    assert.match(card.account(), /Signed in as/);
    assert.match(card.library(), /<h3>Your books<\/h3>/);
    assert.match(card.library(), /<button id="litres-books-load">Show my books<\/button>/);
    assert.deepEqual(card.fake.requests.map((r) => r.path), ['/foundation/api/users/me']);
    assert.equal(card.calls.filter((c) => c.fetch).length, 0);
  });
});

test('signed out, or with a session Litres rejects, the card offers no library', async () => {
  await withLibrary(async (card) => {
    assert.match(card.account(), /Not signed in to Litres\./);
    assert.equal(card.library(), '');
  }, { sid: null });
  await withLibrary(async (card) => {
    assert.match(card.account(), /Not signed in to Litres\./);
    assert.equal(card.library(), '');
  }, { sid: () => 'feedfacefeedfacefeedfacefeedface' });
});

// The pages of each list, as a client following each next_page's cursor
// requests them: [path, query, session].
async function pagesOf(fake, paths) {
  const expected = [];
  for (const path of paths) {
    let after = null;
    do {
      const query = { art_groups: '1', limit: '100', ...(after ? { after } : {}) };
      expected.push([path, query, fake.seededSession]);
      const res = await fetch(fake.baseUrl + path + '?' + new URLSearchParams(query), { headers: { 'Session-Id': fake.seededSession } });
      const next = (await res.json()).payload.pagination.next_page;
      after = next ? new URL(next, 'http://next.invalid').searchParams.get('after') : null;
    } while (after);
  }
  return expected;
}

const ALL_LISTS = ['/users/me/arts', '/users/me/arts/archive', '/users/me/arts/in-progress', '/users/me/arts/finished'];

test('Show my books requests my books, the archive, Reading now and Finished at 100 per page with the session', async () => {
  await withLibrary(async (card) => {
    const { fake } = card;
    fake.clearRequests();
    await showBooks(card);
    const sent = card.lists().map((r) => [r.path.slice('/foundation/api'.length), r.query, r.headers['session-id']]);
    const expected = await pagesOf(fake, ALL_LISTS);
    assert.equal(expected.length, 6, '"my books" spans three pages, and each other list one');
    assert.deepEqual(sent, expected);
    // The device fetched each page into the page file with the session.
    const pages = card.calls.filter((c) => c.fetch);
    assert.equal(pages.length, 6);
    assert.ok(pages.every((c) => c.dest === PAGE_FILE && c.headers['Session-Id'] === fake.seededSession));
    assert.deepEqual(card.links(), []);
  });
});

test('Reading now and Finished are followed to their last page, and say what loads', async () => {
  const statuses = [];
  await withLibrary(async (card) => {
    const { fake } = card;
    // Watch the status line as each page is fetched.
    const fetchToSd = card.plugin.api.fetchToSd;
    card.plugin.api.fetchToSd = (url, dest, headers) => {
      statuses.push([new URL(url).pathname, card.el('litres-books-status').textContent]);
      return fetchToSd(url, dest, headers);
    };
    fake.clearRequests();
    await showBooks(card);
    const sent = card.lists().map((r) => [r.path.slice('/foundation/api'.length), r.query, r.headers['session-id']]);
    const expected = await pagesOf(fake, ALL_LISTS);
    assert.deepEqual(sent, expected);
    assert.equal(expected.filter(([path]) => path === '/users/me/arts/in-progress').length, 2, 'Reading now spans two pages');
    assert.equal(statuses.filter(([, text]) => text === 'Loading what you\'ve read...').map(([path]) => path).join(),
      '/foundation/api/users/me/arts/in-progress,/foundation/api/users/me/arts/in-progress,/foundation/api/users/me/arts/finished');
    assert.equal(card.sd.exists(PAGE_FILE), false);
    assert.deepEqual(card.links(), []);
  }, {
    // 120 generated text books being read, so Reading now spans two pages.
    prepare: (fake) => {
      const text = fake.state.library.slice(28).filter((b) => b.art_type === TEXT_BOOK && !b.is_archived).slice(0, 120);
      text.forEach((book, i) => fake.state.readingStates.set(book.id, { state: READING, at: '2026-01-01T00:' + String(Math.floor(i / 60)).padStart(2, '0') + ':' + String(i % 60).padStart(2, '0') }));
    },
  });
});

test('a failed page of Reading now or Finished fails the load, and keeps the session', async () => {
  for (const failing of ['/proxy/users/me/arts/in-progress', '/proxy/users/me/arts/finished']) {
    await withLibrary(async (card) => {
      await showBooks(card);
      assert.match(card.library(), /Your books could not be loaded from Litres\./, failing);
      assert.match(card.library(), /<button id="litres-books-load">Try again<\/button>/, failing);
      assert.match(card.account(), /Signed in as/, failing);
      assert.equal(card.session(), JSON.stringify({ sid: card.fake.seededSession }), failing);
      assert.equal(card.sd.exists(PAGE_FILE), false, failing);
      assert.equal(card.sd.exists(PAGE_FILE + '.part'), false, failing);
    }, {
      api: (fake) => fake.baseUrl + '/proxy',
      prepare: (fake) => proxy(fake, (ctx) => (ctx.path === failing ? raw({ status: 500, body: 'down' }) : null)),
    });
  }
});

test('a book only in Litres\' Reading now or Finished list, outside the library, isn\'t shown', async () => {
  let outside;
  await withLibrary(async (card) => {
    await showBooks(card);
    const shown = allRows(card);
    assert.equal(shown.length, expectedBooks(card.fake.state).length);
    assert.ok(!shown.some((r) => r.id === String(outside.id)));
    assert.deepEqual(card.links(), []);
  }, {
    api: (fake) => fake.baseUrl + '/proxy',
    prepare: (fake) => {
      // A book read through a subscription: in Reading now and Finished, and
      // in neither "my books" nor the archive.
      outside = { ...structuredClone(fake.state.library.find((b) => b.art_type === TEXT_BOOK)), id: 4242, title: 'Read Elsewhere' };
      proxy(fake, async (ctx) => {
        if (ctx.path !== '/proxy/users/me/arts/in-progress' && ctx.path !== '/proxy/users/me/arts/finished') return null;
        const res = await fetch(fake.baseUrl + ctx.path.slice('/proxy'.length) + '?' + ctx.query, { headers: { 'session-id': ctx.headers['session-id'] } });
        const { payload } = await res.json();
        return pageOf([outside, ...payload.data], null);
      });
    },
  });
});

test('the card lists every text book once: my books in order, then the archive marked as archived', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const expected = expectedBooks(card.fake.state);
    const shown = allRows(card);
    assert.deepEqual(shown.map((r) => r.id), expected.map((b) => String(b.id)));
    assert.deepEqual(shown.map((r) => r.archived), expected.map((b) => readingState(card.fake.state, b).state === ARCHIVED));
    assert.ok(expected.some((b) => b.art_type === PDF_BOOK) && expected.some((b) => b.art_type === EPUB_BOOK));
    const audiobooks = new Set(card.fake.state.library.filter((b) => b.art_type === AUDIOBOOK).map((b) => String(b.id)));
    assert.ok(audiobooks.size > 0 && shown.every((r) => !audiobooks.has(r.id)));
    assert.match(card.library(), new RegExp(COST));
    assert.equal(card.el('litres-books-count').textContent, expected.length + ' books.');
    assert.equal(card.el('litres-books-refresh').hidden, false);
    assert.deepEqual(card.links(), []);
  });
});

test('a page over the relay\'s 32 KB loads through the SD card', async () => {
  await withLibrary(async (card) => {
    const url = card.fake.baseUrl + '/users/me/arts?art_groups=1&limit=100';
    await assert.rejects(card.relay('GET', url, { 'Session-Id': card.fake.seededSession }, ''), (err) => err.status === 502);
    await showBooks(card);
    assert.ok(allRows(card).length > 200);
  });
});

test('loading leaves no page file on the SD card, and lists /Litres once', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    assert.equal(card.sd.exists(PAGE_FILE), false);
    assert.equal(card.sd.exists(PAGE_FILE + '.part'), false);
    const device = card.calls.filter((c) => c.device).map((c) => c.device);
    assert.equal(device.filter((d) => d === 'POST /delete').length, 1);
    assert.equal(device.filter((d) => d.startsWith('GET /api/files?path=')).length, 1);
    assert.ok(device.includes('GET /api/files?path=%2FLitres'));
    // Refresh loads again, and lists the folder once more.
    await card.el('litres-books-refresh').onclick();
    assert.equal(card.calls.filter((c) => c.device && c.device.startsWith('GET /api/files?path=')).length, 2);
    assert.equal(card.sd.exists(PAGE_FILE), false);
  });
});

test('a page file that fails to read once is read again, and the library loads', async () => {
  await withLibrary(async (card) => {
    card.failures[PAGE_FILE] = 1;
    await showBooks(card);
    assert.equal(allRows(card).length, expectedBooks(card.fake.state).length);
    // Six pages, one of them read twice, and no page fetched twice.
    assert.equal(card.calls.filter((c) => c.device === 'GET /download?path=' + encodeURIComponent(PAGE_FILE)).length, 7);
    assert.equal(card.lists().length, 6);
    assert.equal(card.sd.exists(PAGE_FILE), false);
  });
});

test('a user without text books is told the library is empty', async () => {
  await withLibrary(async (card) => {
    assert.match(card.account(), /Signed in as/);
    await showBooks(card);
    assert.match(card.library(), /Your Litres library has no text books yet\./);
    assert.match(card.library(), /<button id="litres-books-refresh">Refresh<\/button>/);
    assert.equal(card.el('litres-books-list').innerHTML, '');
  }, { sid: (fake) => fake.sessions.issue({ ...fake.state.user, id: 1 }) });
});

test('a session Litres rejects while loading shows the card as signed out', async () => {
  let sid;
  await withLibrary(async (card) => {
    card.fake.sessions.revoke(sid);
    await showBooks(card);
    assert.match(card.account(), /Not signed in to Litres\./);
    assert.match(card.account(), /<button id="litres-signin">Sign in<\/button>/);
    assert.equal(card.library(), '');
    // The card leaves the session file alone, as on page load.
    assert.equal(card.session(), JSON.stringify({ sid }));
    assert.equal(card.sd.exists(PAGE_FILE), false);
  }, { sid: (fake) => (sid = fake.sessions.issue(fake.state.user)) });
});

test('when pages fail but the session holds, the card offers to try again and keeps the session', async () => {
  // The lists first fail, then don't answer JSON, then work.
  let mode = 'fail';
  await withLibrary(async (card) => {
    assert.match(card.account(), /Signed in as/);
    for (const failing of ['fail', 'text']) {
      mode = failing;
      await showBooks(card);
      assert.match(card.library(), /Your books could not be loaded from Litres\./, failing);
      assert.match(card.library(), /<button id="litres-books-load">Try again<\/button>/, failing);
      assert.match(card.account(), /Signed in as/, failing);
      assert.equal(card.session(), JSON.stringify({ sid: card.fake.seededSession }), failing);
      assert.equal(card.sd.exists(PAGE_FILE), false, failing);
      assert.equal(card.sd.exists(PAGE_FILE + '.part'), false, failing);
    }
    // The not-JSON page was saved, then deleted.
    assert.ok(card.calls.some((c) => c.fetched === PAGE_FILE));
    mode = 'work';
    await showBooks(card);
    assert.equal(allRows(card).length, expectedBooks(card.fake.state).length);
    assert.deepEqual(card.links(), []);
  }, {
    api: (fake) => fake.baseUrl + '/proxy',
    prepare: (fake) => proxy(fake, (ctx) => {
      if (!ctx.path.startsWith('/proxy/users/me/arts') || mode === 'work') return null;
      return mode === 'fail' ? raw({ status: 500, body: 'down' }) : raw({ body: 'not json' });
    }),
  });
});

test('a list stops at a repeated cursor, at a page without books, and after 100 pages', async () => {
  for (const [server, pages] of [['repeats', 2], ['empty', 2], ['endless', 100]]) {
    await withLibrary(async (card) => {
      card.fake.clearRequests();
      await showBooks(card);
      const sent = (path) => card.fake.requests.filter((r) => r.path === '/foundation/api/proxy' + path);
      assert.equal(sent('/users/me/arts').length, pages, server);
      // The archive loads after it, as usual.
      assert.equal(sent('/users/me/arts/archive').length, 1, server);
      assert.ok(allRows(card).length > 0, server);
    }, {
      api: (fake) => fake.baseUrl + '/proxy',
      prepare: (fake) => proxy(fake, (ctx) => {
        if (ctx.path !== '/proxy/users/me/arts') return null;
        const after = ctx.query.get('after');
        const page = after ? Number(after.slice(1)) : 0;
        const book = { ...fake.state.library.find((b) => b.art_type === TEXT_BOOK), id: 5000 + page };
        if (server === 'repeats') return pageOf([book], 'p1');
        if (server === 'empty') return pageOf(page === 0 ? [book] : [], 'p' + (page + 1));
        return pageOf([book], 'p' + (page + 1));
      }),
    });
  }
});

// --- Which books can be sent --------------------------------------------------------

test('each book shows its title and author, and Send only when the card can send it', async () => {
  let noAuthor;
  await withLibrary(async (card) => {
    await showBooks(card);
    const { library } = card.fake.state;
    const reasons = [
      [library.find((b) => b.art_type === PDF_BOOK), 'Not available as EPUB'],
      [library.find((b) => b.is_drm === true), 'DRM-protected'],
      [library.find((b) => b.release_file_id === null), 'No file yet'],
      [library.find((b) => b.my_art_status === 0), 'Not your own book'],
    ];
    for (const [book, reason] of reasons) {
      const row = rowOf(card, book);
      assert.equal(row.reason, reason, book.title);
      assert.deepEqual(row.actions, [], book.title);
    }
    const seeded = library.find((b) => b.art_type === TEXT_BOOK && b.persons.length && b.id > 1000);
    for (const book of [library.find((b) => b.art_type === EPUB_BOOK), seeded]) {
      assert.deepEqual(rowOf(card, book).actions, ['send'], book.title);
      assert.equal(rowOf(card, book).reason, '', book.title);
    }
    for (const book of expectedBooks(card.fake.state).filter((b) => b.persons.length)) {
      const row = rowOf(card, book);
      assert.equal(row.title, book.title);
      assert.equal(row.author, book.persons[0].full_name);
    }
    const row = rowOf(card, noAuthor);
    assert.equal(row.title, 'An Anonymous Tale');
    assert.equal(row.author, '');
    assert.deepEqual(row.actions, ['send']);
    // Remote text is escaped.
    assert.doesNotMatch(card.el('litres-books-list').innerHTML, /<img src=x/);
    assert.ok(allRows(card).some((r) => r.title === '<img src=x onerror=alert(1)>'));
  }, {
    prepare: (fake) => {
      noAuthor = addBook(fake, { title: 'An Anonymous Tale', persons: [] });
      addBook(fake, { title: '<img src=x onerror=alert(1)>' });
    },
  });
});

// --- Covers -----------------------------------------------------------------------

test('each row shows its book\'s cover from the fake\'s origin, lazily and without a referrer', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const origin = new URL(card.fake.baseUrl).origin;
    const shown = rows(card);
    assert.equal(shown.length, 50);
    // The first 50 hold the generated book without a cover, which has none.
    const noCover = card.fake.state.library.find((b) => b.cover_url === null);
    assert.equal(shown.find((r) => r.id === String(noCover.id)).cover, null);
    for (const row of shown.filter((r) => r.id !== String(noCover.id))) {
      assert.ok(row.cover, row.title);
      assert.equal(row.cover.src, `${origin}/pub/c/cover_100/${row.id}.webp`);
      assert.equal(row.cover.alt, '');
      assert.equal(row.cover.loading, 'lazy');
      assert.equal(row.cover.decoding, 'async');
      assert.equal(row.cover.referrerpolicy, 'no-referrer');
      assert.equal(row.cover.width, '48');
    }
    // The fake serves them, and the card asked for none itself.
    for (const row of shown.slice(0, 3)) assert.equal((await fetch(row.cover.src)).status, 200);
    assert.ok(!card.calls.some((c) => String(c.relay || c.fetch || c.device || '').includes('/pub/c/')));
  });
});

test('with production\'s address, covers come from Litres\' cover host, and an absolute address is used as it is', async () => {
  let absolute;
  await withLibrary(async (card) => {
    await showBooks(card);
    const all = allRows(card);
    assert.equal(all.length, expectedBooks(card.fake.state).length);
    assert.equal(rowOf(card, absolute).cover.src, 'https://images.example/covers/1.jpg');
    for (const row of all.filter((r) => r.id !== String(absolute.id) && r.cover)) {
      assert.equal(row.cover.src, `https://cdn.litres.ru/pub/c/cover_100/${row.id}.webp`);
    }
    // The card's own requests went to production's address, which the test
    // sent on to the fake.
    assert.ok(card.calls.filter((c) => c.fetch).every((c) => c.fetch.startsWith(PRODUCTION)));
  }, {
    api: () => PRODUCTION,
    prepare: (fake) => { absolute = addBook(fake, { title: 'An Absolute Cover', cover_url: 'https://images.example/covers/1.jpg' }); },
  });
});

test('a book without a cover, or with a cover address that isn\'t http or https, gets no image', async () => {
  const odd = [];
  await withLibrary(async (card) => {
    await showBooks(card);
    const noCover = card.fake.state.library.find((b) => b.cover_url === null);
    for (const book of [noCover, ...odd]) assert.equal(rowOf(card, book).cover, null, String(book.cover_url));
    // The rest of the row is as usual.
    assert.equal(rowOf(card, noCover).title, noCover.title);
    assert.deepEqual(rowOf(card, noCover).actions, ['send']);
  }, {
    prepare: (fake) => {
      for (const cover of ['javascript:alert(1)', 'data:image/png;base64,AA', '//elsewhere.example/a.jpg', 'ftp://example.org/a.jpg',
        'pub/c/cover/1.jpg', '', 42]) {
        odd.push(addBook(fake, { title: 'Odd cover ' + odd.length, cover_url: cover }));
      }
    },
  });
});

test('a cover that fails to load is hidden, and not asked for again', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const [first, second] = rows(card);
    const image = { tagName: 'IMG', style: {}, getAttribute: (name) => (name === 'data-id' ? first.id : null) };
    fireEvent(card.el('litres-books-list'), 'error', { target: image });
    assert.equal(image.style.display, 'none');
    // Rendered again, as on a search, the row has no image and the next keeps its own.
    search(card, '');
    assert.equal(rows(card)[0].id, first.id);
    assert.equal(rows(card)[0].cover, null);
    assert.equal(rows(card)[1].cover.src, second.cover.src);
    // An error from anything but an image is left alone.
    const script = { tagName: 'SCRIPT', style: {}, getAttribute: () => second.id };
    fireEvent(card.el('litres-books-list'), 'error', { target: script });
    assert.deepEqual(script.style, {});
    assert.ok(rows(card)[1].cover);
  });
});

test('only the rows shown carry a cover, and Show more adds the next ones', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const images = () => (card.el('litres-books-list').innerHTML.match(/<img /g) || []).length;
    const books = expectedBooks(card.fake.state);
    const withCover = (n) => books.slice(0, n).filter((b) => typeof b.cover_url === 'string').length;
    assert.equal(images(), withCover(50));
    card.el('litres-books-more').onclick();
    assert.equal(images(), withCover(100));
    assert.ok(withCover(100) > withCover(50));
  });
});

test('the card\'s cover addresses agree with the contract check\'s copy', async () => {
  // The table, as plugin.js declares it.
  const table = /const COVER_HOSTS = (\{[^}]*\});/.exec(readFileSync(PLUGIN, 'utf8'))[1];
  assert.deepEqual(new Function('return ' + table)(), COVER_HOSTS);
  const addresses = ['/pub/c/cover/1.jpg', '/pub/c/cover/2.png', '/pub/c/cover_415/3.webp', '/static/no_cover.svg',
    'https://images.example/a.jpg', 'http://images.example/b.jpg', 'javascript:alert(1)', '//elsewhere.example/c.jpg',
    'pub/c/cover/4.jpg', '', null];
  for (const api of [(fake) => fake.baseUrl, ...PRODUCTION_APIS.map((address) => () => address)]) {
    let books;
    await withLibrary(async (card) => {
      await showBooks(card);
      for (const book of books) {
        const row = rowOf(card, book);
        assert.equal(row.cover ? row.cover.src : '', coverAddress(book.cover_url, api(card.fake)), String(book.cover_url));
      }
    }, {
      api,
      fakeOptions: {},
      prepare: (fake) => { books = addresses.map((cover, i) => addBook(fake, { title: 'Cover ' + i, cover_url: cover })); },
    });
  }
});

test('with any site\'s API address, covers come from Litres\' cover host, and with the fake\'s from the fake', async () => {
  for (const address of PRODUCTION_APIS) {
    await withLibrary(async (card) => {
      await showBooks(card);
      const shown = rows(card).filter((r) => r.cover);
      assert.ok(shown.length > 10, address);
      for (const row of shown) assert.equal(row.cover.src, `https://cdn.litres.ru/pub/c/cover_100/${row.id}.webp`, address);
      // The card's own requests went to the address, which the test sent on to the fake.
      assert.ok(card.calls.filter((c) => c.fetch).every((c) => c.fetch.startsWith(address + '/')), address);
    }, { api: () => address, fakeOptions: {} });
  }
  await withLibrary(async (card) => {
    await showBooks(card);
    const origin = new URL(card.fake.baseUrl).origin;
    const shown = rows(card).filter((r) => r.cover);
    assert.ok(shown.length > 10);
    for (const row of shown) assert.equal(row.cover.src, `${origin}/pub/c/cover_100/${row.id}.webp`);
  }, { fakeOptions: {} });
});

// --- Series and progress ------------------------------------------------------------

// The seeded books in a reading state, as the fake keeps them.
const inReadingState = (state, wanted) => state.library.filter((b) => TEXT_BOOK_TYPES.includes(b.art_type) &&
  readingState(state, b).state === wanted);

test('a row says how far its book has been read, and "Finished" for a finished one, even below 100', async () => {
  let reading;
  await withLibrary(async (card) => {
    await showBooks(card);
    const { state } = card.fake;
    const progress = (book) => {
      const about = rowOf(card, book).about || '';
      return about.split(' · ').filter((part) => /% read$|^Finished$/.test(part)).join();
    };
    assert.equal(progress(reading), '43% read');
    for (const book of inReadingState(state, READING)) assert.equal(progress(book), Math.floor(book.read_percent) + '% read', book.title);
    const finished = inReadingState(state, FINISHED);
    assert.ok(finished.some((b) => b.read_percent < 100));
    for (const book of finished) assert.equal(progress(book), 'Finished', book.title);
    for (const book of inReadingState(state, NOT_STARTED)) assert.equal(progress(book), '', book.title);
  }, {
    prepare: (fake) => {
      reading = inReadingState(fake.state, READING)[0];
      reading.read_percent = 43;
    },
  });
});

test('progress is a whole percent from 1 to 99 for a book not in Finished', async () => {
  const books = [];
  await withLibrary(async (card) => {
    await showBooks(card);
    assert.deepEqual(books.map((b) => rowOf(card, b).about), ['99% read', '1% read', '99% read', '57% read', null, null]);
  }, {
    fakeOptions: {},
    prepare: (fake) => {
      for (const percent of [99.7, 0.4, 100, 57, 0, null]) books.push(addBook(fake, { title: 'Read ' + percent, read_percent: percent }));
    },
  });
});

test('a row names its book\'s series, with the number when Litres gives one', async () => {
  let unnumberedRead;
  let two;
  await withLibrary(async (card) => {
    await showBooks(card);
    const { library } = card.fake.state;
    const numbered = library.find((b) => b.series.length && b.series[0].art_order === 3);
    assert.equal(rowOf(card, numbered).about.split(' · ')[0], 'Russian Classics, book 3');
    const unnumbered = library.find((b) => b.series.length && b.series[0].art_order === null && b !== unnumberedRead && b !== two);
    assert.equal(rowOf(card, unnumbered).about, 'Pocket Classics');
    assert.equal(rowOf(card, unnumberedRead).about, 'Pocket Classics · 12% read');
    // The first series Litres lists.
    assert.equal(rowOf(card, two).about, 'First Series, book 2');
    // A book in no series, not started: no second line.
    const plain = library.find((b) => !b.series.length && b.read_percent === 0 && TEXT_BOOK_TYPES.includes(b.art_type));
    assert.equal(rowOf(card, plain).about, null);
  }, {
    prepare: (fake) => {
      const { library } = fake.state;
      const series = library.find((b) => b.series.length && b.series[0].art_order === null).series;
      unnumberedRead = addBook(fake, { title: 'Read in a Pocket', series: structuredClone(series), read_percent: 12 });
      const entry = library.find((b) => b.series.length && b.series[0].art_order).series[0];
      two = addBook(fake, {
        title: 'Twice in a Series',
        read_percent: 0,
        series: [{ ...entry, name: 'First Series', art_order: 2 }, { ...entry, name: 'Second', art_order: 5 }],
      });
    },
  });
});

// --- Shelves ------------------------------------------------------------------------

// The options of a select on the card, as [value, label].
function options(card, id) {
  const select = new RegExp(`<select id="${id}">(.*?)</select>`).exec(card.library())[1];
  return [...select.matchAll(/<option value="([^"]*)">(.*?)<\/option>/g)].map(([, value, label]) => [value, decode(label)]);
}

// Chooses an option, as the browser does: the select's value, then change.
function choose(card, id, value) {
  card.el(id).value = value;
  return card.el(id).onchange();
}

const countOf = (n) => n + (n === 1 ? ' book' : ' books');

// The fake's text books on each shelf, in the library's order.
function shelvesOf(state) {
  const books = expectedBooks(state);
  const on = (wanted) => books.filter((book) => readingState(state, book).state === wanted);
  return { all: books, reading: on(READING), unread: on(NOT_STARTED), finished: on(FINISHED), archive: on(ARCHIVED) };
}

test('when the library loads, All is chosen, and each shelf shows how many books it holds', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const expected = shelvesOf(card.fake.state);
    assert.deepEqual(options(card, 'litres-books-shelf'), [
      ['all', `All (${expected.all.length})`],
      ['reading', `Reading now (${expected.reading.length})`],
      ['unread', `Not started (${expected.unread.length})`],
      ['finished', `Finished (${expected.finished.length})`],
      ['archive', `Archive (${expected.archive.length})`],
    ]);
    assert.equal(card.el('litres-books-shelf').value, 'all');
    assert.equal(expected.reading.length + expected.unread.length + expected.finished.length + expected.archive.length,
      expected.all.length);
    assert.ok(expected.reading.length > 0 && expected.finished.length > 0 && expected.archive.length > 0);
  });
});

test('each shelf shows the books of Litres\' list of that name, less archived ones, and Archive the archived ones', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const requests = card.fake.requests.length;
    const calls = card.calls.length;
    for (const [id, books] of Object.entries(shelvesOf(card.fake.state))) {
      choose(card, 'litres-books-shelf', id);
      assert.deepEqual(allRows(card).map((r) => r.id), books.map((b) => String(b.id)), id);
      assert.equal(card.el('litres-books-count').textContent, countOf(books.length) + '.', id);
    }
    // Choosing a shelf sends nothing.
    assert.equal(card.fake.requests.length, requests);
    assert.equal(card.calls.length, calls);
  });
});

test('an archived book in Litres\' Reading now or Finished list is on Archive alone', async () => {
  let reading;
  let finished;
  await withLibrary(async (card) => {
    await showBooks(card);
    const on = (id) => {
      choose(card, 'litres-books-shelf', id);
      return allRows(card).map((r) => r.id);
    };
    for (const book of [reading, finished]) {
      assert.ok(on('archive').includes(String(book.id)), book.title);
      for (const other of ['reading', 'unread', 'finished']) assert.ok(!on(other).includes(String(book.id)), other);
      assert.equal(on('all').filter((id) => id === String(book.id)).length, 1);
    }
    // The archived book Litres counts as finished still says so.
    assert.equal(rowOf(card, finished).about, 'Finished');
  }, {
    api: (fake) => fake.baseUrl + '/proxy',
    prepare: (fake) => {
      [reading, finished] = fake.state.library.filter((b) => b.is_archived && b.my_art_status === 1 && b.art_type === TEXT_BOOK);
      const lists = { '/proxy/users/me/arts/in-progress': reading, '/proxy/users/me/arts/finished': finished };
      proxy(fake, async (ctx) => {
        if (!(ctx.path in lists)) return null;
        const res = await fetch(fake.baseUrl + ctx.path.slice('/proxy'.length) + '?' + ctx.query, {
          headers: { 'session-id': ctx.headers['session-id'] },
        });
        const { payload } = await res.json();
        return pageOf([lists[ctx.path], ...payload.data], null);
      });
    },
  });
});

test('a shelf without books says so', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    assert.deepEqual(options(card, 'litres-books-shelf').find(([id]) => id === 'finished'), ['finished', 'Finished (0)']);
    choose(card, 'litres-books-shelf', 'finished');
    assert.equal(card.el('litres-books-count').textContent, 'No books on this shelf.');
    assert.deepEqual(rows(card), []);
    assert.equal(card.el('litres-books-more').hidden, true);
    // A search there says the same.
    search(card, 'tolstoy');
    assert.equal(card.el('litres-books-count').textContent, 'No books on this shelf.');
  }, {
    // A user who has finished nothing.
    prepare: (fake) => {
      for (const [id, { state }] of fake.state.readingStates) {
        if (state === FINISHED) fake.state.readingStates.set(id, { state: NOT_STARTED, at: null });
      }
    },
  });
});

// --- Sorting ------------------------------------------------------------------------

const idsOf = (books) => books.map((b) => String(b.id));
const shownIds = (card) => allRows(card).map((r) => r.id);

test('Recently acquired is the library\'s order, and Recently read puts Reading now first, then Finished', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    assert.deepEqual(options(card, 'litres-books-sort'),
      [['acquired', 'Recently acquired'], ['read', 'Recently read'], ['title', 'Title'], ['author', 'Author']]);
    assert.equal(card.el('litres-books-sort').value, 'acquired');
    const { state } = card.fake;
    const books = expectedBooks(state);
    assert.deepEqual(shownIds(card), idsOf(books));
    // Each list's own order: the most recently read first.
    const at = (book) => readingState(state, book).at;
    const newestFirst = (wanted) => books.filter((b) => readingState(state, b).state === wanted).sort((a, b) => at(b).localeCompare(at(a)));
    const reading = newestFirst(READING);
    const finished = newestFirst(FINISHED);
    const rest = books.filter((b) => !reading.includes(b) && !finished.includes(b));
    choose(card, 'litres-books-sort', 'read');
    assert.deepEqual(shownIds(card), idsOf([...reading, ...finished, ...rest]));
    choose(card, 'litres-books-sort', 'acquired');
    assert.deepEqual(shownIds(card), idsOf(books));
  });
});

// A library of `books`, [title, author] each, in that order, none of them
// started. An empty author means none.
function libraryOf(fake, books) {
  const template = fake.state.library.find((b) => b.art_type === TEXT_BOOK);
  const library = books.map(([title, author], i) => ({
    ...structuredClone(template),
    id: 7001 + i,
    release_file_id: 8001 + i,
    title,
    persons: author ? [{ ...template.persons[0], full_name: author }] : [],
    series: [],
    read_percent: 0,
  }));
  fake.state.library.splice(0, fake.state.library.length, ...library);
  return library;
}

test('Title sorts numbers by value and ё as е, and Author by name, then title, books without an author last', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const titles = () => allRows(card).map((r) => r.title);
    choose(card, 'litres-books-sort', 'title');
    // In Russian order, Cyrillic before Latin; an untitled book last.
    assert.deepEqual(titles(), ['Абрикос', 'Ежи', 'Елена', 'Ёлка', 'Яблоко', 'Volume 2', 'Volume 10', 'Untitled']);
    choose(card, 'litres-books-sort', 'author');
    assert.deepEqual(allRows(card).map((r) => r.author + ': ' + r.title), [
      'Ёлкин Иван: Яблоко',
      'Anna Testova: Елена',
      'Anna Testova: Volume 2',
      'Anna Testova: Volume 10',
      'Boris Primerov: Ёлка',
      'Boris Primerov: Untitled',
      'vera obraztsova: Ежи',
      ': Абрикос',
    ]);
  }, {
    fakeOptions: {},
    prepare: (fake) => libraryOf(fake, [['Volume 10', 'Anna Testova'], ['Ёлка', 'Boris Primerov'], ['Volume 2', 'Anna Testova'],
      ['Абрикос', ''], ['Ежи', 'vera obraztsova'], ['Елена', 'Anna Testova'], ['', 'Boris Primerov'], ['Яблоко', 'Ёлкин Иван']]),
  });
});

test('books with equal keys keep the library\'s order in every sort', async () => {
  let books;
  await withLibrary(async (card) => {
    await showBooks(card);
    for (const sort of ['acquired', 'read', 'title', 'author']) {
      choose(card, 'litres-books-sort', sort);
      const twins = shownIds(card).filter((id) => [books[0], books[2], books[3]].some((b) => String(b.id) === id));
      assert.deepEqual(twins, idsOf([books[0], books[2], books[3]]), sort);
    }
  }, {
    fakeOptions: {},
    prepare: (fake) => {
      books = libraryOf(fake, [['Same Title', 'Same Author'], ['Another', 'Someone'], ['Same Title', 'Same Author'],
        ['SAME TITLE', 'same author']]);
    },
  });
});

test('a search on a shelf shows that shelf\'s matches in the chosen order, and changing the order keeps both', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const collator = new Intl.Collator('ru', { sensitivity: 'base', numeric: true });
    const fold = (text) => text.toLowerCase().replace(/ё/g, 'е');
    const unread = shelvesOf(card.fake.state).unread.filter((b) => /volume/i.test(b.title));
    assert.ok(unread.length > 50);
    choose(card, 'litres-books-shelf', 'unread');
    search(card, 'volume');
    choose(card, 'litres-books-sort', 'title');
    const byTitle = [...unread].sort((a, b) => collator.compare(fold(a.title), fold(b.title)));
    assert.deepEqual(shownIds(card), idsOf(byTitle));
    assert.equal(card.el('litres-books-count').textContent, `${unread.length} of ${countOf(shelvesOf(card.fake.state).unread.length)} match.`);
    choose(card, 'litres-books-sort', 'author');
    const byAuthor = [...unread].sort((a, b) => collator.compare(fold(authorOf(a)), fold(authorOf(b))) ||
      collator.compare(fold(a.title), fold(b.title)));
    assert.deepEqual(shownIds(card), idsOf(byAuthor));
    // The shelf and the search stay as they were.
    assert.equal(card.el('litres-books-shelf').value, 'unread');
    assert.equal(card.el('litres-books-search').value, 'volume');
  });
});

test('sorting sends no request', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const requests = card.fake.requests.length;
    const calls = card.calls.length;
    for (const sort of ['read', 'title', 'author', 'acquired']) {
      choose(card, 'litres-books-sort', sort);
      allRows(card);
    }
    assert.equal(card.fake.requests.length, requests);
    assert.equal(card.calls.length, calls);
  });
});

// --- Books on the reader -----------------------------------------------------------

test('books whose files are in /Litres under the reader\'s names are marked as on the reader', async () => {
  const marked = [];
  let dots;
  await withLibrary(async (card) => {
    await showBooks(card);
    const onReader = allRows(card).filter((r) => r.onReader).map((r) => r.id).sort();
    assert.deepEqual(onReader, [...marked, dots].map((b) => String(b.id)).sort());
    for (const book of [...marked, dots]) assert.deepEqual(rowOf(card, book).actions, ['send'], book.title);
  }, {
    prepare: (fake, sd) => {
      // Generated own books in Litres' own format, so each row offers Send.
      const generated = fake.state.library.slice(28).filter((b) => b.art_type === TEXT_BOOK && !b.is_drm &&
        b.release_file_id !== null && b.my_art_status === 1);
      const names = generated.map(readerName);
      const sharing = (book) => generated.filter((b, i) => names[i] === readerName(book));
      const cyrillic = generated.find((b) => b.language_code === 'ru' && Buffer.byteLength(readerName(b)) < 100 &&
        sharing(b).length === 1);
      // Long titles that differ only past the cut share one name, on the
      // reader too, so both get the mark.
      const twins = sharing(generated.find((b) => sharing(b).length > 1 && !b.is_archived));
      const long = addBook(fake, { title: 'Повесть о том, как поссорился Иван Иванович с Иваном Никифоровичем' });
      const marks = addBook(fake, { title: 'Who Is to Blame? A Novel: Part One' });
      const anonymous = addBook(fake, { title: 'An Anonymous Tale', persons: [] });
      marked.push(cyrillic, ...twins, long, marks, anonymous);
      for (const book of [cyrillic, twins[0], long, marks, anonymous]) sd.write(readerPath(book), 'a copy');
      assert.ok(Buffer.byteLength(readerName(long)) <= 100 && Buffer.byteLength(readerName(long)) > 90);
      assert.match(readerName(marks), /_ A Novel_ Part One\.epub$/);
      assert.equal(readerName(anonymous), '- An Anonymous Tale.epub');
      // The reader refuses this name, so the card uses its own.
      dots = addBook(fake, { title: 'Wait... What' });
      assert.match(readerName(dots), /Wait\.\.\. What\.epub$/);
      sd.write(DEVICE.download.dest_dir + '/' + readerName(dots).replace(/\.{2,}/g, '_'), 'a copy');
      // Neither a partial file nor an unrelated one marks a book.
      const partial = addBook(fake, { title: 'Only Half There' });
      sd.write(readerPath(partial) + '.part', 'half');
      sd.write('/Litres/Unrelated - Notes.epub', 'x');
      sd.mkdir('/Litres/' + readerName(addBook(fake, { title: 'A Folder' })));
    },
  });
});

test('without a /Litres folder no book is marked and the library loads', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const all = allRows(card);
    assert.equal(all.length, expectedBooks(card.fake.state).length);
    assert.ok(all.every((r) => !r.onReader));
    assert.equal(card.sd.exists('/Litres'), false);
  });
});

// --- Search -----------------------------------------------------------------------

test('the search finds books by part of the author\'s name or the title, and sends nothing', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const requests = card.fake.requests.length;
    const calls = card.calls.length;
    const books = expectedBooks(card.fake.state);
    search(card, 'DOSTOEV');
    const dostoevsky = books.filter((b) => /dostoev/i.test(authorOf(b) + ' ' + b.title));
    assert.ok(dostoevsky.length > 5);
    assert.deepEqual(allRows(card).map((r) => r.id), dostoevsky.map((b) => String(b.id)));
    assert.equal(card.el('litres-books-count').textContent, `${dostoevsky.length} of ${books.length} books match.`);
    search(card, '  selected writings ');
    assert.ok(allRows(card).length > 0 && allRows(card).every((r) => r.title.startsWith('Selected Writings')));
    search(card, '');
    assert.equal(allRows(card).length, books.length);
    assert.equal(card.fake.requests.length, requests);
    assert.equal(card.calls.length, calls);
  });
});

test('мертвые finds Мёртвые души, whatever the case', async () => {
  let souls;
  await withLibrary(async (card) => {
    await showBooks(card);
    for (const text of ['мертвые', 'МЁРТВЫЕ', 'Мёртвые Д']) {
      search(card, text);
      assert.deepEqual(rows(card).map((r) => r.id), [String(souls.id)], text);
    }
  }, { prepare: (fake) => { souls = addBook(fake, { title: 'Мёртвые души' }); } });
});

test('the search shows 50 matches at a time, and says when nothing matches', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const volumes = expectedBooks(card.fake.state).filter((b) => /volume/i.test(b.title));
    assert.ok(volumes.length > 100, volumes.length + ' volumes');
    search(card, 'volume');
    assert.equal(rows(card).length, 50);
    assert.ok(!rows(card).some((r) => r.id === String(volumes[50].id)));
    assert.equal(card.el('litres-books-more').hidden, false);
    card.el('litres-books-more').onclick();
    assert.equal(rows(card)[50].id, String(volumes[50].id));
    assert.equal(rows(card).length, Math.min(100, volumes.length));
    // A new search starts again at 50.
    search(card, 'Volume');
    assert.equal(rows(card).length, 50);
    search(card, 'no such book anywhere');
    assert.deepEqual(rows(card), []);
    assert.equal(card.el('litres-books-count').textContent, 'No book matches your search.');
    assert.equal(card.el('litres-books-more').hidden, true);
  });
});

// --- Sending -----------------------------------------------------------------------

// The first sendable book in "my books" not on the reader, and the others.
const sendable = (card) => expectedBooks(card.fake.state).filter((b) =>
  b.art_type !== PDF_BOOK && !b.is_drm && b.release_file_id !== null && b.my_art_status === 1);

test('Send requests one link with the session, then the file without it, into the reader\'s file', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const { fake } = card;
    const book = sendable(card)[0];
    assert.equal(card.sd.exists('/Litres'), false);
    fake.clearRequests();
    await press(card, 'send', book);
    assert.deepEqual(card.links().map((r) => [r.path, r.query, r.headers['session-id']]),
      [[`/foundation/api/arts/files/${book.release_file_id}/link`, { extension: 'epub' }, fake.seededSession]]);
    assert.equal(card.files().length, 1);
    assert.equal(card.files()[0].headers['session-id'], undefined);
    const fileFetches = card.calls.filter((c) => c.fetch && c.dest.startsWith('/Litres/'));
    assert.deepEqual(fileFetches.map((c) => Object.keys(c.headers)), [[]]);
    // The reader's own download of the same book from the same fake goes to the
    // same file.
    const readerSd = createSdCard({
      [CONFIG_FILE]: JSON.stringify({ api: fake.baseUrl, client_id: '0', site: 'www.litres.ru' }),
      [SESSION_FILE]: JSON.stringify({ sid: fake.seededSession }),
    });
    const download = await createReader({ manifest: MANIFEST, sd: readerSd, pluginDir: PLUGIN_DIR })
      .download({ id: String(book.release_file_id), title: book.title, author: authorOf(book) });
    assert.equal(download.dest, readerPath(book));
    assert.deepEqual(card.sd.read(download.dest), fake.files.epub(book));
    assert.equal(card.sd.exists(download.dest + '.part'), false);
    // The send created the folder.
    assert.equal(card.sd.isDirectory('/Litres'), true);
    const row = rowOf(card, book);
    assert.ok(row.onReader);
    assert.deepEqual(row.actions, ['send']);
  });
});

test('an EPUB book and a book the reader can\'t name are sent too, the latter under the card\'s name', async () => {
  let dots;
  await withLibrary(async (card) => {
    await showBooks(card);
    const epubBook = card.fake.state.library.find((b) => b.art_type === EPUB_BOOK);
    await press(card, 'send', epubBook);
    assert.deepEqual(card.sd.read(readerPath(epubBook)), card.fake.files.epub(epubBook));
    await press(card, 'send', dots);
    const name = 'Wait_ What.epub';
    assert.ok(readerName(dots).endsWith('Wait... What.epub'));
    assert.deepEqual(card.sd.read('/Litres/' + readerName(dots).replace('Wait... What.epub', name)), card.fake.files.epub(dots));
    assert.ok(rowOf(card, dots).onReader);
    assert.equal(card.links().length, 2);
  }, { prepare: (fake) => { dots = addBook(fake, { title: 'Wait... What' }); } });
});

test('Send on a book on the reader asks first: Cancel sends nothing, Send again replaces the file', async () => {
  let book;
  await withLibrary(async (card) => {
    await showBooks(card);
    assert.ok(rowOf(card, book).onReader);
    assert.equal(await press(card, 'send', book), null);
    let row = rowOf(card, book);
    assert.equal(row.text, 'Already on the reader. Sending it again uses another download. Send again Cancel');
    assert.deepEqual(row.actions, ['again', 'cancel']);
    press(card, 'cancel', book);
    row = rowOf(card, book);
    assert.deepEqual(row.actions, ['send']);
    assert.ok(row.onReader);
    assert.deepEqual(card.links(), []);
    assert.equal(card.sd.readText(readerPath(book)), 'the old copy');

    press(card, 'send', book);
    await press(card, 'again', book);
    assert.equal(card.links().length, 1);
    assert.deepEqual(card.sd.read(readerPath(book)), card.fake.files.epub(book));
    assert.ok(rowOf(card, book).onReader);
  }, {
    prepare: (fake, sd) => {
      book = expectedBooks(fake.state)[3];
      sd.write(readerPath(book), 'the old copy');
    },
  });
});

test('sends run one at a time, each link right after the book before it is saved', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const books = sendable(card).slice(0, 3);
    const first = press(card, 'send', books[0]);
    press(card, 'send', books[1]);
    const last = press(card, 'send', books[2]);
    assert.equal(rowOf(card, books[0]).text, 'Sending to the reader...');
    assert.equal(rowOf(card, books[1]).text, 'Waiting to send...');
    assert.deepEqual(rowOf(card, books[1]).actions, []);
    assert.equal(card.el('litres-books-refresh').hidden, true);
    assert.equal(first, last);
    await last;
    const order = card.calls.filter((c) => (c.relay && c.relay.includes('/arts/files/')) || (c.fetched && c.fetched.startsWith('/Litres/')))
      .map((c) => c.relay ? 'link ' + c.relay.match(/files\/(\d+)\//)[1] : 'saved ' + c.fetched);
    assert.deepEqual(order, books.flatMap((b) => ['link ' + b.release_file_id, 'saved ' + readerPath(b)]));
    assert.ok(books.every((b) => rowOf(card, b).onReader));
    assert.equal(card.el('litres-books-refresh').hidden, false);
  });
});

test('when a book\'s downloads are used up, the card says so, keeps the file and the session, and goes on', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const [book, next] = sendable(card);
    await press(card, 'send', book);
    const copy = card.sd.read(readerPath(book));
    press(card, 'send', book);
    const queued = press(card, 'again', book);
    press(card, 'send', next);
    await queued;
    const row = rowOf(card, book);
    assert.match(row.text, /^On the reader\. Sending failed: the book's downloads on Litres are used up\. Send$/);
    assert.deepEqual(row.actions, ['send']);
    assert.deepEqual(card.sd.read(readerPath(book)), copy);
    assert.equal(card.session(), JSON.stringify({ sid: card.fake.seededSession }));
    assert.match(card.account(), /Signed in as/);
    // The next send still ran.
    assert.deepEqual(card.sd.read(readerPath(next)), card.fake.files.epub(next));
    assert.deepEqual(card.links().map((r) => r.path.match(/files\/(\d+)\//)[1]),
      [book, book, next].map((b) => String(b.release_file_id)));
  }, { fakeOptions: { generatedBooks: 250, downloadLimit: 1 } });
});

test('another refused link says Litres refused it, with the status', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const book = sendable(card)[0];
    await press(card, 'send', book);
    assert.match(rowOf(card, book).text, /^Sending failed: Litres refused the download \(HTTP 401\)\. Send$/);
    assert.equal(card.sd.exists(readerPath(book)), false);
    assert.match(card.account(), /Signed in as/);
  }, {
    api: (fake) => fake.baseUrl + '/proxy',
    prepare: (fake) => proxy(fake, (ctx) => (ctx.path.includes('/arts/files/')
      ? raw({ status: 401, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 401, error: { type: 'Unauthorized', code: 'USER_ART_NOT_FOUND' } }) })
      : null)),
  });
});

// Makes the transfers into /Litres fail, as a file host answering 500 does,
// while `failing(n)` holds for the nth of them. Returns the links the card
// asked the device to fetch, in order.
function failTransfers(card, failing) {
  card.fake.router.add('GET', '/test/broken', () => raw({ status: 500, body: 'broken' }));
  const fetchToSd = card.plugin.api.fetchToSd;
  const asked = [];
  card.plugin.api.fetchToSd = (url, dest, headers) => {
    if (!dest.startsWith('/Litres/')) return fetchToSd(url, dest, headers);
    asked.push(url);
    return fetchToSd(failing(asked.length) ? card.fake.baseUrl + '/test/broken' : url, dest, headers);
  };
  return asked;
}

test('a transfer that fails once is fetched again from the same link, and costs no second link', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const book = sendable(card)[0];
    const asked = failTransfers(card, (n) => n === 1);
    await press(card, 'send', book);
    assert.deepEqual(card.sd.read(readerPath(book)), card.fake.files.epub(book));
    assert.ok(rowOf(card, book).onReader);
    assert.equal(card.links().length, 1);
    assert.equal(asked.length, 2);
    assert.equal(asked[1], asked[0]);
  });
});

test('a transfer that fails twice says the send failed and keeps the old copy', async () => {
  let book;
  await withLibrary(async (card) => {
    await showBooks(card);
    const asked = failTransfers(card, () => true);
    press(card, 'send', book);
    await press(card, 'again', book);
    const row = rowOf(card, book);
    assert.equal(row.text, 'On the reader. Sending failed: the file could not be saved. A copy already on the reader stays as it was. Send');
    assert.equal(card.sd.readText(readerPath(book)), 'the old copy');
    assert.equal(card.sd.exists(readerPath(book) + '.part'), false);
    assert.equal(card.links().length, 1);
    assert.equal(asked.length, 2);
    assert.equal(asked[1], asked[0]);
  }, {
    prepare: (fake, sd) => {
      book = expectedBooks(fake.state)[0];
      sd.write(readerPath(book), 'the old copy');
    },
  });
});

test('a library dropped during a failed transfer makes no second try', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const book = sendable(card)[0];
    let signOut;
    const asked = failTransfers(card, () => {
      // Signing out drops the library while the device is still fetching.
      signOut = card.el('litres-signout').onclick();
      return true;
    });
    await press(card, 'send', book);
    await signOut;
    assert.equal(asked.length, 1);
    assert.equal(card.links().length, 1);
    assert.equal(card.sd.exists(readerPath(book)), false);
    assert.equal(card.library(), '');
  });
});

test('once the card leaves the page, the books still waiting get no link', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const books = sendable(card).slice(0, 3);
    const queue = press(card, 'send', books[0]);
    press(card, 'send', books[1]);
    press(card, 'send', books[2]);
    card.container.isConnected = false;
    await queue;
    assert.equal(card.links().length, 1);
    // The transfer already running finishes.
    assert.deepEqual(card.sd.read(readerPath(books[0])), card.fake.files.epub(books[0]));
  });
});

test('a book the card can\'t send never gets a link, even when asked', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const unsendable = expectedBooks(card.fake.state).filter((b) => b.art_type === PDF_BOOK || b.is_drm ||
      b.release_file_id === null || b.my_art_status !== 1);
    assert.equal(unsendable.length, 4);
    for (const book of unsendable) {
      const id = String(book.id);
      const button = { getAttribute: (name) => ({ 'data-action': 'send', 'data-id': id })[name] };
      await card.el('litres-books-list').onclick({ target: { closest: () => button } });
    }
    assert.deepEqual(card.links(), []);
  });
});

// --- The reader's Library ------------------------------------------------------------

// Library lists books from an index it rebuilds on entry while the marker
// exists. The firmware doesn't create the marker after /api/fetch, so each send
// does once its file is saved.

// The card's writes of the marker so far.
const marks = (card) => card.calls.filter((c) => c.write === LIBRARY_MARKER).length;

// What the sends did, in order: each file link, each file saved into /Litres,
// and each write of the marker.
const sendSteps = (card) => card.calls.flatMap((c) => {
  if (c.relay && c.relay.includes('/arts/files/')) return ['link ' + c.relay.match(/files\/(\d+)\//)[1]];
  if (c.fetched && c.fetched.startsWith('/Litres/')) return ['saved ' + c.fetched];
  return c.write === LIBRARY_MARKER ? ['marker'] : [];
});
const sentSteps = (book) => ['link ' + book.release_file_id, 'saved ' + readerPath(book), 'marker'];

test('a send marks Library\'s index stale once, after the book\'s file is saved', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const book = sendable(card)[0];
    assert.equal(card.sd.exists(LIBRARY_MARKER), false);
    await press(card, 'send', book);
    assert.deepEqual(sendSteps(card), sentSteps(book));
    // The same marker the reader's download leaves.
    assert.equal(card.sd.readText(LIBRARY_MARKER), DEVICE.download.sidecar.body);
    assert.ok(rowOf(card, book).onReader);
  });
});

test('sends in a row each mark the index before the next book\'s link', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const books = sendable(card).slice(0, 2);
    press(card, 'send', books[0]);
    await press(card, 'send', books[1]);
    assert.deepEqual(sendSteps(card), books.flatMap(sentSteps));
  });
});

test('Send again, once confirmed, marks the index again', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const book = sendable(card)[0];
    await press(card, 'send', book);
    // As Library's rebuild does.
    card.sd.remove(LIBRARY_MARKER);
    // Asking first writes nothing.
    assert.equal(await press(card, 'send', book), null);
    assert.equal(marks(card), 1);
    await press(card, 'again', book);
    assert.deepEqual(sendSteps(card), [...sentSteps(book), ...sentSteps(book)]);
    assert.ok(card.sd.exists(LIBRARY_MARKER));
  });
});

test('a send that saves no file leaves no Library marker', async () => {
  // Litres refuses the link: the book's downloads are used up.
  await withLibrary(async (card) => {
    await showBooks(card);
    const book = sendable(card)[0];
    await press(card, 'send', book);
    assert.match(rowOf(card, book).text, /^Sending failed: the book's downloads on Litres are used up\./);
    assert.equal(marks(card), 0);
    assert.equal(card.sd.exists(LIBRARY_MARKER), false);
  }, { fakeOptions: { generatedBooks: 250, downloadLimit: 0 } });

  // The file fails on both tries.
  await withLibrary(async (card) => {
    await showBooks(card);
    const book = sendable(card)[0];
    const asked = failTransfers(card, () => true);
    await press(card, 'send', book);
    assert.equal(asked.length, 2);
    assert.match(rowOf(card, book).text, /^Sending failed: the file could not be saved\./);
    assert.equal(marks(card), 0);
    assert.equal(card.sd.exists(LIBRARY_MARKER), false);
  });
});

test('a marker write the device refuses is made again, and the book is marked as on the reader', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const book = sendable(card)[0];
    card.refusals[LIBRARY_MARKER] = 1;
    await press(card, 'send', book);
    assert.deepEqual(sendSteps(card), [...sentSteps(book), 'marker']);
    assert.ok(card.sd.exists(LIBRARY_MARKER));
    assert.ok(rowOf(card, book).onReader);
  });
});

test('when every marker write is refused, the card tries three times, marks the book and goes on', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const [book, next] = sendable(card);
    card.refusals[LIBRARY_MARKER] = 3;
    press(card, 'send', book);
    await press(card, 'send', next);
    // Three tries for the first book, none more, then the next send.
    assert.deepEqual(sendSteps(card), [...sentSteps(book), 'marker', 'marker', ...sentSteps(next)]);
    // The row says nothing of the marker.
    const row = rowOf(card, book);
    assert.ok(row.onReader);
    assert.equal(row.text, 'On the reader. Send');
    assert.deepEqual(card.sd.read(readerPath(next)), card.fake.files.epub(next));
  });
});

test('signing out while a book\'s file is saved still marks the index once the file is in place', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const book = sendable(card)[0];
    const fetchToSd = card.plugin.api.fetchToSd;
    let signOut;
    card.plugin.api.fetchToSd = (url, dest, headers) => {
      // Signing out drops the library while the device is still fetching.
      if (dest.startsWith('/Litres/')) signOut = card.el('litres-signout').onclick();
      return fetchToSd(url, dest, headers);
    };
    await press(card, 'send', book);
    await signOut;
    assert.equal(card.library(), '');
    assert.deepEqual(card.sd.read(readerPath(book)), card.fake.files.epub(book));
    assert.deepEqual(sendSteps(card), sentSteps(book));
    assert.ok(card.sd.exists(LIBRARY_MARKER));
  });
});

test('loading the library, details, signing out and signing in leave the index alone', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    await press(card, 'details', sendable(card)[0]);
    await card.el('litres-signout').onclick();
    const done = card.el('litres-signin').onclick();
    const code = await (async () => {
      for (;;) {
        const pending = card.fake.oauth.pending().at(-1);
        if (pending) return pending.userCode;
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
    })();
    card.fake.oauth.approve(code);
    await done;
    assert.match(card.account(), /Signed in as/);
    // The card wrote the session, and nothing else.
    assert.deepEqual([...new Set(card.calls.filter((c) => c.write).map((c) => c.write))], [SESSION_FILE]);
    assert.equal(card.sd.exists(LIBRARY_MARKER), false);
  }, { fakeOptions: { generatedBooks: 250, deviceInterval: 0 } });
});

// --- Details ------------------------------------------------------------------------

// What the card should show for an annotation of plain <p> paragraphs, as
// the fake's are.
const paragraphsOf = (html) => html.split('</p>').map((p) => decode(p.replace(/<[^>]+>/g, '')).trim()).filter(Boolean);
const sizeOf = (bytes) => (bytes < 1024 * 1024 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB');
const detailsRequests = (card) => card.fake.requests.filter((r) => /^\/foundation\/api(\/proxy)?\/arts\/\d+(\/files\/grouped)?$/.test(r.path));

// The genres the fake gives a book.
async function genresOf(fake, book) {
  const res = await fetch(fake.baseUrl + '/arts/' + book.id);
  return (await res.json()).payload.data.genres.map((g) => g.name);
}

test('Details asks Litres about that book alone, with the session, and shows its annotation, genres, year and EPUB size', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const { fake } = card;
    const book = sendable(card).find((b) => b.art_type === TEXT_BOOK);
    assert.equal(rowOf(card, book).detailsButton, 'Details');
    assert.equal(rowOf(card, book).details, null);
    fake.clearRequests();
    const before = card.calls.length;
    const load = press(card, 'details', book);
    assert.deepEqual(rowOf(card, book).details, ['Loading details...']);
    assert.equal(rowOf(card, book).detailsButton, 'Hide details');
    await load;
    assert.deepEqual(fake.requests.map((r) => [r.path, r.headers['session-id']]), [
      [`/foundation/api/arts/${book.id}`, fake.seededSession],
      [`/foundation/api/arts/${book.id}/files/grouped`, fake.seededSession],
    ]);
    // Both came through the details file.
    const fetched = card.calls.slice(before).filter((c) => c.fetch);
    assert.equal(fetched.length, 2);
    assert.ok(fetched.every((c) => c.dest === DETAILS_FILE && c.headers['Session-Id'] === fake.seededSession));
    const genres = await genresOf(fake, book);
    assert.deepEqual(rowOf(card, book).details, [
      ...paragraphsOf(fake.details.annotation(book)),
      'Genres: ' + genres.join(', '),
      'Written: ' + book.date_written_at.slice(0, 4),
      'EPUB file: ' + sizeOf(fake.files.epub(book).length),
    ]);
    // No file link, and no download counted.
    assert.deepEqual(card.links(), []);
    assert.ok(fake.state.library.every((b) => fake.files.downloads(b.id) === 0));
    assert.equal(card.sd.exists(DETAILS_FILE), false);
    assert.equal(card.sd.exists(DETAILS_FILE + '.part'), false);
  });
});

test('hiding a book\'s details and showing them again sends no request', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const book = sendable(card)[0];
    await press(card, 'details', book);
    const shown = rowOf(card, book).details;
    const requests = card.fake.requests.length;
    const calls = card.calls.length;
    assert.equal(press(card, 'details', book), null);
    assert.equal(rowOf(card, book).details, null);
    assert.equal(rowOf(card, book).detailsButton, 'Details');
    assert.equal(press(card, 'details', book), null);
    assert.deepEqual(rowOf(card, book).details, shown);
    // Searching and sorting keep them too.
    search(card, book.title);
    choose(card, 'litres-books-sort', 'title');
    assert.deepEqual(rowOf(card, book).details, shown);
    assert.equal(card.fake.requests.length, requests);
    assert.equal(card.calls.length, calls);
  });
});

test('an EPUB book shows its EPUB\'s size, a PDF book says it has none, and every book offers Details', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const { library } = card.fake.state;
    const epubBook = library.find((b) => b.art_type === EPUB_BOOK);
    await press(card, 'details', epubBook);
    assert.equal(rowOf(card, epubBook).details.at(-1), 'EPUB file: ' + sizeOf(card.fake.files.epub(epubBook).length));
    const pdf = library.find((b) => b.art_type === PDF_BOOK);
    await press(card, 'details', pdf);
    assert.equal(rowOf(card, pdf).details.at(-1), 'No EPUB file');
    const noFile = library.find((b) => b.release_file_id === null);
    await press(card, 'details', noFile);
    assert.equal(rowOf(card, noFile).details.at(-1), 'No EPUB file');
    // Every book offers Details, books the card can't send after their reason.
    const opened = [epubBook, pdf, noFile];
    for (const book of expectedBooks(card.fake.state)) {
      assert.equal(rowOf(card, book).detailsButton, opened.includes(book) ? 'Hide details' : 'Details', book.title);
    }
    for (const book of [pdf, library.find((b) => b.is_drm)]) {
      const html = card.el('litres-books-list').innerHTML;
      const row = html.slice(html.indexOf(`<div data-book="${book.id}"`));
      assert.match(row, /<em>[^<]+<\/em> <button data-action="details"/, book.title);
    }
    assert.deepEqual(card.links(), []);
  });
});

test('markup in an annotation shows as text in paragraphs, and adds nothing to the page', async () => {
  const books = [];
  await withLibrary(async (card) => {
    await showBooks(card);
    const [markup, references] = books;
    card.fake.details.annotations.set(markup.id, '<p>One</p><img src=x onerror=alert(1)><a href="#">two</a> &quot;three&quot;');
    card.fake.details.annotations.set(references.id,
      '<div>&laquo;Quoted&raquo; &#8212; &#x41;&amp;B&nbsp;C</div><ul><li>first</li><li>second<br>third</li></ul>' +
      '<!-- <p>hidden</p> --><p>&unknown; &#0; &lt;b&gt;</p>');
    await press(card, 'details', markup);
    await press(card, 'details', references);
    assert.deepEqual(rowOf(card, markup).details.slice(0, 2), ['One', 'two "three"']);
    const panel = rowOf(card, markup).panel;
    assert.doesNotMatch(panel, /<img|<a |onerror|href/);
    assert.deepEqual(rowOf(card, references).details.slice(0, 5), ['«Quoted» — A&B C', 'first', 'second', 'third', '&unknown; � <b>']);
    assert.doesNotMatch(rowOf(card, references).panel, /<b>|<li>|<ul>|hidden/);
  }, {
    fakeOptions: {},
    prepare: (fake) => {
      books.push(addBook(fake, { title: 'Marked Up' }), addBook(fake, { title: 'Full of References' }));
    },
  });
});

test('a failed details request says so and offers Try again, which loads them, and keeps the session', async () => {
  let failing = '';
  await withLibrary(async (card) => {
    await showBooks(card);
    const book = sendable(card)[0];
    for (const which of ['/arts/', '/files/grouped']) {
      failing = which;
      await press(card, which === '/arts/' ? 'details' : 'details-again', book);
      assert.deepEqual(rowOf(card, book).details, ['Couldn\'t load the details from Litres.', 'Try again'], which);
      assert.match(rowOf(card, book).panel, /<button data-action="details-again" data-id="\d+">Try again<\/button>/);
      assert.equal(card.session(), JSON.stringify({ sid: card.fake.seededSession }));
      assert.match(card.account(), /Signed in as/);
      assert.equal(card.sd.exists(DETAILS_FILE), false, which);
      assert.equal(card.sd.exists(DETAILS_FILE + '.part'), false, which);
    }
    // The card asked Litres nothing about the session.
    assert.equal(card.fake.requests.filter((r) => r.path === '/foundation/api/proxy/users/me').length, 1);
    failing = '';
    await press(card, 'details-again', book);
    assert.equal(rowOf(card, book).details.at(-1), 'EPUB file: ' + sizeOf(card.fake.files.epub(book).length));
    assert.equal(card.sd.exists(DETAILS_FILE), false);
  }, {
    api: (fake) => fake.baseUrl + '/proxy',
    prepare: (fake) => proxy(fake, (ctx) => {
      if (!failing || !ctx.path.startsWith('/proxy/arts/')) return null;
      const files = ctx.path.endsWith('/files/grouped');
      return (failing === '/files/grouped') === files ? raw({ status: 500, body: 'down' }) : null;
    }),
  });
});

test('details of two books asked for at once load one after the other, each its own', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const { library } = card.fake.state;
    const own = sendable(card)[0];
    const epubBook = library.find((b) => b.art_type === EPUB_BOOK);
    await Promise.all([press(card, 'details', own), press(card, 'details', epubBook)]);
    assert.equal(rowOf(card, own).details.at(-1), 'EPUB file: ' + sizeOf(card.fake.files.epub(own).length));
    assert.equal(rowOf(card, epubBook).details.at(-1), 'EPUB file: ' + sizeOf(card.fake.files.epub(epubBook).length));
    assert.deepEqual(detailsRequests(card).map((r) => r.path.replace(/\d+/, 'ID')), [
      '/foundation/api/arts/ID', '/foundation/api/arts/ID/files/grouped', '/foundation/api/arts/ID', '/foundation/api/arts/ID/files/grouped',
    ]);
    assert.deepEqual(detailsRequests(card).map((r) => r.path.match(/\d+/)[0]), [own, own, epubBook, epubBook].map((b) => String(b.id)));
  });
});

// --- The library's lifetime --------------------------------------------------------

test('signing out drops the library, and signing in again offers it anew', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    assert.ok(rows(card).length > 0);
    await card.el('litres-signout').onclick();
    assert.equal(card.library(), '');
    // Sign in again on the card.
    const done = card.el('litres-signin').onclick();
    const code = await (async () => {
      for (;;) {
        const pending = card.fake.oauth.pending().at(-1);
        if (pending) return pending.userCode;
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
    })();
    card.fake.oauth.approve(code);
    await done;
    assert.match(card.account(), /Signed in as/);
    assert.match(card.library(), /<button id="litres-books-load">Show my books<\/button>/);
  }, { fakeOptions: { generatedBooks: 250, deviceInterval: 0 } });
});

test('signing out drops loaded details with the library', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const book = sendable(card)[0];
    await press(card, 'details', book);
    assert.ok(rowOf(card, book).details.length > 1);
    await card.el('litres-signout').onclick();
    assert.equal(card.library(), '');
    // Signed in again, the library loads anew without them.
    const done = card.el('litres-signin').onclick();
    const code = await (async () => {
      for (;;) {
        const pending = card.fake.oauth.pending().at(-1);
        if (pending) return pending.userCode;
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
    })();
    card.fake.oauth.approve(code);
    await done;
    await showBooks(card);
    assert.equal(rowOf(card, book).details, null);
    assert.equal(rowOf(card, book).detailsButton, 'Details');
    const before = detailsRequests(card).length;
    await press(card, 'details', book);
    assert.equal(detailsRequests(card).length, before + 2);
  }, { fakeOptions: { generatedBooks: 250, deviceInterval: 0 } });
});

test('saving another API address drops the library', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    card.el('litres-api').value = 'http://127.0.0.1:9/foundation/api';
    await card.el('litres-save').onclick();
    assert.equal(card.library(), '');
    assert.match(card.account(), /Not signed in to Litres\./);
  }, { hash: '#litres-dev' });
});

test('signing out while sends wait stops them', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const books = sendable(card).slice(0, 3);
    const queue = press(card, 'send', books[0]);
    press(card, 'send', books[1]);
    const signOut = card.el('litres-signout').onclick();
    await Promise.all([queue, signOut]);
    assert.equal(card.links().length, 1);
    assert.equal(card.library(), '');
  });
});

test('while the card can\'t check the session, it offers no library', async () => {
  await withLibrary(async (card) => {
    assert.match(card.account(), /Could not check your Litres session/);
    assert.equal(card.library(), '');
  }, { prepare: (fake) => fake.close() });
});

// --- The Litres site ----------------------------------------------------------------

// Presses Sign in on the card, approves the code once the fake has issued it,
// and waits for the sign-in to end.
async function signInOnCard(card) {
  const done = card.el('litres-signin').onclick();
  for (;;) {
    const pending = card.fake.oauth.pending().at(-1);
    if (pending) {
      card.fake.oauth.approve(pending.userCode);
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  await done;
}

for (const site of ['www.litres.ru', 'litres.pl']) {
  test(`with ${site} chosen, every request of a session on the card carries it in Client-Host, and the book's file none`, async () => {
    await withLibrary(async (card) => {
      const { fake } = card;
      await signInOnCard(card);
      assert.match(card.account(), /Signed in as/);
      await showBooks(card);
      const book = sendable(card)[0];
      await press(card, 'details', book);
      await press(card, 'send', book);
      assert.ok(rowOf(card, book).onReader);
      await card.el('litres-signout').onclick();
      assert.match(card.account(), /Signed out\./);

      const files = fake.requests.filter((r) => r.path.startsWith('/files/'));
      assert.equal(files.length, 1);
      assert.equal(files[0].headers['client-host'], undefined);
      const api = fake.requests.filter((r) => !r.path.startsWith('/files/'));
      assert.equal(api.length + files.length, fake.requests.length);
      // Each kind of request the card sends to Litres.
      for (const path of ['/oauth/authorize-device', '/oauth/token', '/users/me', '/users/me/arts', '/users/me/arts/archive',
        '/users/me/arts/in-progress', '/users/me/arts/finished', `/arts/${book.id}`, `/arts/${book.id}/files/grouped`,
        `/arts/files/${book.release_file_id}/link`, '/auth/logout']) {
        assert.ok(api.some((r) => r.path === '/foundation/api' + path), path);
      }
      assert.deepEqual(api.filter((r) => r.headers['client-host'] !== site).map((r) => r.path), []);
    }, { sid: null, site, fakeOptions: { deviceInterval: 0 } });
  });
}

// Chooses a site on the card, as the browser does: the select's value, then
// change.
function chooseSite(card, host) {
  card.el('litres-site').value = host;
  return card.el('litres-site').onchange();
}

test('choosing another site drops the library and offers it again, and loading it asks for that site, with its names', async () => {
  await withLibrary(async (card) => {
    const { fake } = card;
    await showBooks(card);
    const war = fake.state.library.find((b) => b.title === 'War and Peace');
    assert.equal(rowOf(card, war).author, 'Leo Tolstoy');
    fake.clearRequests();
    await chooseSite(card, 'litres.pl');
    assert.match(card.library(), /<button id="litres-books-load">Show my books<\/button>/);
    assert.doesNotMatch(card.library(), /litres-books-list/);
    assert.match(card.account(), /Signed in as/);
    assert.equal(card.session(), JSON.stringify({ sid: fake.seededSession }));
    assert.deepEqual(fake.requests, []);

    await showBooks(card);
    const lists = card.lists();
    assert.ok(lists.length >= 4);
    assert.deepEqual(lists.filter((r) => r.headers['client-host'] !== 'litres.pl').map((r) => r.path), []);
    assert.equal(rowOf(card, war).author, 'Lew Tołstoj');
    assert.equal(rowOf(card, war).title, 'War and Peace');
    // Every row has its author's litres.pl name.
    for (const book of expectedBooks(fake.state)) {
      assert.notEqual(rowOf(card, book).author, authorOf(book), book.title);
    }
  }, { fakeOptions: {} });
});

test('choosing another site stops the sends that haven\'t started, and ignores what comes back late', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const books = sendable(card).slice(0, 3);
    const queue = press(card, 'send', books[0]);
    press(card, 'send', books[1]);
    press(card, 'send', books[2]);
    await Promise.all([queue, chooseSite(card, 'litres.com')]);
    assert.equal(card.links().length, 1);
    assert.match(card.library(), /<button id="litres-books-load">Show my books<\/button>/);
  });
});

test('choosing the site already chosen keeps the library as it is', async () => {
  await withLibrary(async (card) => {
    await showBooks(card);
    const library = card.library();
    assert.match(library, /<div id="litres-books-list">/);
    const requests = card.fake.requests.length;
    await chooseSite(card, 'www.litres.ru');
    assert.equal(card.library(), library);
    assert.ok(rows(card).length > 0);
    assert.equal(card.el('litres-site-msg').textContent, '');
    assert.equal(card.sd.exists('/.crosspoint/litres-site.json'), false);
    assert.equal(card.fake.requests.length, requests);
  }, { fakeOptions: {} });
});
