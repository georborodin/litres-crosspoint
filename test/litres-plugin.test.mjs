// The plugin's plugin.js, the card in the CrossPoint web UI, run in the harness
// against the fake API.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { raw } from '../dev/fake-litres/router.mjs';
import { PLUGIN_CLIENT_ID } from '../dev/fake-litres/routes/oauth.mjs';
import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import { createReader } from './harness/device-json.mjs';
import { loadPlugin } from './harness/sandbox.mjs';
import { createSdCard } from './harness/sdcard.mjs';

const PLUGIN = new URL('../litres.crosspoint-plugin/plugin.js', import.meta.url);
const MANIFEST = readFileSync(new URL('../litres.crosspoint-plugin/device.json', import.meta.url), 'utf8');
const SHIPPED_CONFIG = readFileSync(new URL('../litres.crosspoint-plugin/config.json', import.meta.url), 'utf8');
const PLUGIN_DIR = '/.crosspoint/plugins/litres';
const CONFIG_FILE = PLUGIN_DIR + '/config.json';
const SESSION_FILE = '/.crosspoint/litres-session.json';
const SITE_FILE = '/.crosspoint/litres-site.json';
const PRODUCTION = 'https://api.litres.ru/foundation/api';
// Every element id the card uses.
const IDS = [
  'litres-account', 'litres-site', 'litres-site-msg', 'litres-address', 'litres-api', 'litres-save', 'litres-restore',
  'litres-settings-msg',
  'litres-signin', 'litres-signout', 'litres-cancel', 'litres-retry',
  'litres-library', 'litres-books-load', 'litres-books-status', 'litres-books-search', 'litres-books-count',
  'litres-books-list', 'litres-books-more', 'litres-books-refresh', 'litres-books-shelf', 'litres-books-sort',
];
// The card's timers run this much faster, so waiting interval + 1 seconds
// between polls takes (interval + 1) * 10 ms.
const SPEEDUP = 100;

// Renders the card against a fake. The SD card starts with config.json
// pointing at the fake with litres.ru (or `config`, or none when `config` is
// null) and,
// when `sid(fake)` gives one, a session file holding it; `prepare(fake, sd)`
// runs before the card renders. `events` records, in order, each relay()
// answer as {relay: url, body, status, retryAfter} and each wait the card
// asks setTimeout for as {wait: ms}. `readFailures` maps an SD path to
// {times, as}: that many of the device's /download reads of it fail first,
// with no answer ('reject') or with the status `as`. `card.reads` counts the
// reads of each path, and `card.readFailures` can be changed as the test goes.
// `card.writes` lists the paths the card writes, in order. The device refuses
// writes to the paths in `refuseWrites`, which `card.refused` holds as a Set
// the test can change. The Plugins page opens with `hash`, such as
// '#litres-dev'.
async function withCard(fn, { fakeOptions, config, sid, prepare, readFailures = {}, refuseWrites = [], hash = '' } = {}) {
  const fake = createFakeLitres(fakeOptions);
  await fake.listen(0);
  const sd = createSdCard();
  if (config !== null) {
    sd.write(CONFIG_FILE, typeof config === 'string' ? config
      : JSON.stringify(config || { api: fake.baseUrl, client_id: PLUGIN_CLIENT_ID, site: 'www.litres.ru' }));
  }
  if (sid) sd.write(SESSION_FILE, JSON.stringify({ sid: sid(fake) }));
  if (prepare) await prepare(fake, sd);
  const events = [];
  const plugin = await loadPlugin(PLUGIN, {
    ids: IDS,
    device: { sd },
    hash,
    globals: {
      setTimeout: (fn, ms, ...args) => {
        events.push({ wait: ms });
        return setTimeout(fn, ms / SPEEDUP, ...args);
      },
    },
  });
  const reads = {};
  const deviceFetch = plugin.context.fetch;
  plugin.context.fetch = async (input, options) => {
    const url = new URL(String(input), 'http://crosspoint.local');
    const path = url.pathname === '/download' ? url.searchParams.get('path') : null;
    if (path !== null) {
      reads[path] = (reads[path] || 0) + 1;
      const failure = readFailures[path];
      if (failure && reads[path] <= failure.times) {
        if (failure.as === 'reject') throw new TypeError('Failed to fetch');
        return new Response('device error', { status: failure.as });
      }
    }
    return deviceFetch(input, options);
  };
  const relay = plugin.api.relay;
  plugin.api.relay = async (method, url, headers, body) => {
    const res = await relay(method, url, headers, body);
    const retryAfter = res.headers.find(([name]) => name === 'retry-after')?.[1];
    events.push({ relay: url, body, status: res.status, retryAfter });
    return res;
  };
  const writes = [];
  const refused = new Set(refuseWrites);
  const writeFile = plugin.api.writeFile;
  plugin.api.writeFile = async (path, data) => {
    writes.push(path);
    // As the host throws for the device's error answer.
    if (refused.has(path)) throw new Error('/api/plugin-fs 500: SD card write failed');
    return writeFile(path, data);
  };
  const container = { innerHTML: '', isConnected: true };
  const el = (id) => plugin.document.elements[id];
  const card = {
    fake, sd, plugin, container, events, el, reads, readFailures, writes, refused,
    relayed: () => events.filter((e) => e.relay),
    account: () => el('litres-account').innerHTML,
    address: () => el('litres-address').innerHTML,
    session: () => sd.readText(SESSION_FILE),
    config: () => JSON.parse(sd.readText(CONFIG_FILE)),
    polls: () => fake.requests.filter((r) => r.path.endsWith('/oauth/token')).length,
  };
  try {
    await plugin.render(container);
    await fn(card);
  } finally {
    container.isConnected = false;
    await fake.close();
  }
}

async function waitFor(check, what, timeout = 3000) {
  const start = Date.now();
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() - start > timeout) assert.fail('timed out waiting for ' + what);
    await sleep(2);
  }
}

// Clicks Sign in and waits for the user code. `done` settles when the
// sign-in ends.
async function startSignIn(card) {
  assert.match(card.account(), /<button id="litres-signin">/);
  const done = card.el('litres-signin').onclick();
  const code = await waitFor(() => /id="litres-code">([^<]*)</.exec(card.account())?.[1], 'the user code');
  return { code, done };
}

const reader = (sd) => createReader({ manifest: MANIFEST, sd, pluginDir: PLUGIN_DIR });

// The waits the card asked setTimeout for, in milliseconds.
const waits = (card) => card.events.filter((e) => e.wait !== undefined).map((e) => e.wait);

// --- Loading -----------------------------------------------------------------

