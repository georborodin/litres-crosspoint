// npm run simulator:check -- [--reader-only] [--plugin <dir>]
// Runs the plugin on the simulator without a window, against a fake API it
// starts, through the device scenarios of sign-in: on the reader, and on the
// web UI card in headless Chrome. Saves screenshots and the simulator's logs,
// and exits 0 only when every step passes. See docs/development.md,
// "Running in the simulator".
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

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
// for. Then Sign in.
const TO_PLUGIN = ['1500:DOWN', '2000:DOWN', '2500:ENTER', '3500:ENTER', '5000:ENTER'];
const SIGN_IN = '6500:ENTER';
// From the home screen to File Transfer > Create Hotspot, which starts the web UI.
const TO_WEB_UI = ['1500:DOWN', '2000:DOWN', '2500:DOWN', '3000:ENTER', '4500:DOWN', '5000:DOWN', '5500:ENTER'];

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
  const exited = new Promise((resolve) => child.once('exit', resolve));
  return {
    exited,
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
const sent = (endpoint) => fake.requests.filter((r) => r.path.endsWith(endpoint));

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
    const sim = simulator('1-reader-sign-in', [...TO_PLUGIN, SIGN_IN, '22000:QUIT'],
      [[9000, '1-reader-code.bmp'], [20000, '1-reader-books.bmp']]);
    try {
      const { userCode } = await waitFor(() => fake.oauth.pending()[0], 'the reader to request a sign-in code', 15000);
      fake.oauth.approve(userCode);
      const sid = await waitFor(storedSession, 'the reader to store a session', 20000);
      check(fake.sessions.lookup(sid) === fake.state.user, 'the stored session is not one the fake issued');
      await waitFor(() => sent('/users/me/arts').some((r) => r.headers['session-id'] === sid),
        'the reader to request the book list with its new session', 10000);
      await sim.exited;
    } finally {
      await sim.stop();
    }
  },
};

const webSignOut = {
  name: 'web UI sign-out',
  async run() {
    const sim = simulator('2-web-sign-out', TO_WEB_UI);
    const browser = await launchBrowser(chrome);
    try {
      const sid = storedSession();
      check(/Signed in as/.test(await openCard(browser.page)), 'the card does not show the reader\'s sign-in');
      await browser.page.screenshot(path.join(out, '2-web-signed-in.png'));
      await browser.page.click('litres-signout');
      const text = await browser.page.waitForText('litres-account', (t) => /Signed out/.test(t), 'the card to sign out', 20000);
      await browser.page.screenshot(path.join(out, '2-web-signed-out.png'));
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
    const sim = simulator('3-reader-signed-out', [...TO_PLUGIN, '9500:QUIT'], [[8500, '3-reader-signed-out.bmp']]);
    await sim.exited;
    check(sent('/users/me/arts').length === 0, 'the reader requested the book list without a session');
    check(sent('/oauth/authorize-device').length === 0, 'the reader started sign-in without being asked');
  },
};

const webSignIn = {
  name: 'web UI sign-in',
  async run() {
    const sim = simulator('4-web-sign-in', TO_WEB_UI);
    const browser = await launchBrowser(chrome);
    try {
      check(/Not signed in/.test(await openCard(browser.page)), 'the card does not show the sign-out');
      await browser.page.click('litres-signin');
      const text = await browser.page.waitForText('litres-account', (t) => /approve the code/.test(t), 'the card to show a code', 20000);
      await browser.page.screenshot(path.join(out, '4-web-code.png'));
      const { userCode } = await waitFor(() => fake.oauth.pending()[0], 'the card to request a sign-in code', 10000);
      check(text.includes(userCode), 'the card does not show the code the fake issued');
      fake.oauth.approve(userCode);
      await browser.page.waitForText('litres-account', (t) => /Signed in as/.test(t), 'the card to sign in', 30000);
      await browser.page.screenshot(path.join(out, '4-web-signed-in.png'));
      check(fake.sessions.lookup(storedSession()) === fake.state.user, 'the card did not store the new session');
    } finally {
      await browser.close();
      await sim.stop();
    }
  },
};

const readerSignedIn = {
  name: 'reader opens to the book list',
  async run() {
    const sid = storedSession();
    check(sid, 'no session is stored');
    fake.clearRequests();
    const sim = simulator('5-reader-books', [...TO_PLUGIN, '10000:QUIT'], [[9000, '5-reader-books.bmp']]);
    await sim.exited;
    check(sent('/users/me/arts').some((r) => r.headers['session-id'] === sid), 'the reader did not request the book list');
    check(sent('/oauth/authorize-device').length === 0, 'the reader asked to sign in again');
  },
};

installPlugin(sd, { api: fake.baseUrl, clientId: PLACEHOLDER_CLIENT_ID }, values.plugin && path.resolve(values.plugin));
console.log(`Simulator check against the fake API at ${fake.baseUrl}`);
console.log(`Screenshots and simulator logs: ${out}`);
const status = await runSteps(values['reader-only']
  ? [readerSignIn, readerSignedIn]
  : [readerSignIn, webSignOut, readerSignedOut, webSignIn, readerSignedIn]);
await fake.close();
console.log(status === 0 ? 'Every step passed.' : 'The check failed; see the screenshots and logs above.');
process.exit(status);
