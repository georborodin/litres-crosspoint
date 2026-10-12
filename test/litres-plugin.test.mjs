// litres/plugin.js, the card in the CrossPoint web UI, run in the harness
// against the fake API.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { raw } from '../dev/fake-litres/router.mjs';
import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import { createReader } from './harness/device-json.mjs';
import { loadPlugin } from './harness/sandbox.mjs';
import { createSdCard } from './harness/sdcard.mjs';

const PLUGIN = new URL('../litres/plugin.js', import.meta.url);
const MANIFEST = readFileSync(new URL('../litres/device.json', import.meta.url), 'utf8');
const PLUGIN_DIR = '/.crosspoint/plugins/litres';
const CONFIG_FILE = PLUGIN_DIR + '/config.json';
const SESSION_FILE = '/.crosspoint/litres-session.json';
const PRODUCTION = 'https://api.litres.ru/foundation/api';
// Every element id the card uses.
const IDS = [
  'litres-account', 'litres-api', 'litres-save', 'litres-restore', 'litres-settings-msg',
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
async function withCard(fn, { fakeOptions, config, sid, prepare, readFailures = {} } = {}) {
  const fake = createFakeLitres(fakeOptions);
  await fake.listen(0);
  const sd = createSdCard();
  if (config !== null) {
    sd.write(CONFIG_FILE, typeof config === 'string' ? config
      : JSON.stringify(config || { api: fake.baseUrl, client_id: '0', site: 'www.litres.ru' }));
  }
  if (sid) sd.write(SESSION_FILE, JSON.stringify({ sid: sid(fake) }));
  if (prepare) await prepare(fake, sd);
  const events = [];
  const plugin = await loadPlugin(PLUGIN, {
    ids: IDS,
    device: { sd },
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
  const container = { innerHTML: '', isConnected: true };
  const el = (id) => plugin.document.elements[id];
  const card = {
    fake, sd, plugin, container, events, el, reads, readFailures,
    relayed: () => events.filter((e) => e.relay),
    account: () => el('litres-account').innerHTML,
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
    assert.equal(card.el('litres-api').value, card.fake.baseUrl);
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
      assert.deepEqual(card.fake.requests.map((r) => [r.path, r.headers['client-host']]), [['/foundation/api/users/me', sent]], String(site));
    }, {
      sid: (fake) => fake.seededSession,
      prepare: (fake, sd) => sd.write(CONFIG_FILE, JSON.stringify({ api: fake.baseUrl, client_id: '0', site })),
    });
  }
});

// --- Settings and a session the card can't read --------------------------------------

test('a settings file that is missing or holds no valid address sends nothing, until an address is saved', async () => {
  const configs = [null, 'not json', '[]', JSON.stringify({ api: 'ftp://elsewhere', client_id: '7' }), JSON.stringify({ client_id: '7' })];
  for (const config of configs) {
    await withCard(async (card) => {
      assert.match(card.account(), /The plugin's settings hold no valid API address\./, String(config));
      assert.doesNotMatch(card.account(), /<button/, String(config));
      assert.equal(card.el('litres-api').value, '', String(config));
      assert.equal(card.el('litres-save').disabled, false, String(config));
      assert.deepEqual(card.fake.requests, [], String(config));
      // Restore default writes production's address, keeping the file's client id.
      await card.el('litres-restore').onclick();
      assert.deepEqual(card.config(), { api: PRODUCTION, client_id: config && config.includes('"7"') ? '7' : '0', site: 'www.litres.ru' },
        String(config));
      assert.match(card.account(), /Not signed in to Litres\./, String(config));
      assert.equal(card.session(), '{}', String(config));
      assert.deepEqual(card.fake.requests, [], String(config));
    }, { config, sid: (fake) => fake.seededSession });
  }
});

test('a settings read that fails once, with no answer or HTTP 500, is tried again', async () => {
  for (const as of ['reject', 500]) {
    await withCard(async (card) => {
      assert.equal(card.reads[CONFIG_FILE], 2, String(as));
      assert.equal(card.el('litres-api').value, card.fake.baseUrl, String(as));
      assert.match(card.account(), /Signed in as/, String(as));
      assert.deepEqual(waits(card), [1000], String(as));
    }, { sid: (fake) => fake.seededSession, readFailures: { [CONFIG_FILE]: { times: 1, as } } });
  }
});

test('a settings read that keeps failing sends nothing and locks the settings, until Try again reads them', async () => {
  await withCard(async (card) => {
    assert.equal(card.reads[CONFIG_FILE], 3);
    assert.match(card.account(), /Could not read the plugin&#39;s settings from the SD card\./);
    assert.match(card.account(), /<button id="litres-retry">Try again<\/button>/);
    assert.deepEqual(card.fake.requests, []);
    assert.equal(card.el('litres-api').value, '');
    for (const id of ['litres-api', 'litres-save', 'litres-restore']) assert.equal(card.el(id).disabled, true, id);
    // Pressed anyway, Save and Restore default leave the files alone.
    const config = card.sd.readText(CONFIG_FILE);
    card.el('litres-api').value = 'http://127.0.0.1:9/foundation/api';
    await card.el('litres-save').onclick();
    await card.el('litres-restore').onclick();
    assert.equal(card.sd.readText(CONFIG_FILE), config);
    assert.equal(card.session(), JSON.stringify({ sid: card.fake.seededSession }));
    // Once the SD card answers again.
    card.readFailures[CONFIG_FILE].times = 0;
    await card.el('litres-retry').onclick();
    assert.match(card.account(), /Signed in as/);
    assert.equal(card.el('litres-api').value, card.fake.baseUrl);
    for (const id of ['litres-api', 'litres-save', 'litres-restore']) assert.equal(card.el(id).disabled, false, id);
  }, { sid: (fake) => fake.seededSession, readFailures: { [CONFIG_FILE]: { times: Infinity, as: 'reject' } } });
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

const TOKEN_BODY = /^grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code&device_code=[0-9a-f-]{36}&client_id=0$/;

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
    assert.equal(authorize.body, 'client_id=0');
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
      sd.write(CONFIG_FILE, JSON.stringify({ api: fake.baseUrl + '/proxy', client_id: '0', site: 'www.litres.ru' }));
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
  // Production refuses the placeholder client_id; a fake without it does too.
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
      /Signed out on this reader\. The session may stay active on Litres until you revoke it from your Litres account\./);
    assert.deepEqual(await reader(card.sd).browse(), { state: 'signing-in' });
  }, { sid: (fake) => fake.seededSession });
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
      assert.deepEqual(card.config(), { api: other.baseUrl, client_id: '0', site: 'www.litres.ru' });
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
        other.baseUrl + '/users/me/arts?art_groups=1&limit=16');
    }, { sid: (fake) => fake.seededSession });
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
  }, { sid: (fake) => fake.seededSession });
});

test('saving the address unchanged keeps the session', async () => {
  await withCard(async (card) => {
    await card.el('litres-save').onclick();
    assert.equal(card.el('litres-settings-msg').textContent, 'Saved.');
    assert.equal(JSON.parse(card.session()).sid, card.fake.seededSession);
    assert.match(card.account(), /Signed in as/);
  }, { sid: (fake) => fake.seededSession });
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
  sd.write(CONFIG_FILE, JSON.stringify({ api: fake.baseUrl + '/hostile', client_id: '0', site: 'www.litres.ru' }));
}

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
