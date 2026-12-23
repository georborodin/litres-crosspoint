// npm run simulator:check -- [--reader-only] [--plugin <dir>]
// Runs the plugin on the simulator without a window, against a fake API it
// starts, through the device scenarios of sign-in, of the reader's library, of
// the card's library and of the Litres site: on the reader, and on the web UI
// card in headless Chrome. In between it opens CrossPoint's Library, which must
// list the books the plugin put on the card. Saves screenshots and the
// simulator's logs, and exits 0 only when every step passes. The browser is in
// English but for one step, in Russian. See
// docs/development.md, "Running in the simulator".
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

import { sanitizeFilename } from '../../test/harness/device-json.mjs';
import { LIBRARY_MARKER } from '../../test/harness/firmware.mjs';
import { IDENTITY } from '../contract-check/registry.mjs';
import { PLUGIN_CLIENT_ID } from '../fake-litres/routes/oauth.mjs';
import { createFakeLitres } from '../fake-litres/server.mjs';
import { personsOn } from '../fake-litres/sites.mjs';
import { ARCHIVED, FINISHED, NOT_STARTED, PDF_BOOK, READING, TEXT_BOOK, TEXT_BOOK_TYPES, readingState } from '../fake-litres/state.mjs';
import { findChrome, launchBrowser } from './browser.mjs';
import { PLUGIN_DIR, SESSION_FILE, SITE_FILE, cacheDir, enablePlugins, installPlugin, layout, runSteps } from './lib.mjs';

const { values } = parseArgs({
  options: {
    'reader-only': { type: 'boolean', default: false },
    plugin: { type: 'string' },
  },
});

const paths = layout(cacheDir());
if (!existsSync(paths.binary)) {
  console.error('The simulator isn\'t built yet. Run: npm run simulator:setup');
  process.exit(2);
}
const chrome = values['reader-only'] ? null : findChrome();
if (!values['reader-only'] && !chrome) {
  console.error('The web UI steps need Chrome or Chromium. Set $CHROME to its path, or run with --reader-only.');
  process.exit(2);
}

const out = path.join(paths.checks, new Date().toISOString().replace(/[:.]/g, '-'));
const sd = path.join(out, 'sd');
mkdirSync(sd, { recursive: true });
// Off the default 8080, so an interactive simulator can keep running.
const webPort = process.env.CROSSPOINT_SIM_HTTP_PORT || '18080';
const webUi = `http://127.0.0.1:${webPort}`;

// Key presses, in milliseconds from start. From the home screen into the
// plugin: Plugins, Litres, then the simulated Wi-Fi network the reader asks
// for. The plugin then opens by itself, at about 5.2 s: to the sign-in code
// when signed out, to the three lists otherwise.
const TO_PLUGIN = ['1500:DOWN', '2000:DOWN', '2500:ENTER', '3500:ENTER', '5000:ENTER'];
// From the home screen to File Transfer > Create Hotspot, which starts the web UI.
const TO_WEB_UI = ['1500:DOWN', '2000:DOWN', '2500:DOWN', '3000:ENTER', '4500:DOWN', '5000:DOWN', '5500:ENTER'];
// From the home screen into Library, which first rebuilds its index when the
// index is missing or the Library marker is there. Then a screenshot, and out.
const TO_LIBRARY = ['1500:DOWN', '2000:ENTER', '6000:QUIT'];
const LIBRARY_SHOT = 5000;
// The lists in the picker's order, with the path each requests.
const LISTS = [
  ['Recent', '/users/me/arts'],
  ['Reading now', '/users/me/arts/in-progress'],
  ['Finished', '/users/me/arts/finished'],
];

// The simulator's requests go through curl. Anything but the fake goes to a
// closed proxy, so the check can't reach Litres even if the card loses its
// settings and falls back to production's address.
const CLOSED_PROXY = 'http://127.0.0.1:9';
const LOCAL_ONLY = {
  HTTPS_PROXY: CLOSED_PROXY, https_proxy: CLOSED_PROXY, HTTP_PROXY: CLOSED_PROXY, http_proxy: CLOSED_PROXY,
  NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost',
};

// One windowless simulator process. `shots` are [ms, file] screenshots.
function simulator(name, inputs, shots = []) {
  const log = openSync(path.join(out, name + '.log'), 'w');
  const child = spawn(paths.binary, [], {
    cwd: sd,
    stdio: ['ignore', log, log],
    env: {
      ...process.env,
      ...LOCAL_ONLY,
      SDL_VIDEODRIVER: 'dummy',
      CROSSPOINT_SIM_HTTP_PORT: webPort,
      CROSSPOINT_SIM_INPUT_SCRIPT: inputs.join(';'),
      CROSSPOINT_SIM_SCREENSHOTS: shots.map(([ms, file]) => `${ms}:${path.join(out, file)}`).join(';'),
    },
  });
  closeSync(log);
  const started = Date.now();
  const exited = new Promise((resolve) => child.once('exit', resolve));
  return {
    exited,
    // Waits until `ms` after the simulator started, as its input script counts.
    until: (ms) => sleep(Math.max(0, started + ms - Date.now())),
    async stop() {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await exited;
    },
  };
}

function check(condition, failure) {
  if (!condition) throw new Error(failure);
}

async function waitFor(get, what, timeout) {
  const start = Date.now();
  for (;;) {
    const value = await get();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error(`timed out waiting for ${what}`);
    await sleep(200);
  }
}