test('without a session the card offers sign-in and sends nothing', async () => {
  await withCard(async (card) => {
    assert.match(card.container.innerHTML, /<h2>Litres<\/h2>/);
    assert.match(card.account(), /Not signed in to Litres\./);
    assert.match(card.account(), /<button id="litres-signin">Sign in<\/button>/);
    assert.ok(card.address().includes(`This plugin is using a test server at ${card.fake.baseUrl}, not Litres.`), card.address());
    assert.deepEqual(card.fake.requests, []);
  });
});

test('with a valid session the card shows who is signed in', async () => {
  await withCard(async (card) => {
    const { fake } = card;
    assert.match(card.account(), new RegExp(`Signed in as <strong>${fake.state.user.profile.first_name}</strong>\\.`));
    assert.match(card.account(), /<button id="litres-signout">Sign out<\/button>/);
    assert.deepEqual(fake.requests.map((r) => [r.method, r.path, r.headers['session-id']]),
      [['GET', '/foundation/api/users/me', fake.seededSession]]);
  }, { sid: (fake) => fake.seededSession });
});

test('a session Litres rejects shows the card as signed out', async () => {
  let revoked;
  await withCard(async (card) => {
    assert.equal(card.relayed()[0].status, 403);
    assert.match(card.account(), /Not signed in to Litres\./);
    assert.match(card.account(), /litres-signin/);
    // The card leaves the file alone; the reader, too, just asks to sign in.
    assert.equal(card.session(), JSON.stringify({ sid: revoked }));
  }, {
    sid: (fake) => {
      revoked = fake.sessions.issue(fake.state.user);
      fake.sessions.revoke(revoked);
      return revoked;
    },
  });
});

test('the card sends the site config.json holds in Client-Host, and litres.ru for one it doesn\'t offer or none', async () => {
  for (const [site, sent] of [['litres.com', 'litres.com'], ['litres-tr.com', 'litres-tr.com'], ['litres.de', 'www.litres.ru'],
    ['www.litres.com', 'www.litres.ru'], ['', 'www.litres.ru'], [42, 'www.litres.ru'], [undefined, 'www.litres.ru']]) {
    await withCard(async (card) => {
      assert.match(card.account(), /Signed in as/, String(site));
      assert.deepEqual(card.fake.requests.map((r) => [r.path, r.headers['client-host']]), [['/foundation/api/users/me', sent]],
        String(site));
    }, {
      sid: (fake) => fake.seededSession,
      prepare: (fake, sd) => sd.write(CONFIG_FILE, JSON.stringify({ api: fake.baseUrl, client_id: PLUGIN_CLIENT_ID, site })),
    });
  }
});

test('the plugin\'s identity isn\'t a setting: config.json can\'t change what the card sends', async () => {
  await withCard(async (card) => {
    assert.match(card.account(), /Signed in as/);
    assert.deepEqual(card.fake.requests.map((r) => [r.path, r.headers['app-id'], r.headers['device-type']]),
      [['/foundation/api/users/me', '196', 'CROSSPOINT']]);
  }, {
    sid: (fake) => fake.seededSession,
    prepare: (fake, sd) => sd.write(CONFIG_FILE, JSON.stringify({
      api: fake.baseUrl, client_id: PLUGIN_CLIENT_ID, site: 'www.litres.ru',
      app_id: '115', device_type: 'OTHER', 'App-Id': '115', 'Device-Type': 'OTHER',
    })),
  });
});

// --- Settings and a session the card can't read --------------------------------------

test('a settings file that is missing or holds no valid address sends nothing, until an address is saved', async () => {
  const configs = [null, 'not json', '[]', JSON.stringify({ api: 'ftp://elsewhere', client_id: '7' }), JSON.stringify({ client_id: '7' })];
  for (const hash of ['', '#litres-dev']) {
    for (const config of configs) {
      const what = hash + ' ' + String(config);
      await withCard(async (card) => {
        // Saving an address is up to the editor, under #litres-dev.
        const offer = hash ? 'Save one below, or press Restore default to use Litres\' own.'
          : 'Press Restore default below to use Litres\' own.';
        assert.equal(card.account(), '<p>The plugin\'s settings hold no valid API address. ' + offer + '</p>', what);
        assert.match(card.address(), /<button id="litres-restore">Restore default<\/button>/, what);
        assert.equal(/id="litres-api"/.test(card.address()), !!hash, what);
        assert.doesNotMatch(card.address(), /using a test server/, what);
        if (hash) {
          assert.equal(card.el('litres-api').value, '', what);
          assert.equal(card.el('litres-save').disabled, false, what);
        }
        assert.deepEqual(card.fake.requests, [], what);
        // Restore default writes production's address, keeping the file's client id.
        await card.el('litres-restore').onclick();
        const clientId = config && config.includes('"7"') ? '7' : PLUGIN_CLIENT_ID;
        assert.deepEqual(card.config(), { api: PRODUCTION, client_id: clientId, site: 'www.litres.ru' }, what);
        assert.match(card.account(), /Not signed in to Litres\./, what);
        assert.equal(card.session(), '{}', what);
        assert.deepEqual(card.fake.requests, [], what);
      }, { config, sid: (fake) => fake.seededSession, hash });
    }
  }
});

test('a settings read that fails once, with no answer or HTTP 500, is tried again', async () => {
  for (const as of ['reject', 500]) {
    await withCard(async (card) => {
      assert.equal(card.reads[CONFIG_FILE], 2, String(as));
      assert.equal(card.el('litres-api').value, card.fake.baseUrl, String(as));
      assert.match(card.account(), /Signed in as/, String(as));
      assert.deepEqual(waits(card), [1000], String(as));
    }, { sid: (fake) => fake.seededSession, readFailures: { [CONFIG_FILE]: { times: 1, as } }, hash: '#litres-dev' });
  }
});

