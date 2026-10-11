// npm run simulator:check -- [--reader-only] [--plugin <dir>]
// Runs the plugin on the simulator without a window, against a fake API it
// starts, through the device scenarios of sign-in and of the reader's library:
// on the reader, and on the web UI card in headless Chrome. Saves screenshots
// and the simulator's logs, and exits 0 only when every step passes. See
// docs/development.md, "Running in the simulator".
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

import { sanitizeFilename } from '../../test/harness/device-json.mjs';
import { PLACEHOLDER_CLIENT_ID } from '../fake-litres/routes/oauth.mjs';
import { createFakeLitres } from '../fake-litres/server.mjs';
import { findChrome, launchBrowser } from './browser.mjs';
import { SESSION_FILE, cacheDir, installPlugin, layout, runSteps } from './lib.mjs';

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
// when signed out, to the four lists otherwise.
const TO_PLUGIN = ['1500:DOWN', '2000:DOWN', '2500:ENTER', '3500:ENTER', '5000:ENTER'];
// From the home screen to File Transfer > Create Hotspot, which starts the web UI.
const TO_WEB_UI = ['1500:DOWN', '2000:DOWN', '2500:DOWN', '3000:ENTER', '4500:DOWN', '5000:DOWN', '5500:ENTER'];
// The lists in the picker's order, with the path each requests.
const LISTS = [
  ['Recent', '/users/me/arts'],
  ['Reading now', '/users/me/arts/in-progress'],
  ['Finished', '/users/me/arts/finished'],
  ['Archive', '/users/me/arts/archive'],
];

// One windowless simulator process. `shots` are [ms, file] screenshots.
function simulator(name, inputs, shots = []) {
  const log = openSync(path.join(out, name + '.log'), 'w');
  const child = spawn(paths.binary, [], {
    cwd: sd,
    stdio: ['ignore', log, log],
    env: {
      ...process.env,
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

const fake = createFakeLitres();
await fake.listen(0, '127.0.0.1');
const api = (endpoint) => '/foundation/api' + endpoint;
const sent = (endpoint) => fake.requests.filter((r) => r.path === api(endpoint));
const listsSent = () => fake.requests.filter((r) => r.path.startsWith(api('/users/me/arts')));
const linksSent = () => fake.requests.filter((r) => r.path.startsWith(api('/arts/files/')));
const filesSent = () => fake.requests.filter((r) => r.path.startsWith('/files/'));

// The web UI is up once its plugin list answers.
async function openCard(page) {
  await waitFor(() => fetch(webUi + '/api/plugins').then((r) => r.ok, () => false), 'the simulator\'s web UI', 20000);
  await page.goto(webUi + '/settings');
  return page.waitForText('litres-account', (text) => text && !/Checking/.test(text), 'the card to load', 20000);
}

const readerSignIn = {
  name: 'reader sign-in',
  async run() {
    fake.clearRequests();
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
    fake.clearRequests();
    // Each list in turn, with Back to the picker in between. The picker
    // returns to its first row.
    const keys = [];
    let at = 7000;
    for (const i of LISTS.keys()) {
      for (let down = 0; down < i; down++, at += 500) keys.push(`${at}:DOWN`);
      keys.push(`${at}:ENTER`, `${at + 2000}:BACK`);
      at += 3000;
    }
    const sim = simulator('2-reader-lists', [...TO_PLUGIN, ...keys, `${at}:QUIT`],
      [[6500, '2-reader-picker.bmp'], [12000, '2-reader-list.bmp']]);
    await sim.exited;
    const opened = listsSent().map((r) => [r.path, r.query.art_groups, r.query.limit, r.headers['session-id']]);
    check(JSON.stringify(opened) === JSON.stringify(LISTS.map(([, endpoint]) => [api(endpoint), '1', '16', sid])),
      `the reader requested ${opened.length ? opened.map(([p]) => p).join(', ') : 'no list'}, not each list once with its session`);
    check(linksSent().length === 0, 'the reader requested a file link without a book being selected');
  },
};

const readerDownload = {
  name: 'reader download',
  async run() {
    const sid = storedSession();
    check(sid, 'no session is stored');
    // The first book in Recent, as the fake serves it, and the name the reader
    // gives its file.
    const recent = await (await fetch(fake.baseUrl + '/users/me/arts?art_groups=1&limit=16', {
      headers: { 'Session-Id': sid },
    })).json();
    const book = fake.state.library.find((b) => b.id === recent.payload.data[0].id);
    const file = path.join(sd, 'fs_', 'Litres', sanitizeFilename(`${book.persons[0].full_name} - ${book.title}.epub`));
    fake.clearRequests();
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
      check(!/may stay active/.test(text), 'the card could not end the session on the fake');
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
    fake.clearRequests();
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

const readerSignedIn = {
  name: 'reader opens to the lists',
  async run() {
    const sid = storedSession();
    check(sid, 'no session is stored');
    fake.clearRequests();
    const sim = simulator('7-reader-lists', [...TO_PLUGIN, '7000:ENTER', '10000:QUIT'],
      [[6500, '7-reader-lists.bmp'], [9000, '7-reader-recent.bmp']]);
    await sim.exited;
    check(sent('/oauth/authorize-device').length === 0, 'the reader asked to sign in again');
    check(sent('/users/me/arts').some((r) => r.headers['session-id'] === sid), 'the reader did not request Recent with the stored session');
  },
};

installPlugin(sd, { api: fake.baseUrl, clientId: PLACEHOLDER_CLIENT_ID }, values.plugin && path.resolve(values.plugin));
console.log(`Simulator check against the fake API at ${fake.baseUrl}`);
console.log(`Screenshots and simulator logs: ${out}`);
const status = await runSteps(values['reader-only']
  ? [readerSignIn, readerLists, readerDownload, readerSignedIn]
  : [readerSignIn, readerLists, readerDownload, webSignOut, readerSignedOut, webSignIn, readerSignedIn]);
await fake.close();
console.log(status === 0 ? 'Every step passed.' : 'The check failed; see the screenshots and logs above.');
process.exit(status);