// The session id on the simulated SD card, or '' when signed out.
function storedSession() {
  try {
    return JSON.parse(readFileSync(path.join(sd, SESSION_FILE), 'utf8')).sid || '';
  } catch {
    return '';
  }
}

// A JSON file on the simulated SD card, or null when it is missing or broken.
function sdJson(file) {
  try {
    return JSON.parse(readFileSync(path.join(sd, file), 'utf8'));
  } catch {
    return null;
  }
}

// The Litres site the reader's requests should carry: litres.ru's until
// "web UI site" chooses litres.pl on the card.
let site = 'www.litres.ru';
// The Client-Host values of requests, for a failure message.
const sitesOf = (requests) => [...new Set(requests.map((r) => r.headers['client-host'] ?? 'none'))].join(', ') || 'none';

// 150 generated books after the seeded ones, so the card's "my books" spans
// two pages of 100.
const fake = createFakeLitres({ generatedBooks: 150 });
await fake.listen(0, '127.0.0.1');
const api = (endpoint) => '/foundation/api' + endpoint;
const sent = (endpoint) => fake.requests.filter((r) => r.path === api(endpoint));
const listsSent = () => fake.requests.filter((r) => r.path.startsWith(api('/users/me/arts')));
const linksSent = () => fake.requests.filter((r) => r.path.startsWith(api('/arts/files/')));
const filesSent = () => fake.requests.filter((r) => r.path.startsWith('/files/'));

// Clears the fake's log for a step, and keeps what it held for "plugin
// identity", which looks at every request of the run.
const cleared = [];
function clearRequests() {
  cleared.push(...fake.requests);
  fake.clearRequests();
}

// The name the reader and the card give a book's file, through the
// device.json checker's sanitizeFilename, and where they save it: in
// fs_/Litres.
const bookName = (book) => sanitizeFilename(`${book.persons[0].full_name} - ${book.title}.epub`);
const bookFile = (book) => path.join(sd, 'fs_', 'Litres', bookName(book));
// The book "reader download" saves: the first one in Recent.
let downloaded = null;
// The book "web UI send" sends.
let sentBook = null;
// The book "Library before downloads" puts on the card, which the check
// never downloads or sends.
let otherBook = null;

// Library's index, and the marker that makes Library rebuild it on entry.
const libraryIndex = path.join(sd, 'fs_', '.crosspoint', 'library.idx');
const libraryMarker = path.join(sd, 'fs_', LIBRARY_MARKER);

// Whether Library's index lists a book. The index stores each book's file name
// as plain bytes (CLX1 in docs/file-formats.md in the firmware).
function indexLists(book) {
  try {
    return readFileSync(libraryIndex).includes(Buffer.from(bookName(book)));
  } catch {
    return false;
  }
}

// What a step's log says of Library's rebuild, for a failure message.
function rebuildLog(name) {
  let log = '';
  try {
    log = readFileSync(path.join(out, name + '.log'), 'utf8');
  } catch {
    return 'the step left no log';
  }
  const lines = log.split('\n').filter((line) => /\[(INF|ERR)\] \[LIB(IDX)?\] /.test(line))
    .map((line) => line.replace(/^\[\d+\] \[\w+\] /, ''));
  return lines.length ? `its log says: ${lines.join('; ')}` : 'its log shows no rebuild';
}

// Opens Library on the reader, as the step `name`, and waits until the
// simulator quits.
async function visitLibrary(name) {
  const sim = simulator(name, TO_LIBRARY, [[LIBRARY_SHOT, name + '.bmp']]);
  await sim.exited;
}

// The fake's text books as the card lists them: "my books" in its order,
// which leaves the archived ones out.
const archived = (book) => readingState(fake.state, book).state === ARCHIVED;
const isText = (book) => TEXT_BOOK_TYPES.includes(book.art_type);
const libraryBooks = () => fake.state.library.filter((book) => isText(book) && !archived(book));

// The fake's most recently archived text book, which neither the reader nor
// the card lists.
function lastArchived() {
  const at = (book) => readingState(fake.state, book).at;
  return fake.state.library.filter((book) => isText(book) && archived(book)).sort((a, b) => at(b).localeCompare(at(a)))[0];
}

// The rows the card shows, as {id, text, actions}. The actions leave out
// Details, which every row has.
const cardRows = (page) => page.evaluate(`[...document.querySelectorAll('#litres-books-list [data-book]')].map((row) => ({
  id: row.getAttribute('data-book'),
  text: row.innerText,
  actions: [...row.querySelectorAll('[data-status] button[data-action]')].map((button) => button.getAttribute('data-action'))
    .filter((action) => action !== 'details'),
}))`);

// The fake's text books on each of the card's shelves, as it counts them.
function shelfCounts() {
  const books = libraryBooks();
  const on = (wanted) => books.filter((book) => readingState(fake.state, book).state === wanted).length;
  return { all: books.length, reading: on(READING), unread: on(NOT_STARTED), finished: on(FINISHED) };
}

// A book's place by title, as the card sorts: folded, Russian order, numbers
// by value, untitled last; equal titles keep the library's order.
function byTitle(books) {
  const collator = new Intl.Collator('ru', { sensitivity: 'base', numeric: true });
  const fold = (text) => text.toLowerCase().replace(/ё/g, 'е');
  return [...books].sort((a, b) => {
    const [x, y] = [fold(a.title), fold(b.title)];
    return x && y ? collator.compare(x, y) : Number(!x) - Number(!y);
  });
}