test('a settings read that keeps failing sends nothing and locks the settings, until Try again reads them', async () => {
  await withCard(async (card) => {
    assert.equal(card.reads[CONFIG_FILE], 3);
    assert.match(card.account(), /Could not read the plugin&#39;s settings from the SD card\./);
    assert.match(card.account(), /<button id="litres-retry">Try again<\/button>/);
    assert.deepEqual(card.fake.requests, []);
    assert.equal(card.el('litres-api').value, '');
    for (const id of ['litres-site', 'litres-api', 'litres-save', 'litres-restore']) assert.equal(card.el(id).disabled, true, id);
    // Pressed anyway, Save, Restore default and the site setting leave the files alone.
    const config = card.sd.readText(CONFIG_FILE);
    card.el('litres-api').value = 'http://127.0.0.1:9/foundation/api';
    await card.el('litres-save').onclick();
    await card.el('litres-restore').onclick();
    card.el('litres-site').value = 'litres.com';
    await card.el('litres-site').onchange();
    assert.equal(card.sd.readText(CONFIG_FILE), config);
    assert.equal(card.sd.exists(SITE_FILE), false);
    assert.deepEqual(card.writes, []);
    assert.equal(card.session(), JSON.stringify({ sid: card.fake.seededSession }));
    // Once the SD card answers again.
    card.readFailures[CONFIG_FILE].times = 0;
    await card.el('litres-retry').onclick();
    assert.match(card.account(), /Signed in as/);
    assert.equal(card.el('litres-api').value, card.fake.baseUrl);
    for (const id of ['litres-site', 'litres-api', 'litres-save', 'litres-restore']) assert.equal(card.el(id).disabled, false, id);
  }, { sid: (fake) => fake.seededSession, readFailures: { [CONFIG_FILE]: { times: Infinity, as: 'reject' } }, hash: '#litres-dev' });
});

test('a session read that keeps failing says so instead of showing as signed out', async () => {
  await withCard(async (card) => {
    assert.equal(card.reads[SESSION_FILE], 3);
    assert.match(card.account(), /Could not read your Litres session from the SD card\./);
    assert.doesNotMatch(card.account(), /litres-signin|Not signed in/);
    assert.deepEqual(card.fake.requests, []);
    card.readFailures[SESSION_FILE].times = 0;
    await card.el('litres-retry').onclick();
    assert.match(card.account(), /Signed in as/);
  }, { sid: (fake) => fake.seededSession, readFailures: { [SESSION_FILE]: { times: Infinity, as: 500 } } });
});

test('a session file that is not JSON shows as signed out', async () => {
  await withCard(async (card) => {
    assert.equal(card.reads[SESSION_FILE], 3);
    assert.match(card.account(), /Not signed in to Litres\./);
    assert.deepEqual(card.fake.requests, []);
  }, { prepare: (fake, sd) => sd.write(SESSION_FILE, 'not json') });
});

// --- Sign-in -------------------------------------------------------------------

// The device-code grant's three fields and nothing else: no client secret.
const TOKEN_BODY = new RegExp('^grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code&device_code=[0-9a-f-]{36}&client_id=' +
  PLUGIN_CLIENT_ID + '$');

test('approving the code signs the card in, stores only the session id and shows the name', async () => {
  await withCard(async (card) => {
    const { fake } = card;
    const { code, done } = await startSignIn(card);
    assert.match(code, /^[A-Z2-9]{6}$/);
    // The link opens the approval page with the code filled in.
    const link = `http://${new URL(fake.baseUrl).host}/connect?code=${code}`;
    assert.ok(card.account().includes(`<a href="${link}" target="_blank" rel="noopener">${link}</a>`), card.account());
    await waitFor(() => card.polls() >= 2, 'two pending polls');
    fake.oauth.approve(code);
    await done;

    const { sid } = JSON.parse(card.session());
    assert.equal(card.session(), JSON.stringify({ sid }));
    assert.equal(fake.sessions.lookup(sid), fake.state.user);
    assert.match(card.account(), new RegExp(`Signed in as <strong>${fake.state.user.profile.first_name}</strong>`));

    const [authorize, ...rest] = card.relayed();
    assert.equal(authorize.relay, fake.baseUrl + '/oauth/authorize-device');
    assert.equal(authorize.body, 'client_id=' + PLUGIN_CLIENT_ID);
    assert.equal(fake.requests[0].headers['content-type'], 'application/x-www-form-urlencoded');
    const polls = rest.filter((e) => e.relay.endsWith('/oauth/token'));
    assert.ok(polls.length >= 3);
    assert.ok(polls.every((e) => TOKEN_BODY.test(e.body)), polls[0].body);
    assert.deepEqual(polls.map((e) => e.status).slice(-2), [403, 200]);
    assert.ok(waits(card).every((ms) => ms === 1000), waits(card).join(','));

    // The reader reads the same session file.
    assert.equal((await reader(card.sd).browse({ list: 0 })).state, 'browsing');
  }, { fakeOptions: { deviceInterval: 0 } });
});

test('the card polls one second slower than the interval Litres gives', async () => {
  await withCard(async (card) => {
    const { code, done } = await startSignIn(card);
    // Denied before the first poll, which then ends the sign-in. (The card's
    // sped-up polls would otherwise run into the fake's real-time limit.)
    card.fake.oauth.deny(code);
    await done;
    assert.match(card.account(), /denied/);
    assert.deepEqual(waits(card), [3000]);
  }, { fakeOptions: { deviceInterval: 2 } });
});

test('denying the code stops the sign-in and says so', async () => {
  await withCard(async (card) => {
    const { code, done } = await startSignIn(card);
    card.fake.oauth.deny(code);
    await done;
    assert.match(card.account(), /Sign-in was denied on Litres\./);
    assert.match(card.account(), /<button id="litres-signin">Sign in<\/button>/);
    assert.equal(card.session(), undefined);
    const polls = card.polls();
    await sleep(50);
    assert.equal(card.polls(), polls, 'no polls after the denial');
  }, { fakeOptions: { deviceInterval: 0 } });
});

test('an expired code stops the sign-in and offers to start again', async () => {
  await withCard(async (card) => {
    const first = await startSignIn(card);
    await first.done;
    assert.match(card.account(), /The code expired before it was approved\./);
    assert.match(card.account(), /<button id="litres-signin">Start again<\/button>/);
    assert.equal(card.session(), undefined);
    // Starting again gets a new code.
    const second = await startSignIn(card);
    assert.notEqual(second.code, first.code);
    card.fake.oauth.approve(second.code);
    await second.done;
    assert.match(card.account(), /Signed in as/);
  }, { fakeOptions: { deviceInterval: 0, deviceLifetime: 0.1 } });
});

test('after a 429 the card waits at least Retry-After, then keeps polling', async () => {
  await withCard(async (card) => {
    const { code, done } = await startSignIn(card);
    await waitFor(() => card.relayed().some((e) => e.status === 429), 'a 429');
    card.fake.oauth.approve(code);
    await done;
    assert.match(card.account(), /Signed in as/);
    // The wait after the 429 is the 7 seconds Retry-After asked for, not the
    // usual interval + 1.
    const at = card.events.findIndex((e) => e.status === 429);
    assert.equal(card.events[at].retryAfter, '7');
    assert.equal(card.events.slice(at).find((e) => e.wait !== undefined).wait, 7000);
    assert.equal(card.relayed().at(-2).status, 200);
  }, {
    fakeOptions: { deviceInterval: 0 },
    // A proxy in front of the fake's OAuth endpoints that answers the first
    // poll with 429 and Retry-After: 7, as production does when polled early.
    config: null,
    prepare: (fake, sd) => {
      let limited = false;
      const proxy = (path) => async (ctx) => {
        if (path === '/oauth/token' && !limited) {
          limited = true;
          return raw({
            status: 429,
            headers: { 'content-type': 'application/json', 'retry-after': '7' },
            body: JSON.stringify({ status: 429, error: { type: 'TooManyRequests', title: 'Too many requests', detail: '' } }),
          });
        }
        const res = await fetch(fake.baseUrl + path, {
          method: ctx.method,
          headers: { 'content-type': ctx.headers['content-type'] || '', 'session-id': ctx.headers['session-id'] || '' },
          body: ctx.method === 'GET' ? undefined : ctx.body,
        });
        return raw({ status: res.status, headers: { 'content-type': 'application/json' }, body: await res.text() });
      };
      for (const path of ['/oauth/authorize-device', '/oauth/token']) fake.router.add('POST', '/proxy' + path, proxy(path));
      fake.router.add('GET', '/proxy/users/me', proxy('/users/me'));
      sd.write(CONFIG_FILE, JSON.stringify({ api: fake.baseUrl + '/proxy', client_id: PLUGIN_CLIENT_ID, site: 'www.litres.ru' }));
    },
  });
});

test('once the card leaves the page, no more polls are sent', async () => {
  await withCard(async (card) => {
    const { done } = await startSignIn(card);
    await waitFor(() => card.polls() >= 2, 'two polls');
    card.container.isConnected = false;
    await sleep(30);
    const polls = card.polls();
    await sleep(150);
    assert.equal(card.polls(), polls);
    await done;
  }, { fakeOptions: { deviceInterval: 0 } });
});

test('Cancel stops the sign-in', async () => {
  await withCard(async (card) => {
    const { done } = await startSignIn(card);
    await waitFor(() => card.polls() >= 1, 'a poll');
    card.el('litres-cancel').onclick();
    assert.match(card.account(), /Not signed in to Litres\./);
    await sleep(30);
    const polls = card.polls();
    await sleep(100);
    assert.equal(card.polls(), polls);
    await done;
  }, { fakeOptions: { deviceInterval: 0 } });
});

test('when Litres refuses the client, the card says sign-in failed', async () => {
  // A server that doesn't register the plugin's client_id refuses it.
  await withCard(async (card) => {
    await card.el('litres-signin').onclick();
    assert.match(card.account(), /Sign-in failed: Litres refused the request \(HTTP 401\)\./);
    assert.match(card.account(), /litres-signin/);
    assert.equal(card.polls(), 0);
  }, { fakeOptions: { clients: {} } });
});

test('signing in on the reader signs the card in too', async () => {
  await withCard(async (card) => {
    assert.match(card.account(), new RegExp(`Signed in as <strong>${card.fake.state.user.profile.first_name}</strong>`));
  }, {
    fakeOptions: { deviceInterval: 0 },
    prepare: async (fake, sd) => {
      const onReader = reader(sd);
      const code = await onReader.signIn();
      fake.oauth.approve(code.userCode);
      assert.ok((await onReader.poll()).token);
    },
  });
});

// --- Sign-out ------------------------------------------------------------------

test('signing out ends the session on Litres and empties the session file', async () => {
  let sid;
  await withCard(async (card) => {
    await card.el('litres-signout').onclick();
    const logout = card.fake.requests.find((r) => r.path.endsWith('/auth/logout'));
    assert.equal(logout.method, 'POST');
    assert.equal(logout.headers['session-id'], sid);
    assert.equal(card.fake.sessions.lookup(sid), null);
    assert.equal(card.session(), '{}');
    assert.match(card.account(), /Signed out\./);
    assert.doesNotMatch(card.account(), /may stay active/);
    assert.match(card.account(), /<button id="litres-signin">Sign in<\/button>/);
    // The reader now asks to sign in.
    assert.deepEqual(await reader(card.sd).browse(), { state: 'signing-in' });
  }, { sid: (fake) => (sid = fake.sessions.issue(fake.state.user)) });
});

test('when Litres cannot be reached, sign-out still empties the file and says the session may stay active', async () => {
  await withCard(async (card) => {
    await card.fake.close();
    await card.el('litres-signout').onclick();
    assert.equal(card.session(), '{}');
    assert.match(card.account(),
      /Signed out on this reader\. The session may stay active on Litres for up to a year\. Litres support can end it sooner\./);
    assert.deepEqual(await reader(card.sd).browse(), { state: 'signing-in' });
  }, { sid: (fake) => fake.seededSession });
  // The Litres account can't end the reader's session, so the card never says to.
  assert.doesNotMatch(readFileSync(PLUGIN, 'utf8'), /revoke/i);
});

test('a session Litres already ended signs out without the note', async () => {
  let sid;
  await withCard(async (card) => {
    card.fake.sessions.revoke(sid);
    await card.el('litres-signout').onclick();
    assert.equal(card.session(), '{}');
    assert.match(card.account(), /Signed out\./);
    assert.doesNotMatch(card.account(), /may stay active/);
  }, { sid: (fake) => (sid = fake.sessions.issue(fake.state.user)) });
});

test('when Litres cannot check the session, the card offers to retry or sign out', async () => {
  await withCard(async (card) => {
    assert.match(card.account(), /Could not check your Litres session: Litres could not be reached\./);
    assert.match(card.account(), /litres-retry/);
    await card.el('litres-signout').onclick();
    assert.equal(card.session(), '{}');
    assert.match(card.account(), /may stay active/);
  }, { sid: (fake) => fake.seededSession, prepare: (fake) => fake.close() });
});

// --- The API address setting ----------------------------------------------------------

async function withOtherFake(fn) {
  const other = createFakeLitres({ seed: 'other', deviceInterval: 0 });
  await other.listen(0);
  try {
    await fn(other);
  } finally {
    await other.close();
  }
}

test('saving an address writes config.json, signs out, and later sign-ins go there', async () => {
  await withOtherFake(async (other) => {
    await withCard(async (card) => {
      assert.match(card.account(), /Signed in as/);
      card.el('litres-api').value = ' ' + other.baseUrl + '/ ';
      await card.el('litres-save').onclick();
      assert.deepEqual(card.config(), { api: other.baseUrl, client_id: PLUGIN_CLIENT_ID, site: 'www.litres.ru' });
      assert.equal(card.session(), '{}');
      assert.equal(card.el('litres-api').value, other.baseUrl);
      assert.match(card.el('litres-settings-msg').textContent, /^Saved\./);
      assert.match(card.account(), /Not signed in to Litres\./);

      card.fake.clearRequests();
      const { code, done } = await startSignIn(card);
      other.oauth.approve(code);
      await done;
      assert.deepEqual(card.fake.requests, []);
      assert.ok(other.requests.some((r) => r.path === '/foundation/api/oauth/authorize-device'));
      assert.equal(other.sessions.lookup(JSON.parse(card.session()).sid), other.state.user);
      // The reader goes to the new address too.
      assert.equal((await reader(card.sd).browse({ list: 0 })).request.url,
        other.baseUrl + '/users/me/arts?art_types=0&art_types=24&page=1&page_size=16&limit=17');
    }, { sid: (fake) => fake.seededSession, hash: '#litres-dev' });
  });
});

test('Restore default writes production\'s address and keeps the other settings', async () => {
  await withCard(async (card) => {
    await card.el('litres-restore').onclick();
    assert.deepEqual(card.config(), { api: PRODUCTION, client_id: '7', extra: 'kept', site: 'www.litres.ru' });
    assert.equal(card.el('litres-api').value, PRODUCTION);
    assert.equal(card.session(), '{}');
  }, {
    config: { api: 'http://127.0.0.1:9/foundation/api', client_id: '7', extra: 'kept' },
    sid: () => 'some-session',
    hash: '#litres-dev',
  });
});

test('an address that is not an absolute http(s) URL is refused and nothing changes', async () => {
  await withCard(async (card) => {
    const before = card.sd.readText(CONFIG_FILE);
    for (const value of ['ftp://example.org/api', 'not a url', '/foundation/api', 'javascript:alert(1)',
      'http://example.org/api?x=1', 'http://user:pw@example.org/api', '']) {
      card.el('litres-api').value = value;
      await card.el('litres-save').onclick();
      assert.match(card.el('litres-settings-msg').textContent, /^Enter an absolute address/, value);
      assert.equal(card.sd.readText(CONFIG_FILE), before, value);
      assert.equal(JSON.parse(card.session()).sid, card.fake.seededSession, value);
    }
    assert.match(card.account(), /Signed in as/);
  }, { sid: (fake) => fake.seededSession, hash: '#litres-dev' });
});

test('saving the address unchanged keeps the session', async () => {
  await withCard(async (card) => {
    await card.el('litres-save').onclick();
    assert.equal(card.el('litres-settings-msg').textContent, 'Saved.');
    assert.equal(JSON.parse(card.session()).sid, card.fake.seededSession);
    assert.match(card.account(), /Signed in as/);
  }, { sid: (fake) => fake.seededSession, hash: '#litres-dev' });
});

// --- The Litres site ----------------------------------------------------------------

// The sites the card offers, as [host, label], in its order.
const SITES = [['www.litres.ru', 'litres.ru'], ['litres.com', 'litres.com'], ['litres.pl', 'litres.pl'],
  ['litres.az', 'litres.az'], ['litres.uz', 'litres.uz'], ['litres-tr.com', 'litres-tr.com']];
const WARNING = 'Books already on the reader keep the names they got on litres.ru, so this page won\'t mark them as on ' +
  'the reader, and sending one again makes a second copy and uses another download.';

// The site setting's options, as [value, label].
function siteOptions(card) {
  const select = /<select id="litres-site">(.*?)<\/select>/.exec(card.container.innerHTML)[1];
  return [...select.matchAll(/<option value="([^"]*)">(.*?)<\/option>/g)].map(([, value, label]) => [value, label]);
}

// Chooses a site, as the browser does: the select's value, then change.
function chooseSite(card, host) {
  card.el('litres-site').value = host;
  return card.el('litres-site').onchange();
}

// config.json on the fake's address, with a client id the card must keep.
const onFake = (site) => (fake, sd) => sd.write(CONFIG_FILE, JSON.stringify({ api: fake.baseUrl, client_id: '7', site }));

test('the Litres site setting offers the six sites in order, above the API address, with the configured one chosen', async () => {
  for (const [site, chosen] of [['litres.com', 'litres.com'], ['litres-tr.com', 'litres-tr.com'], ['litres.de', 'www.litres.ru'],
    [undefined, 'www.litres.ru']]) {
    await withCard(async (card) => {
      assert.deepEqual(siteOptions(card), SITES, String(site));
      assert.equal(card.el('litres-site').value, chosen, String(site));
      assert.equal(card.el('litres-site').disabled, false, String(site));
      const html = card.container.innerHTML;
      assert.ok(html.indexOf('<h3>Litres site</h3>') < html.indexOf('<select id="litres-site">'));
      assert.ok(html.indexOf('<select id="litres-site">') < html.indexOf('<div id="litres-address">'));
    }, { prepare: onFake(site) });
  }
});

test('signed out on production, choosing litres.com saves it with its own API address, and leaves the session file', async () => {
  await withCard(async (card) => {
    assert.match(card.account(), /Not signed in to Litres\./);
    await chooseSite(card, 'litres.com');
    assert.deepEqual(card.writes, [SITE_FILE, CONFIG_FILE]);
    assert.equal(card.sd.readText(SITE_FILE), JSON.stringify({ site: 'litres.com' }));
    assert.deepEqual(card.config(), { api: 'https://api.litres.com/foundation/api', client_id: PLUGIN_CLIENT_ID, site: 'litres.com' });
    assert.equal(card.session(), '{}');
    assert.equal(card.el('litres-site').value, 'litres.com');
    assert.equal(card.el('litres-api').value, 'https://api.litres.com/foundation/api');
    assert.equal(card.el('litres-site-msg').textContent, WARNING);
    assert.match(card.account(), /Not signed in to Litres\./);
    // Nothing went to Litres, which the device can't reach here anyway.
    assert.deepEqual(card.relayed(), []);
  }, {
    config: { api: PRODUCTION, client_id: PLUGIN_CLIENT_ID, site: 'www.litres.ru' },
    prepare: (fake, sd) => sd.write(SESSION_FILE, '{}'),
    hash: '#litres-dev',
  });
});

test('on a test address, choosing litres.pl keeps it first, keeps the address, client and session, and warns', async () => {
  await withCard(async (card) => {
    assert.match(card.account(), /Signed in as/);
    const account = card.account();
    card.fake.clearRequests();
    await chooseSite(card, 'litres.pl');
    assert.deepEqual(card.writes, [SITE_FILE, CONFIG_FILE]);
    assert.equal(card.sd.readText(SITE_FILE), JSON.stringify({ site: 'litres.pl' }));
    assert.deepEqual(card.config(), { api: card.fake.baseUrl, client_id: '7', site: 'litres.pl' });
    assert.equal(card.session(), JSON.stringify({ sid: card.fake.seededSession }));
    assert.equal(card.account(), account);
    assert.equal(card.el('litres-api').value, card.fake.baseUrl);
    assert.equal(card.el('litres-site-msg').textContent, WARNING);
    // The session isn't checked again.
    assert.deepEqual(card.fake.requests, []);
  }, { sid: (fake) => fake.seededSession, prepare: onFake('www.litres.ru'), hash: '#litres-dev' });
});

test('choosing litres.com over another site warns with that site\'s name', async () => {
  await withCard(async (card) => {
    await chooseSite(card, 'litres.com');
    assert.equal(card.el('litres-site-msg').textContent, WARNING.replace('on litres.ru', 'on litres.pl'));
    assert.deepEqual(card.config(), { api: card.fake.baseUrl, client_id: '7', site: 'litres.com' });
  }, { prepare: onFake('litres.pl') });
});

test('choosing the site already chosen writes nothing and warns of nothing', async () => {
  await withCard(async (card) => {
    const config = card.sd.readText(CONFIG_FILE);
    await chooseSite(card, 'litres.pl');
    assert.deepEqual(card.writes, []);
    assert.equal(card.sd.readText(CONFIG_FILE), config);
    assert.equal(card.el('litres-site-msg').textContent, '');
    assert.equal(card.el('litres-site').value, 'litres.pl');
  }, { prepare: onFake('litres.pl') });
});

test('a refused write of the kept site changes nothing, and says so', async () => {
  await withCard(async (card) => {
    const config = card.sd.readText(CONFIG_FILE);
    await chooseSite(card, 'litres.com');
    assert.deepEqual(card.writes, [SITE_FILE]);
    assert.equal(card.sd.readText(CONFIG_FILE), config);
    assert.equal(card.sd.exists(SITE_FILE), false);
    assert.equal(card.el('litres-site').value, 'www.litres.ru');
    assert.equal(card.el('litres-site-msg').textContent, 'Could not save your Litres site: /api/plugin-fs 500: SD card write failed');
    assert.match(card.account(), /Signed in as/);
  }, { sid: (fake) => fake.seededSession, prepare: onFake('www.litres.ru'), refuseWrites: [SITE_FILE] });
});

test('a refused write of config.json says so, and leaves the new site where the card keeps it', async () => {
  await withCard(async (card) => {
    const config = card.sd.readText(CONFIG_FILE);
    await chooseSite(card, 'litres.com');
    assert.deepEqual(card.writes, [SITE_FILE, CONFIG_FILE]);
    assert.equal(card.sd.readText(CONFIG_FILE), config);
    assert.equal(card.sd.readText(SITE_FILE), JSON.stringify({ site: 'litres.com' }));
    // The card goes on with config.json's site, as the reader does.
    assert.equal(card.el('litres-site').value, 'www.litres.ru');
    assert.equal(card.el('litres-site-msg').textContent, 'Could not save litres.com in the plugin\'s settings: ' +
      '/api/plugin-fs 500: SD card write failed. This page tries again the next time it opens.');
    assert.match(card.account(), /Signed in as/);
  }, { sid: (fake) => fake.seededSession, prepare: onFake('www.litres.ru'), refuseWrites: [CONFIG_FILE] });
});

// The site the card keeps, as it writes it.
const keep = (site) => JSON.stringify({ site });
const RESTORED = 'Restored your Litres site, litres.com, after a plugin update set it back to litres.ru.';

test('after a plugin update reset config.json, the card restores the kept site with its API address, and says so', async () => {
  await withCard(async (card) => {
    assert.deepEqual(card.writes, [CONFIG_FILE]);
    assert.deepEqual(card.config(), { api: 'https://api.litres.com/foundation/api', client_id: PLUGIN_CLIENT_ID, site: 'litres.com' });
    assert.equal(card.sd.readText(SITE_FILE), keep('litres.com'));
    assert.equal(card.el('litres-site').value, 'litres.com');
    assert.equal(card.el('litres-api').value, 'https://api.litres.com/foundation/api');
    assert.equal(card.el('litres-site-msg').textContent, RESTORED);
    assert.match(card.account(), /Not signed in to Litres\./);
    assert.deepEqual(card.relayed(), []);
  }, { config: SHIPPED_CONFIG, prepare: (fake, sd) => sd.write(SITE_FILE, keep('litres.com')), hash: '#litres-dev' });
});

test('on a test address, the card restores the kept site and keeps the address, before its first request', async () => {
  let atFirstRequest;
  await withCard(async (card) => {
    assert.deepEqual(JSON.parse(atFirstRequest), { api: card.fake.baseUrl, client_id: '7', site: 'litres.com' });
    assert.deepEqual(card.fake.requests.map((r) => [r.path, r.headers['client-host']]), [['/foundation/api/users/me', 'litres.com']]);
    assert.match(card.account(), /Signed in as/);
    assert.equal(card.el('litres-site-msg').textContent, RESTORED);
  }, {
    sid: (fake) => fake.seededSession,
    prepare: (fake, sd) => {
      onFake('www.litres.ru')(fake, sd);
      sd.write(SITE_FILE, keep('litres.com'));
      // config.json as it stands when the fake logs its first request.
      fake.requests.push = function push(...entries) {
        atFirstRequest ??= sd.readText(CONFIG_FILE);
        return Array.prototype.push.apply(this, entries);
      };
    },
  });
});

test('with no site kept, or one the card doesn\'t offer, the card writes nothing and sends config.json\'s site', async () => {
  for (const kept of [null, 'not json', '[]', '{}', keep('litres.de'), keep('www.litres.com'), keep(42)]) {
    await withCard(async (card) => {
      assert.deepEqual(card.writes, [], String(kept));
      assert.equal(card.el('litres-site-msg').textContent, '', String(kept));
      assert.equal(card.el('litres-site').value, 'litres.pl', String(kept));
      assert.deepEqual(card.fake.requests.map((r) => r.headers['client-host']), ['litres.pl'], String(kept));
    }, {
      sid: (fake) => fake.seededSession,
      prepare: (fake, sd) => {
        onFake('litres.pl')(fake, sd);
        if (kept !== null) sd.write(SITE_FILE, kept);
      },
    });
  }
});

test('a kept site that fails to read once, with no answer or HTTP 500, is read again and restored', async () => {
  for (const as of ['reject', 500]) {
    await withCard(async (card) => {
      assert.equal(card.reads[SITE_FILE], 2, String(as));
      assert.deepEqual(waits(card), [1000], String(as));
      assert.equal(card.config().site, 'litres.com', String(as));
      assert.equal(card.el('litres-site-msg').textContent, RESTORED, String(as));
    }, {
      config: SHIPPED_CONFIG,
      prepare: (fake, sd) => sd.write(SITE_FILE, keep('litres.com')),
      readFailures: { [SITE_FILE]: { times: 1, as } },
    });
  }
});

test('a kept site that can\'t be read sends nothing and says the settings can\'t be read, until Try again reads it', async () => {
  await withCard(async (card) => {
    assert.equal(card.reads[SITE_FILE], 3);
    assert.match(card.account(), /Could not read the plugin&#39;s settings from the SD card\./);
    assert.match(card.account(), /<button id="litres-retry">Try again<\/button>/);
    assert.deepEqual(card.fake.requests, []);
    assert.deepEqual(card.writes, []);
    for (const id of ['litres-site', 'litres-api', 'litres-save', 'litres-restore']) assert.equal(card.el(id).disabled, true, id);
    // Once the SD card answers again.
    card.readFailures[SITE_FILE].times = 0;
    await card.el('litres-retry').onclick();
    assert.match(card.account(), /Signed in as/);
    assert.equal(card.config().site, 'litres.com');
    assert.deepEqual(card.fake.requests.map((r) => r.headers['client-host']), ['litres.com']);
    for (const id of ['litres-site', 'litres-api', 'litres-save', 'litres-restore']) assert.equal(card.el(id).disabled, false, id);
  }, {
    sid: (fake) => fake.seededSession,
    prepare: (fake, sd) => {
      onFake('www.litres.ru')(fake, sd);
      sd.write(SITE_FILE, keep('litres.com'));
    },
    readFailures: { [SITE_FILE]: { times: Infinity, as: 500 } },
    hash: '#litres-dev',
  });
});

test('a refused restore says so, and the card goes on with config.json\'s site, as the reader does', async () => {
  await withCard(async (card) => {
    assert.deepEqual(card.writes, [CONFIG_FILE]);
    assert.equal(card.config().site, 'www.litres.ru');
    assert.equal(card.el('litres-site').value, 'www.litres.ru');
    assert.equal(card.el('litres-site-msg').textContent, 'Could not restore your Litres site, litres.com, after a plugin update ' +
      'set it back to litres.ru: /api/plugin-fs 500: SD card write failed');
    assert.deepEqual(card.fake.requests.map((r) => r.headers['client-host']), ['www.litres.ru']);
    assert.match(card.account(), /Signed in as/);
  }, {
    sid: (fake) => fake.seededSession,
    prepare: (fake, sd) => {
      onFake('www.litres.ru')(fake, sd);
      sd.write(SITE_FILE, keep('litres.com'));
    },
    refuseWrites: [CONFIG_FILE],
  });
});

test('without config.json, the card uses the kept site, and Restore default writes it with its API address', async () => {
  await withCard(async (card) => {
    assert.match(card.account(), /The plugin's settings hold no valid API address\./);
    assert.deepEqual(card.writes, []);
    assert.equal(card.el('litres-site').value, 'litres.com');
    assert.equal(card.el('litres-site-msg').textContent, '');
    await card.el('litres-restore').onclick();
    assert.deepEqual(card.config(), { api: 'https://api.litres.com/foundation/api', client_id: PLUGIN_CLIENT_ID, site: 'litres.com' });
    assert.match(card.account(), /Not signed in to Litres\./);
    assert.deepEqual(card.fake.requests, []);
  }, { config: null, prepare: (fake, sd) => sd.write(SITE_FILE, keep('litres.com')) });
});

// --- The developer switch ------------------------------------------------------------

// Every site's API address on production, litres.ru's first.
const PRODUCTION_APIS = SITES.map(([host]) => (host === 'www.litres.ru' ? PRODUCTION : `https://api.${host}/foundation/api`));
const notice = (api) => `<p>This plugin is using a test server at ${api}, not Litres.</p>` +
  '<p><button id="litres-restore">Restore default</button></p>';

test('without #litres-dev, the card has no field for the API address', async () => {
  for (const config of [undefined, { api: PRODUCTION, client_id: PLUGIN_CLIENT_ID, site: 'www.litres.ru' }, null]) {
    await withCard(async (card) => {
      const html = card.container.innerHTML + card.address();
      assert.doesNotMatch(html, /id="litres-api"|id="litres-save"|<h3>API address<\/h3>/, JSON.stringify(config));
    }, { config });
  }
});

test('on any of production\'s six addresses, the card shows nothing about the API address', async () => {
  assert.ok(PRODUCTION_APIS.includes('https://api.litres-tr.com/foundation/api'));
  for (const api of PRODUCTION_APIS) {
    await withCard(async (card) => {
      assert.equal(card.address(), '', api);
      assert.match(card.account(), /Not signed in to Litres\./, api);
    }, { config: { api, client_id: PLUGIN_CLIENT_ID, site: 'www.litres.ru' } });
  }
});

test('any other address shows as a test server, with Restore default and no field to change it', async () => {
  const addresses = [(fake) => fake.baseUrl, () => 'https://api.litres.de/foundation/api',
    () => 'https://api.litres.ru/foundation/api/v2'];
  for (const api of addresses) {
    await withCard(async (card) => {
      assert.equal(card.address(), notice(api(card.fake)));
    }, { prepare: (fake, sd) => sd.write(CONFIG_FILE, JSON.stringify({ api: api(fake), client_id: PLUGIN_CLIENT_ID, site: 'www.litres.ru' })) });
  }
});

test('Restore default next to a test address goes back to the chosen site\'s API address, and signs out', async () => {
  await withCard(async (card) => {
    assert.match(card.account(), /Signed in as/);
    await card.el('litres-restore').onclick();
    assert.deepEqual(card.config(), { api: 'https://api.litres.com/foundation/api', client_id: '7', site: 'litres.com' });
    assert.equal(card.session(), '{}');
    assert.match(card.account(), /Not signed in to Litres\./);
    assert.equal(card.address(), '');
    assert.equal(card.el('litres-settings-msg').textContent, 'Saved. Sign in again to use the new address.');
    // The reader reads the emptied session file too.
    assert.deepEqual(await reader(card.sd).browse(), { state: 'signing-in' });
  }, { sid: (fake) => fake.seededSession, prepare: onFake('litres.com') });
});

test('with #litres-dev, moving between production\'s addresses keeps the session, and moving to a test address clears it', async () => {
  await withCard(async (card) => {
    const session = card.session();
    assert.equal(card.el('litres-api').value, PRODUCTION);
    card.el('litres-api').value = 'https://api.litres.com/foundation/api';
    await card.el('litres-save').onclick();
    assert.deepEqual(card.config(), { api: 'https://api.litres.com/foundation/api', client_id: PLUGIN_CLIENT_ID, site: 'www.litres.ru' });
    assert.equal(card.session(), session);
    assert.equal(card.el('litres-settings-msg').textContent, 'Saved.');
    assert.deepEqual(card.writes, [CONFIG_FILE]);

    card.el('litres-api').value = card.fake.baseUrl;
    await card.el('litres-save').onclick();
    assert.equal(card.config().api, card.fake.baseUrl);
    assert.equal(card.session(), '{}');
    assert.match(card.account(), /Not signed in to Litres\./);
  }, { config: { api: PRODUCTION, client_id: PLUGIN_CLIENT_ID, site: 'www.litres.ru' }, sid: () => 'a-production-session', hash: '#litres-dev' });
});

test('adding or removing #litres-dev shows or hides the editor, with no request to the fake or the SD card', async () => {
  await withCard(async (card) => {
    const requests = card.fake.requests.length;
    const reads = JSON.stringify(card.reads);
    assert.equal(card.address(), notice(card.fake.baseUrl));
    card.plugin.setHash('#litres-dev');
    assert.match(card.address(), /^<h3>API address<\/h3>.*<input id="litres-api" type="url"/);
    assert.equal(card.el('litres-api').value, card.fake.baseUrl);
    assert.equal(card.el('litres-save').disabled, false);
    card.plugin.setHash('');
    assert.equal(card.address(), notice(card.fake.baseUrl));
    card.plugin.setHash('#litres');
    assert.equal(card.address(), notice(card.fake.baseUrl));
    assert.equal(card.fake.requests.length, requests);
    assert.equal(JSON.stringify(card.reads), reads);
    assert.deepEqual(card.writes, []);
    assert.match(card.account(), /Signed in as/);
  }, { sid: (fake) => fake.seededSession });
});

test('without an address, adding or removing #litres-dev words what the card offers for the view', async () => {
  await withCard(async (card) => {
    assert.match(card.account(), /Press Restore default below to use Litres' own\./);
    card.plugin.setHash('#litres-dev');
    assert.match(card.account(), /Save one below, or press Restore default to use Litres' own\./);
    card.plugin.setHash('');
    assert.match(card.account(), /Press Restore default below to use Litres' own\./);
    assert.deepEqual(card.fake.requests, []);
  }, { config: null });
});

test('docs/development.md lists each site\'s API address, the developer switch, and what an update does', () => {
  const docs = readFileSync(new URL('../docs/development.md', import.meta.url), 'utf8');
  const start = docs.indexOf('## API address');
  assert.ok(start > 0, 'docs/development.md has an "API address" section');
  const section = docs.slice(start, docs.indexOf('\n## ', start + 1));
  SITES.forEach(([host, label], i) => {
    assert.ok(section.includes(`| ${label} | \`${host}\` | \`${PRODUCTION_APIS[i]}\` |`), label);
  });
  const text = section.replace(/\s+/g, ' ');
  assert.ok(text.includes('open the web UI\'s Plugins page as `/plugins#litres-dev`'));
  assert.ok(text.includes('"This plugin is using a test server at <address>, not Litres." with **Restore default**'));
  assert.ok(text.includes('Choosing a site on the card keeps a test address'));
  assert.ok(text.includes('Updating the plugin installs `config.json` again, with litres.ru and its address'));
  assert.ok(text.includes('the kept site wins over a site edited into `config.json` by hand'));
});

// --- Escaping -----------------------------------------------------------------------

const MARKUP = '<img src=x onerror=alert(1)>&"\'';
const ESCAPED = '&#60;img src=x onerror=alert(1)&#62;&#38;&#34;&#39;';

test('the user name is escaped', async () => {
  await withCard(async (card) => {
    assert.ok(card.account().includes('Signed in as <strong>' + ESCAPED + '</strong>'), card.account());
    assert.doesNotMatch(card.account(), /<img/);
  }, {
    sid: (fake) => {
      fake.state.user.profile.first_name = MARKUP;
      return fake.seededSession;
    },
  });
});

// A server whose device-code answer carries markup in the code and the link.
function hostileDeviceCode(fake, sd, data) {
  fake.router.add('POST', '/hostile/oauth/authorize-device', () => ({
    data: { device_code: 'd', interval: 5, expires_in: 900, ...data },
  }));
  sd.write(CONFIG_FILE, JSON.stringify({ api: fake.baseUrl + '/hostile', client_id: PLUGIN_CLIENT_ID, site: 'www.litres.ru' }));
}

test('a test address is escaped in its notice', async () => {
  await withCard(async (card) => {
    assert.equal(card.address(), notice('http://127.0.0.1:9/&#60;b&#62;&#39;x&#60;/b&#62;'));
    assert.doesNotMatch(card.address(), /<b>/);
  }, { config: { api: "http://127.0.0.1:9/<b>'x</b>", client_id: PLUGIN_CLIENT_ID, site: 'www.litres.ru' } });
});

test('the user code and the link are escaped', async () => {
  await withCard(async (card) => {
    const { code, done } = await startSignIn(card);
    assert.equal(code, ESCAPED);
    const link = 'http://x.invalid/connect?code=' + ESCAPED;
    assert.ok(card.account().includes(`<a href="${link}" target="_blank" rel="noopener">${link}</a>`), card.account());
    assert.doesNotMatch(card.account(), /<img/);
    card.el('litres-cancel').onclick();
    await done;
  }, {
    config: null,
    prepare: (fake, sd) => hostileDeviceCode(fake, sd, {
      user_code: MARKUP,
      verification_uri_complete: 'http://x.invalid/connect?code=' + MARKUP,
    }),
  });
});

test('a link that is not http(s) is not made clickable', async () => {
  await withCard(async (card) => {
    const { done } = await startSignIn(card);
    assert.doesNotMatch(card.account(), /href=|javascript:/);
    assert.match(card.account(), /Go to Litres on a device where you are signed in to Litres/);
    card.el('litres-cancel').onclick();
    await done;
  }, {
    config: null,
    prepare: (fake, sd) => hostileDeviceCode(fake, sd, { user_code: 'ABC234', verification_uri_complete: 'javascript:alert(1)' }),
  });
});

test('when Litres cannot be reached, the card says sign-in failed', async () => {
  await withCard(async (card) => {
    await card.fake.close();
    await card.el('litres-signin').onclick();
    assert.match(card.account(), /Sign-in failed: Litres could not be reached\./);
    assert.match(card.account(), /litres-signin/);
  });
});