// A file's size, as the card shows it.
const sizeText = (bytes) => (bytes < 1048576 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB');

// Scrolls each cover on the card into view, so the browser loads it, and
// waits until it has loaded or failed. Resolves to {id, src, width, hidden}
// for each.
const loadCovers = (page) => page.evaluate(`(async () => {
  const images = [...document.querySelectorAll('#litres-books-list img')];
  for (const image of images) {
    image.scrollIntoView({ block: 'center' });
    if (image.complete) continue;
    await new Promise((resolve) => {
      image.addEventListener('load', resolve, { once: true });
      image.addEventListener('error', resolve, { once: true });
      setTimeout(resolve, 5000);
    });
  }
  return images.map((image) => ({
    id: image.getAttribute('data-id'),
    src: image.getAttribute('src'),
    width: image.naturalWidth,
    hidden: image.style.display === 'none',
  }));
})()`);
const cardRow = async (page, book) => (await cardRows(page)).find((row) => row.id === String(book.id));

// Searches the card for a book's title, as a user would, and returns its row.
async function findRow(page, book) {
  await page.type('litres-books-search', book.title);
  const row = await cardRow(page, book);
  check(row, `searching the card for "${book.title}" does not show the book`);
  return row;
}

// Loads the library on the open card. Resolves to the card's count of books.
async function loadLibrary(page) {
  await page.click('litres-books-load');
  const count = await page.waitForText('litres-books-count', (t) => /^\d+ books?\.$/.test(t.trim()), 'the card to load the library', 120000);
  return Number(count.trim().split(' ')[0]);
}

// Opens the card on the Plugins page at /plugins#litres-dev, so it shows the
// API address editor, once the web UI's plugin list answers, and resolves to
// its account text once the card is ready: rendered with the fake's address
// and its session checked.
async function openCard(page) {
  await waitFor(() => fetch(webUi + '/api/plugins').then((r) => r.ok, () => false), 'the simulator\'s web UI', 20000);
  let shows = '';
  const ready = async () => {
    const text = (await page.text('litres-account')).replace(/\s+/g, ' ').trim();
    const address = await page.evaluate(`(document.getElementById('litres-api') || {}).value || ''`);
    shows = `#litres-account shows "${text}" and the API address is "${address}"`;
    return text && !/Checking|could not|Проверка|Не удалось|не найден/i.test(text) && address === fake.baseUrl ? text : null;
  };
  await page.goto(webUi + '/plugins#litres-dev');
  try {
    return await waitFor(ready, 'the card to load', 20000);
  } catch {
    throw new Error(`timed out waiting for the card to load; ${shows}`);
  }
}

const readerSignIn = {
  name: 'reader sign-in',
  async run() {
    clearRequests();
    // No key press for Sign in: the plugin asks for a code as it opens. Recent
    // opens at 15 s, once the reader is signed in and shows the lists.
    const sim = simulator('1-reader-sign-in', [...TO_PLUGIN, '15000:ENTER', '18500:QUIT'],
      [[8000, '1-reader-code.bmp'], [14000, '1-reader-lists.bmp'], [17500, '1-reader-recent.bmp']]);
    try {
      const { userCode } = await waitFor(() => fake.oauth.pending()[0], 'the reader to request a sign-in code', 10000);
      fake.oauth.approve(userCode);
      const sid = await waitFor(storedSession, 'the reader to store a session', 12000);
      check(fake.sessions.lookup(sid) === fake.state.user, 'the stored session is not one the fake issued');
      // Signed in, the reader shows the lists, which takes no request.
      await sim.until(14500);
      check(listsSent().length === 0, 'the reader requested a list before one was opened');
      await waitFor(() => sent('/users/me/arts').some((r) => r.headers['session-id'] === sid),
        'the reader to request Recent with its new session', 8000);
      await sim.exited;
    } finally {
      await sim.stop();
    }
  },
};

const readerLists = {
  name: 'reader lists',
  async run() {
    const sid = storedSession();
    check(sid, 'no session is stored');
    clearRequests();
    // Recent, then its next page: from the first book, Up wraps around to
    // Next Page, the last row. Page 2 opens on its first row, Previous Page,
    // which goes back to page 1. Then each other list in turn, with Back to
    // the picker in between. The picker returns to its first row. Last, Up
    // from there wraps around to the picker's last row, which must be
    // Finished: a list after it, such as an Archive list, fails the step.
    const keys = ['7000:ENTER', '9000:UP', '9500:ENTER', '11500:ENTER', '13500:BACK'];
    let at = 14500;
    for (let i = 1; i < LISTS.length; i++) {
      for (let down = 0; down < i; down++, at += 500) keys.push(`${at}:DOWN`);
      keys.push(`${at}:ENTER`, `${at + 2000}:BACK`);
      at += 3000;
    }
    keys.push(`${at}:UP`, `${at + 500}:ENTER`, `${at + 2500}:BACK`);
    at += 3500;
    const sim = simulator('2-reader-lists', [...TO_PLUGIN, ...keys, `${at}:QUIT`],
      [[6500, '2-reader-picker.bmp'], [8800, '2-reader-list.bmp'], [11300, '2-reader-page-2.bmp']]);
    await sim.exited;
    // No list of the archive.
    check(!listsSent().some((r) => r.path === api('/users/me/arts/archive')),
      'the reader offers a list after Finished, and opening it asked Litres for the archive');
    // Each list asks for books in Litres' own format and EPUB books alone, as
    // device.json does: both art_types values, read from the log's search,
    // 0 first, and no art_groups.
    const twoTypes = (r) => {
      const query = new URLSearchParams(r.search);
      return JSON.stringify(query.getAll('art_types')) === '["0","24"]' && !query.has('art_groups');
    };
    const untyped = LISTS.filter(([, endpoint]) => listsSent().some((r) => r.path === api(endpoint) && !twoTypes(r)));
    check(untyped.length === 0, `the reader asked for ${untyped.map(([title]) => title).join(', ')} ` +
      'without the two book types, art_types=0&art_types=24 and no art_groups');
    // Each page by its number, 16 books a page and one more, with the session.
    const asked = (endpoint, page) => [api(endpoint), page, '16', '17', sid];
    const opened = listsSent()
      .map((r) => [r.path, r.query.page, r.query.page_size, r.query.limit, r.headers['session-id']]);
    const expected = [asked(LISTS[0][1], '1'), asked(LISTS[0][1], '2'), asked(LISTS[0][1], '1'),
      ...LISTS.slice(1).map(([, endpoint]) => asked(endpoint, '1')), asked(LISTS.at(-1)[1], '1')];
    check(JSON.stringify(opened) === JSON.stringify(expected),
      `the reader requested ${opened.length ? opened.map(([p, page]) => `${p} ${page ? 'page ' + page : 'without a page number'}`).join(', ') : 'no list'}, ` +
      'not Recent\'s pages 1, 2 and 1, then each other list\'s page 1, and Finished\'s again as the last row, ' +
      'by page number with its session');
    // Before any site is chosen, the reader sends litres.ru's.
    check(listsSent().every((r) => r.headers['client-host'] === 'www.litres.ru'),
      `the reader's lists carried Client-Host ${sitesOf(listsSent())}, not www.litres.ru`);
    check(linksSent().length === 0, 'the reader requested a file link without a book being selected');
  },
};

// Library builds its index with a book on the card, so that each later visit
// finds an index in place, without the plugin's new book. The Library marker
// is then what makes Library list it.
const libraryBefore = {
  name: 'Library before downloads',
  async run() {
    // The most recently archived book, which neither side lists, so neither
    // downloads it. At the card's root, outside /Litres.
    otherBook = lastArchived();
    writeFileSync(path.join(sd, 'fs_', bookName(otherBook)), fake.files.epub(otherBook));
    await visitLibrary('10-library-before');
    check(existsSync(libraryIndex), `Library left no index on the simulated SD card; ${rebuildLog('10-library-before')}`);
    check(indexLists(otherBook), `Library's index doesn't list ${bookName(otherBook)}; ${rebuildLog('10-library-before')}`);
    check(!existsSync(libraryMarker), 'the Library marker is on the simulated SD card after Library opened');
  },
};

const readerDownload = {
  name: 'reader download',
  async run() {
    const sid = storedSession();
    check(sid, 'no session is stored');
    // The first book in Recent, as the fake serves it, and the name the reader
    // gives its file.
    const recent = await (await fetch(fake.baseUrl + '/users/me/arts?art_types=0&art_types=24&page=1&page_size=16&limit=17', {
      headers: { 'Session-Id': sid, ...IDENTITY },
    })).json();
    const book = fake.state.library.find((b) => b.id === recent.payload.data[0].id);
    const file = bookFile(book);
    downloaded = book;
    clearRequests();
    // Recent, then its first book.
    const sim = simulator('3-reader-download', [...TO_PLUGIN, '7000:ENTER', '9000:ENTER', '13000:QUIT'],
      [[8500, '3-reader-recent.bmp'], [12000, '3-reader-downloaded.bmp']]);
    await sim.exited;
    const links = linksSent();
    check(links.length > 0, 'the reader requested no file link for the selected book');
    check(links.length === 1, `the reader requested ${links.length} file links for one selection`);
    check(links[0].path === api(`/arts/files/${book.release_file_id}/link`) && links[0].query.extension === 'epub',
      'the file link was not requested for the selected book\'s EPUB');
    check(links[0].headers['session-id'] === sid, 'the file link was requested without the session');
    const files = filesSent();
    check(files.length === 1, `the reader fetched ${files.length} files`);
    check(files[0].headers['session-id'] === undefined, 'the file request carried the session');
    check(existsSync(file), `no ${path.relative(sd, file)} on the simulated SD card`);
    check(readFileSync(file).equals(fake.files.epub(book)), `${path.relative(sd, file)} doesn't hold the bytes the fake served`);
    check(existsSync(libraryMarker), 'the download left no Library marker on the simulated SD card');
    check(!indexLists(book), `Library's index lists ${bookName(book)} before Library opened again`);
  },
};

const libraryAfterDownload = {
  name: 'Library after the download',
  async run() {
    await visitLibrary('11-library-after-download');
    for (const book of [downloaded, otherBook]) {
      check(indexLists(book), `Library's index doesn't list ${bookName(book)}; ${rebuildLog('11-library-after-download')}`);
    }
    check(!existsSync(libraryMarker), 'the Library marker is still on the simulated SD card after Library opened');
  },
};

const webSignOut = {
  name: 'web UI sign-out',
  async run() {
    const sim = simulator('4-web-sign-out', TO_WEB_UI);
    const browser = await launchBrowser(chrome);
    try {
      const sid = storedSession();
      check(/Signed in as/.test(await openCard(browser.page)), 'the card does not show the reader\'s sign-in');
      await browser.page.screenshot(path.join(out, '4-web-signed-in.png'));
      await browser.page.click('litres-signout');
      const text = await browser.page.waitForText('litres-account', (t) => /Signed out/.test(t), 'the card to sign out', 20000);
      await browser.page.screenshot(path.join(out, '4-web-signed-out.png'));
      check(!/on this reader/.test(text), 'the card could not end the session on the fake');
      check(sent('/auth/logout').some((r) => r.headers['session-id'] === sid), 'the card did not send the session to sign-out');
      check(fake.sessions.lookup(sid) === null, 'the session still works on the fake');
      check(storedSession() === '', 'the session file still holds a session');
    } finally {
      await browser.close();
      await sim.stop();
    }
  },
};

const readerSignedOut = {
  name: 'reader after the web UI sign-out',
  async run() {
    clearRequests();
    // The reader asks for a new code as the plugin opens. The check leaves it
    // unapproved.
    const sim = simulator('5-reader-signed-out', [...TO_PLUGIN, '9500:QUIT'], [[8500, '5-reader-code.bmp']]);
    await sim.exited;
    check(sent('/oauth/authorize-device').length === 1, 'the reader did not request a new sign-in code');
    check(listsSent().length === 0, 'the reader requested a list without a session');
  },
};

const webSignIn = {
  name: 'web UI sign-in',
  async run() {
    const sim = simulator('6-web-sign-in', TO_WEB_UI);
    const browser = await launchBrowser(chrome);
    try {
      check(/Not signed in/.test(await openCard(browser.page)), 'the card does not show the sign-out');
      // The reader's code from the step before is still pending: approve the
      // card's, which comes after it.
      const earlier = new Set(fake.oauth.pending().map((p) => p.userCode));
      await browser.page.click('litres-signin');
      const text = await browser.page.waitForText('litres-account', (t) => /approve the code/.test(t), 'the card to show a code', 20000);
      await browser.page.screenshot(path.join(out, '6-web-code.png'));
      const { userCode } = await waitFor(() => fake.oauth.pending().filter((p) => !earlier.has(p.userCode)).at(-1),
        'the card to request a sign-in code', 10000);
      check(text.includes(userCode), 'the card does not show the code the fake issued');
      fake.oauth.approve(userCode);
      await browser.page.waitForText('litres-account', (t) => /Signed in as/.test(t), 'the card to sign in', 30000);
      await browser.page.screenshot(path.join(out, '6-web-signed-in.png'));
      check(fake.sessions.lookup(storedSession()) === fake.state.user, 'the card did not store the new session');
    } finally {
      await browser.close();
      await sim.stop();
    }
  },
};

const webLibrary = {
  name: 'web UI library',
  async run() {
    const sid = storedSession();
    check(sid, 'no session is stored');
    const sim = simulator('8-web-library', TO_WEB_UI);
    const browser = await launchBrowser(chrome);
    try {
      const { page } = browser;
      check(/Signed in as/.test(await openCard(page)), 'the card does not show the sign-in');
      await page.screenshot(path.join(out, '8-web-offer.png'));
      clearRequests();
      const count = await loadLibrary(page);
      await page.screenshot(path.join(out, '8-web-library.png'));
      // Each page of "my books", Reading now and Finished, at 100 with the
      // session, the way a client following each next_page's cursor pages
      // them. Nothing from the archive.
      const sent = listsSent().map((r) => [r.path, r.query.art_groups, r.query.limit, r.query.after || '', r.headers['session-id']]);
      const expected = [];
      for (const endpoint of ['/users/me/arts', '/users/me/arts/in-progress', '/users/me/arts/finished']) {
        let after = '';
        do {
          expected.push([api(endpoint), '1', '100', after, sid]);
          const res = await fetch(fake.baseUrl + endpoint + '?art_groups=1&limit=100' + (after ? '&after=' + after : ''), {
            headers: { 'Session-Id': sid, ...IDENTITY },
          });
          const next = (await res.json()).payload.pagination.next_page;
          after = next ? new URL(next, 'http://next-page.invalid').searchParams.get('after') : '';
        } while (after);
      }
      check(JSON.stringify(sent) === JSON.stringify(expected),
        `the card requested ${sent.length ? sent.map(([p, , , a]) => p + (a ? ' (next page)' : '')).join(', ') : 'no list'}, ` +
        `not ${expected.length} pages of my books, Reading now and Finished at 100 with the session`);
      const books = libraryBooks();
      check(count === books.length, `the card counts ${count} books, not the fake's ${books.length} text books in my books`);
      // The last book of "my books" comes from its last page.
      await findRow(page, books.at(-1));
      // No archived book is on the card: the last one archived, a seeded book
      // whose title no other book has, matches nothing.
      const archivedBook = lastArchived();
      await page.type('litres-books-search', archivedBook.title);
      const none = (await page.text('litres-books-count')).trim();
      check(none === 'No book matches your search.' && !(await cardRow(page, archivedBook)),
        `searching the card for "${archivedBook.title}", which is archived, says "${none}"`);
      const mark = await findRow(page, downloaded);
      check(/On the reader\./.test(mark.text), 'the book "reader download" saved is not marked as on the reader');
      await page.screenshot(path.join(out, '8-web-search.png'));
      const unsendable = books.filter((b) => b.art_type === PDF_BOOK || b.is_drm || b.release_file_id === null || b.my_art_status !== 1);
      check(unsendable.length === 4, `the fake has ${unsendable.length} books the card can't send, not 4`);
      for (const book of unsendable) {
        const row = await findRow(page, book);
        check(row.actions.length === 0, `the card offers to send "${book.title}", which it can't send`);
      }
      check(linksSent().length === 0, 'the card requested a file link without a book being sent');
      const pageFile = path.join(sd, PLUGIN_DIR, 'library-page.json');
      check(!existsSync(pageFile) && !existsSync(pageFile + '.part'), `the card left ${path.relative(sd, pageFile)} on the SD card`);

      // Covers: the browser loads each shown row's from the fake, with no
      // session or referrer. The cover the fake doesn't serve ends hidden, or
      // gone once the card has seen it fail.
      await page.type('litres-books-search', '');
      const covers = new Map((await loadCovers(page)).map((cover) => [cover.id, cover]));
      const origin = new URL(fake.baseUrl).origin;
      const shown = (await cardRows(page)).map((row) => fake.state.library.find((b) => String(b.id) === row.id));
      const unserved = shown.find((b) => fake.state.unservedCovers.has(b.id));
      check(unserved, 'no row shows the book whose cover the fake doesn\'t serve');
      for (const shownBook of shown) {
        const cover = covers.get(String(shownBook.id));
        if (!shownBook.cover_url) check(!cover, `"${shownBook.title}" has no cover, but its row shows an image`);
        else if (shownBook === unserved) check(!cover || cover.hidden, 'the cover the fake doesn\'t serve isn\'t hidden');
        else {
          check(cover && cover.src === `${origin}/pub/c/cover_100/${shownBook.id}.webp`, `"${shownBook.title}" shows no cover from the fake`);
          check(cover.width > 0 && !cover.hidden, `the cover of "${shownBook.title}" didn't load`);
        }
      }
      // Every cover request since the library loaded.
      const coverRequests = fake.requests.filter((r) => r.path.startsWith('/pub/c/'));
      check(coverRequests.some((r) => r.path === `/pub/c/cover_100/${unserved.id}.webp`), 'the browser never asked for the unserved cover');
      check(coverRequests.every((r) => r.headers['session-id'] === undefined && r.headers.referer === undefined),
        'a cover request carried a Session-Id or a Referer');
      await page.evaluate(`document.getElementById('litres-books-list').scrollIntoView()`);
      await page.screenshot(path.join(out, '8-web-covers.png'));

      // Shelves: each says how many books it holds, and shows that many.
      const counts = shelfCounts();
      for (const [shelf, count] of Object.entries(counts)) {
        await page.choose('litres-books-shelf', shelf);
        const text = (await page.text('litres-books-count')).trim();
        const wanted = count ? `${count} book${count === 1 ? '' : 's'}.` : 'No books on this shelf.';
        check(text === wanted, `the ${shelf} shelf says "${text}", not "${wanted}"`);
        if (shelf === 'reading') await page.screenshot(path.join(out, '8-web-shelf.png'));
      }
      const labels = await page.evaluate(`[...document.querySelectorAll('#litres-books-shelf option')].map((o) => o.textContent)`);
      check(JSON.stringify(labels) === JSON.stringify([`All (${counts.all})`, `Reading now (${counts.reading})`,
        `Not started (${counts.unread})`, `Finished (${counts.finished})`]),
      `the shelves are ${labels.join(', ')}, not the fake's counts`);

      // Sorting by title puts the first title first.
      await page.choose('litres-books-shelf', 'all');
      await page.choose('litres-books-sort', 'title');
      const first = byTitle(books)[0];
      check((await cardRows(page))[0].id === String(first.id), `sorting by title doesn't put "${first.title}" first`);
      await page.choose('litres-books-sort', 'acquired');

      // Details: one request for the book and one for its files, with the
      // session, no file link, and the size of the fake's EPUB.
      const book = books.find((b) => b.art_type === TEXT_BOOK && !b.is_drm && b.release_file_id !== null && b.my_art_status === 1);
      await findRow(page, book);
      clearRequests();
      await page.clickSelector(`#litres-books-list button[data-action="details"][data-id="${book.id}"]`);
      const details = await waitFor(async () => {
        const row = await cardRow(page, book);
        return row && /EPUB file: |No EPUB file|Couldn't load/.test(row.text) ? row.text : null;
      }, 'the card to show the book\'s details', 60000);
      await page.screenshot(path.join(out, '8-web-details.png'));
      const size = 'EPUB file: ' + sizeText(fake.files.epub(book).length);
      check(details.includes(size), `the details don't say "${size}"`);
      const asked = fake.requests.filter((r) => r.path.startsWith(api('/'))).map((r) => [r.path, r.headers['session-id']]);
      check(JSON.stringify(asked) === JSON.stringify([[api(`/arts/${book.id}`), sid], [api(`/arts/${book.id}/files/grouped`), sid]]),
        `Details sent ${asked.length ? asked.map(([p]) => p).join(', ') : 'nothing'}, not one details and one files request with the session`);
      check(linksSent().length === 0, 'Details requested a file link');
      const detailsFile = path.join(sd, PLUGIN_DIR, 'book-details.json');
      check(!existsSync(detailsFile) && !existsSync(detailsFile + '.part'), `the card left ${path.relative(sd, detailsFile)} on the SD card`);
    } finally {
      await browser.close();
      await sim.stop();
    }
  },
};

// The card once more, as a browser that prefers Russian shows it, served by the
// simulated reader itself.
const webRussian = {
  name: 'web UI in Russian',
  async run() {
    check(storedSession(), 'no session is stored');
    const sim = simulator('14-web-russian', TO_WEB_UI);
    const browser = await launchBrowser(chrome, 'ru-RU,ru');
    try {
      const { page } = browser;
      const account = await openCard(page);
      const wanted = `Вы вошли как ${fake.state.user.profile.first_name}. Выйти`;
      check(account === wanted, `the card says "${account}", not "${wanted}"`);
      const language = await page.evaluate(`(document.getElementById('litres-account').closest('[lang]') || {}).lang`);
      check(language === 'ru', `the card's language is ${language || 'not named'}, not ru`);
      await page.click('litres-books-load');
      const count = (await page.waitForText('litres-books-count', (t) => /^\d+ .*\.$/.test(t.trim()), 'the card to load the library', 120000)).trim();
      await page.screenshot(path.join(out, '14-web-russian.png'));
      const counts = shelfCounts();
      const book = { one: 'книга', few: 'книги', many: 'книг' }[new Intl.PluralRules('ru').select(counts.all)];
      check(count === `${counts.all} ${book}.`, `the card counts "${count}", not "${counts.all} ${book}."`);
      const labels = await page.evaluate(`[...document.querySelectorAll('#litres-books-shelf option')].map((o) => o.textContent)`);
      check(JSON.stringify(labels) === JSON.stringify([`Все (${counts.all})`, `Читаю сейчас (${counts.reading})`,
        `Не начатые (${counts.unread})`, `Прочитанные (${counts.finished})`]),
      `the shelves are ${labels.join(', ')}, not their Russian names with the fake's counts`);
    } finally {
      await browser.close();
      await sim.stop();
    }
  },
};

const webSend = {
  name: 'web UI send',
  async run() {
    const sid = storedSession();
    check(sid, 'no session is stored');
    const sim = simulator('9-web-send', TO_WEB_UI);
    const browser = await launchBrowser(chrome);
    try {
      const { page } = browser;
      check(/Signed in as/.test(await openCard(page)), 'the card does not show the sign-in');
      await loadLibrary(page);
      // The second book in "my books", which isn't on the reader.
      const book = libraryBooks()[1];
      sentBook = book;
      check(!existsSync(bookFile(book)), `${path.relative(sd, bookFile(book))} is on the simulated SD card already`);
      check((await findRow(page, book)).actions.join() === 'send', `the card offers no Send for "${book.title}"`);
      check(!existsSync(libraryMarker), 'the Library marker is on the simulated SD card before the send');
      clearRequests();
      await page.clickSelector(`#litres-books-list button[data-action="send"][data-id="${book.id}"]`);
      await waitFor(async () => /On the reader\./.test((await cardRow(page, book))?.text || ''), 'the card to mark the sent book', 60000);
      await page.screenshot(path.join(out, '9-web-sent.png'));
      const links = linksSent();
      check(links.length === 1, `the card requested ${links.length} file links for one send`);
      check(links[0].path === api(`/arts/files/${book.release_file_id}/link`) && links[0].query.extension === 'epub',
        'the file link was not requested for the sent book\'s EPUB');
      check(links[0].headers['session-id'] === sid, 'the file link was requested without the session');
      const files = filesSent();
      check(files.length === 1, `the device fetched ${files.length} files for one send`);
      check(files[0].headers['session-id'] === undefined, 'the file request carried the session');
      const file = bookFile(book);
      check(existsSync(file), `no ${path.relative(sd, file)} on the simulated SD card`);
      check(readFileSync(file).equals(fake.files.epub(book)), `${path.relative(sd, file)} doesn't hold the bytes the fake served`);
      // The firmware creates the marker before it answers the transfer, and
      // the card marks the row only after that answer.
      check(existsSync(libraryMarker), 'the send left no Library marker on the simulated SD card');
      check(!indexLists(book), `Library's index lists ${bookName(book)} before Library opened again`);
      // Send on the book "reader download" saved asks first, and Cancel sends
      // nothing.
      await findRow(page, downloaded);
      await page.clickSelector(`#litres-books-list button[data-action="send"][data-id="${downloaded.id}"]`);
      const asking = await cardRow(page, downloaded);
      check(/Already on the reader\. Sending it again uses another download\./.test(asking.text) && asking.actions.join() === 'again,cancel',
        'Send on a book on the reader did not ask first');
      await page.screenshot(path.join(out, '9-web-send-again.png'));
      await page.clickSelector(`#litres-books-list button[data-action="cancel"][data-id="${downloaded.id}"]`);
      check((await cardRow(page, downloaded)).actions.join() === 'send', 'Cancel did not put Send back');
      check(linksSent().length === 1, 'Cancel requested a file link');
    } finally {
      await browser.close();
      await sim.stop();
    }
  },
};

const libraryAfterSend = {
  name: 'Library after the send',
  async run() {
    await visitLibrary('12-library-after-send');
    check(indexLists(sentBook), `Library's index doesn't list ${bookName(sentBook)}; ${rebuildLog('12-library-after-send')}`);
    check(!existsSync(libraryMarker), 'the Library marker is still on the simulated SD card after Library opened');
  },
};

// Chooses litres.pl on the card, then loads the library for it.
const webSite = {
  name: 'web UI site',
  async run() {
    const sid = storedSession();
    check(sid, 'no session is stored');
    const sim = simulator('13-web-site', TO_WEB_UI);
    const browser = await launchBrowser(chrome);
    try {
      const { page } = browser;
      check(/Signed in as/.test(await openCard(page)), 'the card does not show the sign-in');
      clearRequests();
      await page.choose('litres-site', 'litres.pl');
      await page.waitForText('litres-site-msg', (t) => /keep the names they got on litres\.ru/.test(t) || /^Could not/.test(t.trim()),
        'the card to save the site', 20000);
      await page.screenshot(path.join(out, '13-web-site-chosen.png'));
      const config = sdJson(path.join(PLUGIN_DIR, 'config.json')) || {};
      check(config.site === 'litres.pl', `config.json holds the site ${config.site}, not litres.pl`);
      check(config.api === fake.baseUrl, `config.json holds the address ${config.api}, not the fake's`);
      check((sdJson(SITE_FILE) || {}).site === 'litres.pl', `${SITE_FILE} doesn't hold litres.pl`);
      check(storedSession() === sid, 'choosing a site changed the session file');
      check(fake.requests.length === 0, 'choosing a site sent a request to the fake');
      check(/Signed in as/.test(await page.text('litres-account')), 'the card no longer shows the sign-in');
      site = 'litres.pl';

      // The library, dropped by the switch, loads anew for litres.pl.
      clearRequests();
      await loadLibrary(page);
      const requests = fake.requests.filter((r) => r.path.startsWith(api('/')));
      // Two pages of "my books", then Reading now and Finished.
      check(listsSent().length >= 4, `loading the library sent ${listsSent().length} list requests`);
      check(requests.every((r) => r.headers['client-host'] === 'litres.pl'),
        `the library's requests carried Client-Host ${sitesOf(requests)}, not litres.pl`);
      // Each row shown names its author as litres.pl does.
      const rows = await cardRows(page);
      check(rows.length > 0, 'the card shows no rows');
      for (const row of rows) {
        const book = fake.state.library.find((b) => String(b.id) === row.id);
        const author = personsOn('litres.pl', book.persons)[0].full_name;
        check(author !== book.persons[0].full_name && row.text.includes(' \u2014 ' + author),
          `the row of "${book.title}" doesn't name its author ${author}, as litres.pl does`);
      }
      await page.screenshot(path.join(out, '13-web-site.png'));
    } finally {
      await browser.close();
      await sim.stop();
    }
  },
};

const readerSignedIn = {
  name: 'reader opens to the lists',
  async run() {
    const sid = storedSession();
    check(sid, 'no session is stored');
    clearRequests();
    const sim = simulator('7-reader-lists', [...TO_PLUGIN, '7000:ENTER', '10000:QUIT'],
      [[6500, '7-reader-lists.bmp'], [9000, '7-reader-recent.bmp']]);
    await sim.exited;
    check(sent('/oauth/authorize-device').length === 0, 'the reader asked to sign in again');
    const recent = sent('/users/me/arts').filter((r) => r.headers['session-id'] === sid);
    check(recent.length > 0, 'the reader did not request Recent with the stored session');
    // The site the card chose, or litres.ru's without the web UI steps.
    check(recent.every((r) => r.headers['client-host'] === site), `the reader's Recent carried Client-Host ${sitesOf(recent)}, not ${site}`);
  },
};

// Every request the fake got in the run, from the reader, the card, the
// browser and the check itself: the API's with the plugin's identity, and the
// files' and covers' without it.
const pluginIdentity = {
  name: 'plugin identity',
  async run() {
    const requests = [...cleared, ...fake.requests];
    const isApi = (r) => r.path.startsWith(api('/'));
    const identity = Object.entries(IDENTITY).map(([name, value]) => [name.toLowerCase(), value]);
    const pathsOf = (list) => [...new Set(list.map((r) => r.path))].join(', ');
    const without = requests.filter((r) => isApi(r) && identity.some(([name, value]) => r.headers[name] !== value));
    check(without.length === 0, `sent without ${Object.entries(IDENTITY).map((pair) => pair.join(': ')).join(' and ')}: ${pathsOf(without)}`);
    const others = requests.filter((r) => !isApi(r) && identity.some(([name]) => r.headers[name] !== undefined));
    check(others.length === 0, `sent with ${Object.keys(IDENTITY).join(' or ')}, which only API requests carry: ${pathsOf(others)}`);
    // The run had each kind of request to look at.
    check(requests.some(isApi), 'the run sent no API request');
    check(requests.some((r) => r.path.startsWith('/files/')), 'the run fetched no file');
    check(values['reader-only'] || requests.some((r) => r.path.startsWith('/pub/c/')), 'the run loaded no cover');
  },
};

installPlugin(sd, { api: fake.baseUrl, clientId: PLUGIN_CLIENT_ID }, values.plugin && path.resolve(values.plugin));
enablePlugins(sd);
// No site kept from an earlier run: every run starts with litres.ru.
rmSync(path.join(sd, SITE_FILE), { force: true });
console.log(`Simulator check against the fake API at ${fake.baseUrl}`);
console.log(`Screenshots and simulator logs: ${out}`);
const status = await runSteps(values['reader-only']
  ? [readerSignIn, readerLists, libraryBefore, readerDownload, libraryAfterDownload, readerSignedIn, pluginIdentity]
  : [readerSignIn, readerLists, libraryBefore, readerDownload, libraryAfterDownload, webSignOut, readerSignedOut, webSignIn,
    webLibrary, webRussian, webSend, libraryAfterSend, webSite, readerSignedIn, pluginIdentity]);
await fake.close();
console.log(status === 0 ? 'Every step passed.' : 'The check failed; see the screenshots and logs above.');
process.exit(status);
