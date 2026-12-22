import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs, { readFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';

import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import { paramsInvalid } from '../dev/fake-litres/errors.mjs';
import { raw } from '../dev/fake-litres/router.mjs';
import { ARCHIVED, AUDIOBOOK, READING, TEXT_BOOK, TEXT_BOOK_TYPES, readingState } from '../dev/fake-litres/state.mjs';
import { COVER_HOSTS, IDENTITY, REQUESTS, SITES, coverAddress, selectRequests } from '../dev/contract-check/registry.mjs';
import { PRODUCTION, isImage, resolveRun, runContractCheck } from '../dev/contract-check/run.mjs';
import { compareShapes, extractShape } from '../dev/contract-check/shape.mjs';
import { readSid, sidFilePath } from '../dev/contract-check/sid-file.mjs';
import { parseManifest, render } from './harness/device-json.mjs';

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

// What a run sends when no request is named.
const DEFAULT_RUN = REQUESTS.filter((r) => !r.sideEffects);

const shape = (status, body) => extractShape(status, typeof body === 'string' ? body : JSON.stringify(body));
const paths = (s) => Object.fromEntries([...s.paths].map(([p, t]) => [p, [...t].sort().join('|')]));

const tempDirs = [];
after(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contract-check-'));
  tempDirs.push(dir);
  return dir;
}

function writeSid(dir, sid, mode = 0o600, name = 'sid') {
  const file = path.join(dir, name);
  fs.writeFileSync(file, sid + '\n');
  fs.chmodSync(file, mode);
  return file;
}

// --- Shapes ------------------------------------------------------------------

test('a shape is the status plus key paths with types, values dropped', () => {
  const s = shape(200, { status: 200, error: null, payload: { data: { id: 7, name: 'Vera', ok: true } } });
  assert.equal(s.status, 200);
  assert.deepEqual(paths(s), {
    '': 'object', status: 'number', error: 'null', payload: 'object', 'payload.data': 'object',
    'payload.data.id': 'number', 'payload.data.name': 'string', 'payload.data.ok': 'boolean',
  });
});

test('arrays collapse to [] with their element shapes merged', () => {
  const s = shape(200, { list: [{ a: 1 }, { a: 'x', b: null }, 5] });
  assert.deepEqual(paths(s), {
    '': 'object', list: 'array', 'list[]': 'number|object', 'list[].a': 'number|string', 'list[].b': 'null',
  });
});

test('data-like object keys collapse to *', () => {
  const s = shape(200, { byId: { 123: { t: 'a' }, 456: { t: 'b' } }, 'deadbeefdeadbeef00': 1 });
  assert.deepEqual(Object.keys(paths(s)).sort(), ['', '*', 'byId', 'byId.*', 'byId.*.t']);
});

test('empty and non-JSON bodies have a body type', () => {
  assert.deepEqual(paths(shape(404, '')), { '': 'empty' });
  assert.deepEqual(paths(shape(502, '<html>')), { '': 'text' });
});

test('matching shapes match, whatever the values', () => {
  const diff = compareShapes(shape(200, { a: 1, b: 'x' }), shape(200, { a: 2, b: 'y' }));
  assert.equal(diff.match, true);
  assert.equal(diff.compared, 3);
});

test('a key path only the fake has fails, naming it', () => {
  const diff = compareShapes(shape(200, { a: 1 }), shape(200, { a: 1, extra: { deep: 's' } }));
  assert.equal(diff.match, false);
  assert.deepEqual(diff.fakeOnly.map((f) => f.path), ['extra', 'extra.deep']);
});

test('a type mismatch fails, naming the path and both types', () => {
  const diff = compareShapes(shape(200, { id: 7 }), shape(200, { id: '7' }));
  assert.equal(diff.match, false);
  assert.deepEqual(diff.conflicts, [{ path: 'id', production: ['number'], fake: ['string'] }]);
});

test('null on either side is compatible, including what is below it', () => {
  assert.equal(compareShapes(shape(200, { a: null }), shape(200, { a: 'x' })).match, true);
  assert.equal(compareShapes(shape(200, { a: 'x' }), shape(200, { a: null })).match, true);
  const diff = compareShapes(shape(200, { avatar: null }), shape(200, { avatar: { url: 'u', w: 1 } }));
  assert.equal(diff.match, true);
  assert.deepEqual(diff.fakeOnly, []);
  assert.deepEqual(compareShapes(shape(200, { avatar: { url: 'u' } }), shape(200, { avatar: null })).productionOnly, []);
});

test('key paths only production has are listed for information and pass', () => {
  const diff = compareShapes(shape(200, { a: 1, more: { b: true } }), shape(200, { a: 1 }));
  assert.equal(diff.match, true);
  assert.deepEqual(diff.productionOnly, [{ path: 'more', types: ['object'] }, { path: 'more.b', types: ['boolean'] }]);
});

test('different statuses fail, naming both', () => {
  const diff = compareShapes(shape(403, { status: 403 }), shape(200, { status: 200 }));
  assert.equal(diff.match, false);
  assert.deepEqual(diff.status, { production: 403, fake: 200 });
});

test('key paths below a list production returned empty are not compared, and pass', () => {
  const diff = compareShapes(shape(200, { items: [] }), shape(200, { items: [{ id: 1, tags: [{ name: 'x' }] }] }));
  assert.equal(diff.match, true);
  assert.deepEqual(diff.fakeOnly, []);
  assert.deepEqual(diff.notCompared.map((n) => n.path), ['items[]', 'items[].id', 'items[].tags', 'items[].tags[]', 'items[].tags[].name']);
  // The list itself is compared.
  assert.equal(diff.compared, 2);
});

test('a fake-only path outside an empty production list still fails', () => {
  const diff = compareShapes(
    shape(200, { items: [], meta: { total: 0 } }),
    shape(200, { items: [{ id: 1 }], meta: { total: 1, extra: true } }),
  );
  assert.equal(diff.match, false);
  assert.deepEqual(diff.fakeOnly, [{ path: 'meta.extra', types: ['boolean'] }]);
  assert.deepEqual(diff.notCompared.map((n) => n.path), ['items[]', 'items[].id']);
  // A list production filled, with an element the fake has more keys in.
  const filled = compareShapes(shape(200, { items: [{ id: 1 }] }), shape(200, { items: [{ id: 1, extra: 'x' }] }));
  assert.equal(filled.match, false);
  assert.deepEqual(filled.fakeOnly.map((f) => f.path), ['items[].extra']);
  assert.deepEqual(filled.notCompared, []);
});

test('production-only key paths below a list the fake returned empty are counted, not listed, and pass', () => {
  const diff = compareShapes(
    shape(200, { items: [{ id: 1, tags: [] }], meta: { total: 1, extra: true } }),
    shape(200, { items: [], meta: { total: 0 } }),
  );
  assert.equal(diff.match, true);
  assert.deepEqual(diff.notComparedFake.map((n) => n.path), ['items[]', 'items[].id', 'items[].tags']);
  // Outside the empty list, production's extra key is still listed.
  assert.deepEqual(diff.productionOnly, [{ path: 'meta.extra', types: ['boolean'] }]);
  assert.deepEqual(diff.notCompared, []);
});

// --- Session file --------------------------------------------------------------

test('the session file defaults to ~/.config/litres-crosspoint/sid', () => {
  const home = tempDir();
  fs.mkdirSync(path.join(home, '.config', 'litres-crosspoint'), { recursive: true });
  const file = writeSid(path.join(home, '.config', 'litres-crosspoint'), 'default-sid');
  assert.equal(sidFilePath({ env: {}, home }), file);
  assert.equal(readSid(sidFilePath({ env: {}, home }), { repoRoot }), 'default-sid');
});

test('--sid-file overrides LITRES_SID_FILE, which overrides the default', () => {
  const home = tempDir();
  assert.equal(sidFilePath({ option: '/x/option', env: { LITRES_SID_FILE: '/x/env' }, home }), '/x/option');
  assert.equal(sidFilePath({ env: { LITRES_SID_FILE: '/x/env' }, home }), '/x/env');
});

test('a session file inside the repository is refused', () => {
  assert.throws(() => readSid(path.join(repoRoot, 'package.json'), { repoRoot }), /must live outside the repository/);
  assert.throws(() => readSid(path.join(repoRoot, 'no-such-sid'), { repoRoot }), /must live outside the repository/);
  const link = path.join(tempDir(), 'sid');
  fs.symlinkSync(path.join(repoRoot, 'package.json'), link);
  assert.throws(() => readSid(link, { repoRoot }), /must live outside the repository/);
});

test('a missing session file gets instructions for creating it', () => {
  const file = path.join(tempDir(), 'sid');
  assert.throws(() => readSid(file, { repoRoot }), (err) => {
    assert.match(err.message, /No Litres session file/);
    assert.match(err.message, /mkdir -p/);
    assert.match(err.message, /chmod 600/);
    return true;
  });
});

test('a session file its group or others can access is refused', () => {
  const dir = tempDir();
  for (const mode of [0o640, 0o620, 0o604, 0o602, 0o644, 0o666]) {
    const file = writeSid(dir, 'sid', mode, 'sid-' + mode.toString(8));
    assert.throws(() => readSid(file, { repoRoot }), /chmod 600/, mode.toString(8));
  }
  assert.equal(readSid(writeSid(dir, 'ok', 0o600, 'sid-600'), { repoRoot }), 'ok');
  assert.equal(readSid(writeSid(dir, 'ok', 0o400, 'sid-400'), { repoRoot }), 'ok');
});

test('the session file is read only when a selected request needs a session', async () => {
  const target = createFakeLitres();
  await target.listen(0);
  try {
    const lines = [];
    const missing = path.join(tempDir(), 'sid');
    const status = await runContractCheck({
      target: target.baseUrl, sidFile: missing, names: ['users.me.signed-out'], env: {}, out: (l) => lines.push(l),
    });
    assert.equal(status, 0, lines.join('\n'));
    const permissive = writeSid(tempDir(), target.seededSession, 0o644);
    assert.equal(await runContractCheck({
      target: target.baseUrl, sidFile: permissive, names: ['users.me.signed-out'], env: {}, out: () => {},
    }), 0);
    assert.equal(await runContractCheck({ target: target.baseUrl, sidFile: missing, env: {}, out: () => {} }), 2);
  } finally {
    await target.close();
  }
});

// --- Registry ------------------------------------------------------------------

test('the registry covers the requests the plugin relies on', () => {
  // A resolved request has no path of its own: it shows the list it resolves from.
  assert.deepEqual(REQUESTS.map((r) => [r.name, r.method, r.path || 'from ' + r.resolve.list, r.session, r.sideEffects]), [
    ['users.me.signed-out', 'GET', '/users/me', false, false],
    ['users.me', 'GET', '/users/me', true, false],
    ['users.me.arts', 'GET', '/users/me/arts?art_types=0&art_types=24&page=1&page_size=16&limit=17', true, false],
    ['users.me.arts.signed-out', 'GET', '/users/me/arts?art_types=0&art_types=24&page=1&page_size=16&limit=17', false, false],
    ['users.me.arts.page-2', 'GET', '/users/me/arts?art_types=0&art_types=24&page=2&page_size=16&limit=17', true, false],
    ['users.me.arts.in-progress', 'GET', '/users/me/arts/in-progress?art_types=0&art_types=24&page=1&page_size=16&limit=17', true, false],
    ['users.me.arts.in-progress.signed-out', 'GET', '/users/me/arts/in-progress?art_types=0&art_types=24&page=1&page_size=16&limit=17', false, false],
    ['users.me.arts.in-progress.page-2', 'GET', '/users/me/arts/in-progress?art_types=0&art_types=24&page=2&page_size=16&limit=17', true, false],
    ['users.me.arts.finished', 'GET', '/users/me/arts/finished?art_types=0&art_types=24&page=1&page_size=16&limit=17', true, false],
    ['users.me.arts.finished.signed-out', 'GET', '/users/me/arts/finished?art_types=0&art_types=24&page=1&page_size=16&limit=17', false, false],
    ['users.me.arts.finished.page-2', 'GET', '/users/me/arts/finished?art_types=0&art_types=24&page=2&page_size=16&limit=17', true, false],
    ['users.me.arts.page-zero', 'GET', '/users/me/arts?art_groups=1&limit=1&page=0&page_size=16', true, false],
    ['users.me.arts.unknown-art-type', 'GET', '/users/me/arts?art_types=maybe&limit=1', true, false],
    ['users.me.arts.library', 'GET', '/users/me/arts?art_groups=1&limit=100', true, false],
    ['users.me.arts.library.next-page', 'GET', 'from /users/me/arts?art_groups=1&limit=1', true, false],
    ['users.me.arts.in-progress.library', 'GET', '/users/me/arts/in-progress?art_groups=1&limit=100', true, false],
    ['users.me.arts.finished.library', 'GET', '/users/me/arts/finished?art_groups=1&limit=100', true, false],
    ['arts.details', 'GET', 'from /users/me/arts?art_types=0&art_types=24&page=1&page_size=16&limit=17', true, false],
    ['arts.files.grouped', 'GET', 'from /users/me/arts?art_types=0&art_types=24&page=1&page_size=16&limit=17', true, false],
    ['arts.cover', 'GET', 'from /users/me/arts?art_types=0&art_types=24&page=1&page_size=16&limit=17', false, false],
    ['arts.files.link.unknown-file', 'GET', '/arts/files/2147483647/link?extension=epub', false, false],
    ['arts.files.link.signed-out', 'GET', 'from /users/me/arts?art_types=0&art_types=24&page=1&page_size=16&limit=17', false, false],
    ['arts.files.link', 'GET', 'from /users/me/arts?art_types=0&art_types=24&page=1&page_size=16&limit=17', true, true],
    ['auth.logout.signed-out', 'POST', '/auth/logout', false, false],
    ['oauth.authorize-device', 'POST', '/oauth/authorize-device', false, false],
    ['oauth.authorize-device.unknown-client', 'POST', '/oauth/authorize-device', false, false],
    ['oauth.token.unknown-client', 'POST', '/oauth/token', false, false],
    ['domains', 'GET', '/domains', false, false],
  ]);
  const device = REQUESTS.find((r) => r.name === 'oauth.authorize-device.unknown-client');
  assert.equal(device.body, 'client_id=1');
  assert.deepEqual(device.headers, { 'Content-Type': 'application/x-www-form-urlencoded' });
  // The reader's own request, with the client_id the plugin ships.
  const config = JSON.parse(readFileSync(path.join(repoRoot, 'litres.crosspoint-plugin/config.json'), 'utf8'));
  const plugin = REQUESTS.find((r) => r.name === 'oauth.authorize-device');
  assert.equal(plugin.body, 'client_id=' + config.client_id);
  assert.deepEqual(plugin.headers, { 'Content-Type': 'application/x-www-form-urlencoded' });
  assert.ok(DEFAULT_RUN.includes(plugin));
  assert.match(selectRequests(REQUESTS, ['nope']).error, /Unknown request: nope/);
  // Neither the reader nor the card asks for the archive.
  assert.deepEqual(REQUESTS.filter((r) => (r.path || r.resolve.list).includes('/archive')).map((r) => r.name), []);
});

test('no registered request signs out with a session', () => {
  // It would end the developer's own Litres session.
  assert.deepEqual(REQUESTS.filter((r) => (r.path || '').startsWith('/auth/logout') && r.session), []);
});

test('a request body and headers reach both servers intact', async () => {
  const bodies = [];
  const echo = (fake, who) => {
    fake.router.add('POST', '/test/echo', (ctx) => {
      bodies.push([who, ctx.headers['content-type'], ctx.body]);
      return { ok: true };
    });
    return fake;
  };
  const target = echo(createFakeLitres({ seed: 'standin' }), 'target');
  await target.listen(0);
  try {
    const body = 'client_id=1&scope=a%20b&name=%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82';
    const registry = [{
      name: 'test.echo',
      method: 'POST',
      path: '/test/echo',
      body,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      session: false,
      sideEffects: false,
    }];
    const status = await runContractCheck({
      target: target.baseUrl, env: {}, registry, out: () => {}, createFake: () => echo(createFakeLitres(), 'fake'),
    });
    assert.equal(status, 0);
    assert.deepEqual(bodies, [
      ['target', 'application/x-www-form-urlencoded', body],
      ['fake', 'application/x-www-form-urlencoded', body],
    ]);
  } finally {
    await target.close();
  }
});

test('a default run sends only side-effect-free requests; a named one is sent once', async () => {
  const touch = (fake) => {
    fake.router.add('POST', '/test/touch', () => ({ touched: true }));
    return fake;
  };
  const registry = [
    ...REQUESTS,
    { name: 'test.touch', method: 'POST', path: '/test/touch', session: false, sideEffects: true },
  ];
  const target = touch(createFakeLitres({ seed: 'standin' }));
  await target.listen(0);
  try {
    const sidFile = writeSid(tempDir(), target.seededSession);
    const options = { target: target.baseUrl, sidFile, env: {}, registry, createFake: () => touch(createFakeLitres()) };
    assert.equal(await runContractCheck({ ...options, out: () => {} }), 0);
    // A resolved request first lists the books it picks from.
    assert.deepEqual(target.requests.map((r) => r.method), DEFAULT_RUN.flatMap((r) => (r.resolve ? ['GET', r.method] : [r.method])));
    // Every request names the project.
    assert.deepEqual(new Set(target.requests.map((r) => r.headers['user-agent'])), new Set(['litres-crosspoint contract-check']));

    target.clearRequests();
    const lines = [];
    assert.equal(await runContractCheck({ ...options, names: ['test.touch'], out: (l) => lines.push(l) }), 0);
    assert.deepEqual(target.requests.map((r) => r.method + ' ' + r.path), ['POST /foundation/api/test/touch']);
    assert.match(lines.join('\n'), /test\.touch .*match.*has side effects; sent once because you named it/);
  } finally {
    await target.close();
  }
});

// --- The command ------------------------------------------------------------------

// The distinctive strings and numbers in a value, for searching the output.
// Short ones ('', 0, 'XX') would match the counts and labels by chance.
function leaves(value, out = []) {
  if (value === null || value === undefined) return out;
  if (typeof value === 'object') for (const v of Object.values(value)) leaves(v, out);
  else if ((typeof value === 'string' || typeof value === 'number') && String(value).length >= 4) out.push(String(value));
  return out;
}

// What identifies the books a user owns. Their enum-like values ('author',
// 'none') aren't account data, and some are substrings of request names.
const books = (library) =>
  library.flatMap((b) => [b.id, b.uuid, b.title, b.url, b.release_file_id, ...b.persons.map((p) => p.full_name)]);

test('the output holds no response values and no session ids', async () => {
  // A second fake stands in for production, with known values.
  const target = createFakeLitres({ seed: 'production-standin' });
  await target.listen(0);
  const local = createFakeLitres();
  try {
    target.state.user.note = 'a known value only the stand-in has';
    const known = [
      ...leaves(target.state.user), ...leaves(local.state.user),
      ...leaves(books(target.state.library)), ...leaves(books(local.state.library)),
      target.seededSession, local.seededSession,
    ];
    assert.ok(known.length > 20);
    const sidFile = writeSid(tempDir(), target.seededSession);
    const lines = [];
    const status = await runContractCheck({
      target: target.baseUrl, sidFile, env: {}, out: (l) => lines.push(l), createFake: () => local,
    });
    const output = lines.join('\n');
    assert.equal(status, 0, output);
    assert.match(output, /only in production, for information: payload\.data\.note \(string\)/);
    for (const value of known) assert.ok(!output.includes(value), 'output contains ' + value);
    assert.match(output, new RegExp(`${DEFAULT_RUN.length} requests: ${DEFAULT_RUN.length} match, 0 fail`));
    assert.equal(target.requests[1].headers['session-id'], target.seededSession);
    // Sign-out reached the stand-in without a session, so nothing was ended.
    const logouts = target.requests.filter((r) => r.path.endsWith('/auth/logout'));
    assert.deepEqual(logouts.map((r) => r.headers['session-id']), [undefined]);
    assert.equal(target.sessions.lookup(target.seededSession), target.state.user);
  } finally {
    await target.close();
  }
});

test('the plugin\'s device-code request matches the fake, and the output holds no code or link', async () => {
  const target = createFakeLitres({ seed: 'production-standin' });
  await target.listen(0);
  try {
    const lines = [];
    const status = await runContractCheck({
      target: target.baseUrl, names: ['oauth.authorize-device'], env: {}, out: (l) => lines.push(l),
    });
    const output = lines.join('\n');
    assert.equal(status, 0, output);
    assert.match(output, /oauth\.authorize-device +production 200 +fake 200 +match/);
    // The stand-in issued a code, which the output doesn't show.
    const [{ userCode }] = target.oauth.pending();
    assert.ok(!output.includes(userCode), output);
    assert.ok(!output.includes('/connect'), output);
    assert.doesNotMatch(output, /[0-9a-f]{8}-[0-9a-f]{4}-/);
  } finally {
    await target.close();
  }
});

test('a mismatch exits non-zero and names paths and types only', async () => {
  const target = createFakeLitres({ seed: 'production-standin' });
  await target.listen(0);
  try {
    delete target.state.user.login;
    target.state.user.id = 'id-as-text-12345';
    const sidFile = writeSid(tempDir(), target.seededSession);
    const lines = [];
    const status = await runContractCheck({ target: target.baseUrl, sidFile, env: {}, out: (l) => lines.push(l) });
    const output = lines.join('\n');
    assert.equal(status, 1);
    assert.match(output, /only in the fake: payload\.data\.login \(string\)/);
    assert.match(output, /types differ: payload\.data\.id \(production string, fake number\)/);
    assert.match(output, new RegExp(`${DEFAULT_RUN.length} requests: ${DEFAULT_RUN.length - 1} match, 1 fail`));
    assert.ok(!output.includes('id-as-text-12345'));
  } finally {
    await target.close();
  }
});

test('a list production returned empty matches, and the output counts what was not compared', async () => {
  const target = createFakeLitres({ seed: 'production-standin' });
  await target.listen(0);
  try {
    // A developer whose library is empty.
    const sidFile = writeSid(tempDir(), target.sessions.issue({ ...target.state.user, id: 1 }));
    const lines = [];
    const status = await runContractCheck({ target: target.baseUrl, sidFile, names: ['users.me.arts'], env: {}, out: (l) => lines.push(l) });
    const output = lines.join('\n');
    assert.equal(status, 0, output);
    const counted = /^users\.me\.arts +production 200 +fake 200 +match \(\d+ key paths compared\)\n {4}not compared: (\d+) key paths below lists production returned empty$/m.exec(output);
    assert.ok(counted, output);
    // Every key path of the 17 books the fake returned, in one line.
    const { library } = createFakeLitres().state;
    const sent = library.filter((b) => b.art_type === TEXT_BOOK && !b.is_archived).slice(0, 17);
    const books = extractShape(200, JSON.stringify({ data: sent }));
    assert.equal(Number(counted[1]), [...books.paths.keys()].filter((p) => p.startsWith('data[]')).length);
    assert.doesNotMatch(output, /only in the fake/);
  } finally {
    await target.close();
  }
});

test('different statuses and unreachable targets fail', async () => {
  const target = createFakeLitres();
  await target.listen(0);
  const sidFile = writeSid(tempDir(), 'not-a-session');
  try {
    const lines = [];
    assert.equal(await runContractCheck({ target: target.baseUrl, sidFile, env: {}, out: (l) => lines.push(l) }), 1);
    assert.match(lines.join('\n'), /users\.me +production 403 +fake 200 +FAIL: different statuses/);
  } finally {
    await target.close();
  }
  const lines = [];
  assert.equal(await runContractCheck({ target: target.baseUrl, sidFile, env: {}, out: (l) => lines.push(l) }), 1);
  assert.match(lines.join('\n'), /production error \(ECONNREFUSED\)/);
});

test('with CI set it exits non-zero before reading the session file or sending anything', async () => {
  const target = createFakeLitres();
  await target.listen(0);
  try {
    const lines = [];
    const status = await runContractCheck({
      target: target.baseUrl, sidFile: path.join(tempDir(), 'missing'), env: { CI: '1' }, out: (l) => lines.push(l),
      createFake: () => assert.fail('no fake should start'),
    });
    assert.notEqual(status, 0);
    assert.match(lines.join('\n'), /local-only/);
    assert.equal(target.requests.length, 0);
  } finally {
    await target.close();
  }
});

test('the target defaults to production', () => {
  assert.equal(PRODUCTION, 'https://api.litres.ru/foundation/api');
});

test('docs/development.md lists exactly the registered requests', () => {
  const docs = fs.readFileSync(path.join(repoRoot, 'docs/development.md'), 'utf8');
  const section = docs.slice(docs.indexOf('## Contract check'));
  const table = section.slice(section.indexOf('| Request | Sends |'));
  const rows = table.slice(0, table.indexOf('\n\n')).split('\n').slice(2);
  assert.deepEqual(rows.map((row) => /^\| `([^`]+)` \|/.exec(row)?.[1]), REQUESTS.map((r) => r.name));
});

// --- Real books: resolved paths and followed links ----------------------------------------

// The books in a fake's Recent list, as the reader requests it.
const recentBooks = (fake) => fake.state.library.filter((b) => b.art_type === TEXT_BOOK && !b.is_archived).slice(0, 17);
const linkRequests = (fake) => fake.requests.filter((r) => r.path.startsWith('/foundation/api/arts/files/'));
const fileRequests = (fake) => fake.requests.filter((r) => r.path.startsWith('/files/'));
const totalDownloads = (fake) => fake.state.library.reduce((sum, b) => sum + fake.files.downloads(b.id), 0);

// Runs the check against a stand-in for production, with `local` as the fake,
// for `site` (the default when undefined). `standin` holds options for the
// stand-in. Returns the exit status and the output.
async function checkAgainstStandin({ names, sid, site, edit = () => {}, local = createFakeLitres(), standin = {} } = {}) {
  const target = createFakeLitres({ seed: 'production-standin', ...standin });
  edit(target);
  await target.listen(0);
  try {
    const sidFile = writeSid(tempDir(), sid ? sid(target) : target.seededSession);
    const lines = [];
    const status = await runContractCheck({
      target: target.baseUrl, site, sidFile, names, env: {}, out: (l) => lines.push(l), createFake: () => local,
    });
    return { status, output: lines.join('\n'), target, local };
  } finally {
    await target.close();
  }
}

test('arts.files.link picks the first book the reader can download as EPUB', () => {
  const { pick } = REQUESTS.find((r) => r.name === 'arts.files.link').resolve;
  const pdf = { art_type: 4, is_drm: false };
  const drm = { art_type: 0, is_drm: true };
  const ok = { art_type: 0, is_drm: false };
  assert.equal(pick({ data: [pdf, drm, ok, { ...ok }] }), ok);
  assert.equal(pick({ data: [pdf, drm] }), undefined);
  assert.equal(REQUESTS.find((r) => r.name === 'arts.files.link.signed-out').resolve.pick({ data: [drm, ok] }), drm);
});

test('a default run requests the first Recent book\'s link without a session, and counts no download', async () => {
  const { status, output, target, local } = await checkAgainstStandin();
  assert.equal(status, 0, output);
  assert.match(output, /^arts\.files\.link\.signed-out +production 401 +fake 401 +match/m);
  assert.doesNotMatch(output, /^arts\.files\.link /m);
  for (const fake of [target, local]) {
    assert.deepEqual(linkRequests(fake).map((r) => [r.path, r.headers['session-id']]), [
      ['/foundation/api/arts/files/2147483647/link', undefined],
      [`/foundation/api/arts/files/${recentBooks(fake)[0].release_file_id}/link`, undefined],
    ]);
    assert.equal(totalDownloads(fake), 0);
    assert.deepEqual(fileRequests(fake), []);
  }
});

test('naming arts.files.link counts one download on each server and fetches each file as the reader does', async () => {
  const { status, output, target, local } = await checkAgainstStandin({
    names: ['arts.files.link'],
    // The first Recent book is DRM-protected, so the second is picked.
    edit: (standin) => { recentBooks(standin)[0].is_drm = true; },
  });
  assert.equal(status, 0, output);
  assert.match(output, /^arts\.files\.link +production 200 +fake 200 +match \(\d+ key paths compared\) +\(has side effects; sent once because you named it\)$/m);
  assert.match(output, /^ {4}file at payload\.data\.link: production 200 after 0 redirects, an EPUB; fake 200 after 0 redirects, an EPUB$/m);
  assert.match(output, /^1 requests: 1 match, 0 fail$/m);
  for (const [fake, book] of [[target, recentBooks(target)[1]], [local, recentBooks(local)[0]]]) {
    assert.equal(fake.files.downloads(book.id), 1);
    assert.equal(totalDownloads(fake), 1);
    assert.deepEqual(linkRequests(fake).map((r) => [r.path, r.query.extension, r.headers['session-id']]),
      [[`/foundation/api/arts/files/${book.release_file_id}/link`, 'epub', fake.seededSession]]);
    assert.equal(fileRequests(fake).length, 1);
    for (const name of ['session-id', 'app-id', 'device-type']) assert.equal(fileRequests(fake)[0].headers[name], undefined, name);
  }

  // Nothing about the books reaches the output: no file id, link or content.
  const secrets = [target, local].flatMap((fake) => [
    ...books(fake.state.library), ...fileRequests(fake).map((r) => r.path.slice('/files/'.length)),
  ]);
  for (const value of [...secrets.map(String), 'mimetype', 'epub+zip', 'PK']) assert.ok(!output.includes(value), 'output contains ' + value);
});

test('without a suitable book in production, arts.files.link fails before any link is requested', async () => {
  const { status, output, target, local } = await checkAgainstStandin({
    names: ['arts.files.link'],
    edit: (standin) => { for (const book of standin.state.library) book.is_drm = true; },
  });
  assert.equal(status, 1);
  assert.match(output, /^arts\.files\.link +FAIL: no suitable book in production's \/users\/me\/arts\?art_types=0&art_types=24&page=1&page_size=16&limit=17, so nothing else was sent/m);
  for (const fake of [target, local]) {
    assert.deepEqual(linkRequests(fake), []);
    assert.equal(totalDownloads(fake), 0);
  }
});

test('an empty Recent list in production leaves arts.files.link.signed-out not compared', async () => {
  const { status, output, target, local } = await checkAgainstStandin({
    names: ['arts.files.link.signed-out'],
    // A developer whose library is empty.
    sid: (standin) => standin.sessions.issue({ ...standin.state.user, id: 1 }),
  });
  assert.equal(status, 0, output);
  assert.match(output, /^arts\.files\.link\.signed-out +not compared: no book in production's \/users\/me\/arts\?art_types=0&art_types=24&page=1&page_size=16&limit=17$/m);
  assert.match(output, /^1 requests: 0 match, 0 fail, 1 not compared$/m);
  assert.deepEqual([...linkRequests(target), ...linkRequests(local)], []);
});

// A followed link that redirects `hops` times before the file, on both servers.
function redirectingLink(hops, file = (fake) => fake.files.epub(fake.state.library[0])) {
  const routes = (fake) => {
    fake.router.add('GET', '/test/link', () => ({ data: { link: fake.baseUrl + '/test/hop/' + hops } }), { session: true });
    fake.router.add('GET', '/test/hop/:n', (ctx) => {
      const n = Number(ctx.params.n);
      if (n > 0) return raw({ status: 302, headers: { location: String(n - 1) } });
      return raw({ headers: { 'content-type': 'application/epub+zip' }, body: file(fake) });
    });
    return fake;
  };
  return {
    routes,
    registry: [{ name: 'test.link', method: 'GET', path: '/test/link', follow: 'payload.data.link', session: true, sideEffects: true }],
  };
}

async function followCheck(link) {
  const target = link.routes(createFakeLitres({ seed: 'production-standin' }));
  await target.listen(0);
  try {
    const local = link.routes(createFakeLitres());
    const lines = [];
    const status = await runContractCheck({
      target: target.baseUrl, sidFile: writeSid(tempDir(), target.seededSession), names: ['test.link'], env: {},
      registry: link.registry, out: (l) => lines.push(l), createFake: () => local,
    });
    return { status, output: lines.join('\n'), target };
  } finally {
    await target.close();
  }
}

test('a followed link may redirect up to five times, and redirects drop the session', async () => {
  const { status, output, target } = await followCheck(redirectingLink(5));
  assert.equal(status, 0, output);
  assert.match(output, /file at payload\.data\.link: production 200 after 5 redirects, an EPUB; fake 200 after 5 redirects, an EPUB/);
  const hops = target.requests.filter((r) => r.path.includes('/test/hop/'));
  assert.equal(hops.length, 6);
  assert.ok(hops.every((r) => r.headers['session-id'] === undefined));
});

test('a followed link that redirects more than five times, or to something else than an EPUB, fails', async () => {
  const tooFar = await followCheck(redirectingLink(6));
  assert.equal(tooFar.status, 1);
  assert.match(tooFar.output, /^test\.link +production 200 +fake 200 +FAIL/m);
  assert.match(tooFar.output, /file at payload\.data\.link: production 302 after 5 redirects, not an EPUB/);

  const notEpub = await followCheck(redirectingLink(0, () => Buffer.from('PK\x03\x04 but not an EPUB at all, padded past thirty bytes')));
  assert.equal(notEpub.status, 1);
  assert.match(notEpub.output, /file at payload\.data\.link: production 200 after 0 redirects, not an EPUB; fake 200 after 0 redirects, not an EPUB/);
});

// --- The card's library pages ---------------------------------------------------------

const LIBRARY_REQUESTS = ['users.me.arts.library', 'users.me.arts.library.next-page'];
// The library requests a fake received: [path, query, session].
const libraryRequests = (fake) => fake.requests
  .filter((r) => r.path.startsWith('/foundation/api/users/me/arts'))
  .map((r) => [r.path, r.query, r.headers['session-id']]);

// The cursor in the next_page of a fake's first page of one text book.
async function firstCursor(options, edit = () => {}) {
  const fake = createFakeLitres(options);
  edit(fake);
  await fake.listen(0);
  try {
    const res = await fetch(fake.baseUrl + '/users/me/arts?art_groups=1&limit=1', { headers: { 'Session-Id': fake.seededSession } });
    const { payload } = await res.json();
    return new URL(payload.pagination.next_page, 'http://cursor.invalid').searchParams.get('after');
  } finally {
    await fake.close();
  }
}

// An audiobook first in my books, so the first text book sits further on and
// the stand-in's cursor differs from the fake's.
function audiobookFirst(fake) {
  const { library } = fake.state;
  const at = library.findIndex((b) => b.art_type === AUDIOBOOK && !b.is_archived);
  library.unshift(...library.splice(at, 1));
}

test('the card\'s library pages and a next page match, each server paging with its own cursor', async () => {
  const { status, output, target, local } = await checkAgainstStandin({ names: LIBRARY_REQUESTS, edit: audiobookFirst });
  assert.equal(status, 0, output);
  for (const name of LIBRARY_REQUESTS) {
    assert.match(output, new RegExp(`^${name.replace(/\./g, '\\.')} +production 200 +fake 200 +match \\(\\d+ key paths compared\\)$`, 'm'));
  }
  assert.match(output, /^2 requests: 2 match, 0 fail$/m);
  const cursors = [await firstCursor({ seed: 'production-standin' }, audiobookFirst), await firstCursor()];
  assert.notEqual(cursors[0], cursors[1]);
  for (const [fake, cursor] of [[target, cursors[0]], [local, cursors[1]]]) {
    assert.deepEqual(libraryRequests(fake), [
      ['/foundation/api/users/me/arts', { art_groups: '1', limit: '100' }, fake.seededSession],
      ['/foundation/api/users/me/arts', { art_groups: '1', limit: '1' }, fake.seededSession],
      ['/foundation/api/users/me/arts', { art_groups: '1', limit: '100', after: cursor }, fake.seededSession],
    ]);
  }
});

test('with 250 generated books on both servers, the next page of 100 is compared', async () => {
  const { status, output, target, local } = await checkAgainstStandin({
    names: ['users.me.arts.library.next-page'],
    standin: { generatedBooks: 250 },
    local: createFakeLitres({ generatedBooks: 250 }),
  });
  assert.equal(status, 0, output);
  assert.match(output, /^users\.me\.arts\.library\.next-page +production 200 +fake 200 +match \(\d+ key paths compared\)$/m);
  for (const fake of [target, local]) {
    const [, query] = libraryRequests(fake).at(-1);
    assert.ok(query.after, 'the next page was requested with a cursor');
  }
});

test('a production library with one text book leaves the next page not compared, and passes', async () => {
  const { status, output, target, local } = await checkAgainstStandin({
    names: ['users.me.arts.library.next-page'],
    edit: (standin) => {
      const book = standin.state.library.find((b) => b.art_type === TEXT_BOOK && !b.is_archived);
      standin.state.library.splice(0, standin.state.library.length, book);
    },
  });
  assert.equal(status, 0, output);
  assert.match(output, /^users\.me\.arts\.library\.next-page +not compared: no next page in production's \/users\/me\/arts\?art_groups=1&limit=1$/m);
  assert.match(output, /^1 requests: 0 match, 0 fail, 1 not compared$/m);
  // Only production's first page was asked for; the fake got nothing.
  assert.equal(libraryRequests(target).length, 1);
  assert.deepEqual(libraryRequests(local), []);
});

test('no cursor reaches the output', async () => {
  const { status, output, target, local } = await checkAgainstStandin({
    names: LIBRARY_REQUESTS,
    standin: { generatedBooks: 250 },
    local: createFakeLitres({ generatedBooks: 250 }),
  });
  assert.equal(status, 0, output);
  const cursors = [target, local].flatMap((fake) => libraryRequests(fake).map(([, query]) => query.after).filter(Boolean));
  assert.equal(cursors.length, 2);
  for (const cursor of cursors) {
    assert.ok(!output.includes(cursor), 'output contains a cursor');
    assert.ok(!output.includes(encodeURIComponent(cursor)), 'output contains a cursor');
  }
  assert.doesNotMatch(output, /after=/);
});

// --- The card's reading lists, a book's details and its cover ------------------------

const DETAILS_REQUESTS = ['users.me.arts.in-progress.library', 'users.me.arts.finished.library', 'arts.details', 'arts.files.grouped'];
const detailRequests = (fake) => fake.requests.filter((r) => /^\/foundation\/api\/arts\/\d+(\/files\/grouped)?$/.test(r.path));
const coverRequests = (fake) => fake.requests.filter((r) => r.path.startsWith('/pub/c/'));
const ids = (fake) => fake.state.library.map((b) => String(b.id));

test('the card\'s reading lists, a book\'s details and its files match, and count no download', async () => {
  const { status, output, target, local } = await checkAgainstStandin({ names: DETAILS_REQUESTS });
  assert.equal(status, 0, output);
  for (const name of DETAILS_REQUESTS) {
    assert.match(output, new RegExp(`^${name.replace(/\./g, '\\.')} +production 200 +fake 200 +match \\(\\d+ key paths compared\\)$`, 'm'));
  }
  for (const fake of [target, local]) {
    // Both lists at the card's page size, and the first Recent book's details
    // and files, all with the session.
    const lists = fake.requests.filter((r) => /\/users\/me\/arts\/(in-progress|finished)$/.test(r.path));
    assert.deepEqual(lists.map((r) => [r.query, r.headers['session-id']]),
      [[{ art_groups: '1', limit: '100' }, fake.seededSession], [{ art_groups: '1', limit: '100' }, fake.seededSession]]);
    const book = recentBooks(fake)[0];
    assert.deepEqual(detailRequests(fake).map((r) => [r.path, r.headers['session-id']]), [
      [`/foundation/api/arts/${book.id}`, fake.seededSession],
      [`/foundation/api/arts/${book.id}/files/grouped`, fake.seededSession],
    ]);
    assert.equal(totalDownloads(fake), 0);
    assert.deepEqual(linkRequests(fake), []);
  }
  for (const id of [...ids(target), ...ids(local)]) assert.ok(!output.includes(id), 'output contains a book id');
});

test('an empty Recent list in production leaves the details requests not compared', async () => {
  const { status, output, target, local } = await checkAgainstStandin({
    names: ['arts.details', 'arts.files.grouped'],
    sid: (standin) => standin.sessions.issue({ ...standin.state.user, id: 1 }),
  });
  assert.equal(status, 0, output);
  for (const name of ['arts.details', 'arts.files.grouped']) {
    assert.match(output, new RegExp(`^${name.replace(/\./g, '\\.')} +not compared: no book in production's /users/me/arts\\?art_types=0&art_types=24&page=1&page_size=16&limit=17$`, 'm'));
  }
  assert.match(output, /^2 requests: 0 match, 0 fail, 2 not compared$/m);
  assert.deepEqual([...detailRequests(target), ...detailRequests(local)], []);
});

test('the card\'s cover address: production\'s on Litres\' cover host, any other on its own, as the card builds it', () => {
  const production = 'https://api.litres.ru/foundation/api';
  const fake = 'http://127.0.0.1:8787/foundation/api';
  // Every site's API address has its covers on litres.ru's cover host.
  assert.deepEqual(COVER_HOSTS, {
    'https://api.litres.ru': 'https://cdn.litres.ru',
    'https://api.litres.com': 'https://cdn.litres.ru',
    'https://api.litres.pl': 'https://cdn.litres.ru',
    'https://api.litres.az': 'https://cdn.litres.ru',
    'https://api.litres.uz': 'https://cdn.litres.ru',
    'https://api.litres-tr.com': 'https://cdn.litres.ru',
  });
  for (const site of ['litres.com', 'litres.pl', 'litres.az', 'litres.uz', 'litres-tr.com']) {
    assert.equal(coverAddress('/pub/c/cover/123.jpg', `https://api.${site}/foundation/api`), 'https://cdn.litres.ru/pub/c/cover_100/123.webp');
  }
  assert.equal(coverAddress('/pub/c/cover/123.jpg', production), 'https://cdn.litres.ru/pub/c/cover_100/123.webp');
  assert.equal(coverAddress('/pub/c/cover/123.png', production), 'https://cdn.litres.ru/pub/c/cover_100/123.webp');
  assert.equal(coverAddress('/pub/c/cover/123.jpg', fake), 'http://127.0.0.1:8787/pub/c/cover_100/123.webp');
  // Any other path stays as it is, on the same host.
  assert.equal(coverAddress('/static/no_cover.svg', production), 'https://cdn.litres.ru/static/no_cover.svg');
  // An absolute address is used as it is.
  assert.equal(coverAddress('https://images.example/a.jpg', production), 'https://images.example/a.jpg');
  assert.equal(coverAddress('http://images.example/a.jpg', fake), 'http://images.example/a.jpg');
  for (const none of [null, undefined, '', 42, 'pub/c/cover/1.jpg', '//elsewhere.example/a.jpg', 'javascript:alert(1)', 'data:image/png;base64,AA']) {
    assert.equal(coverAddress(none, production), '', String(none));
  }
});

test('an image is told from its first bytes', () => {
  const images = [
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]),
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]),
    Buffer.from('GIF89a....'),
    Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBPVP8 ')]),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    Buffer.from('﻿<?xml version="1.0"?>\n<!-- a cover -->\n<!DOCTYPE svg>\n<svg width="1">'),
  ];
  for (const image of images) assert.equal(isImage(image), true, image.toString('latin1'));
  for (const other of ['', '<html><body>Not found</body></html>', '{"status":404}', 'RIFF....WAVE', '<svgx>']) {
    assert.equal(isImage(Buffer.from(other)), false, other);
  }
});

test('the first Recent book\'s cover is an image on both servers, fetched without the session', async () => {
  const { status, output, target, local } = await checkAgainstStandin({ names: ['arts.cover'] });
  assert.equal(status, 0, output);
  assert.match(output, /^arts\.cover +production 200 +fake 200 +match$/m);
  assert.match(output, /^ {4}image: production 200, an image; fake 200, an image$/m);
  for (const fake of [target, local]) {
    const book = recentBooks(fake)[0];
    assert.deepEqual(coverRequests(fake).map((r) => r.path), [`/pub/c/cover_100/${book.id}.webp`]);
    const { headers } = coverRequests(fake)[0];
    assert.equal(headers['session-id'], undefined);
    assert.equal(headers.referer, undefined);
  }
  // No address, book id or image content reaches the output.
  for (const value of [...ids(target), ...ids(local), '/pub/c/', 'cover_100', 'webp', '<svg', 'svg+xml']) {
    assert.ok(!output.includes(value), 'output contains ' + value);
  }
});

test('a production cover that isn\'t served fails the request, naming both statuses', async () => {
  const { status, output } = await checkAgainstStandin({
    names: ['arts.cover'],
    edit: (standin) => standin.state.unservedCovers.add(recentBooks(standin)[0].id),
  });
  assert.equal(status, 1, output);
  assert.match(output, /^arts\.cover +production 404 +fake 200 +FAIL$/m);
  assert.match(output, /^ {4}image: production 404, not an image; fake 200, an image$/m);
});

test('a production Recent list without covers leaves arts.cover not compared, and passes', async () => {
  const { status, output, local } = await checkAgainstStandin({
    names: ['arts.cover'],
    edit: (standin) => { for (const book of standin.state.library) book.cover_url = null; },
  });
  assert.equal(status, 0, output);
  assert.match(output, /^arts\.cover +not compared: no book with a cover in production's \/users\/me\/arts\?art_types=0&art_types=24&page=1&page_size=16&limit=17$/m);
  assert.deepEqual(coverRequests(local), []);
});

// --- The sites the plugin offers --------------------------------------------------------

test('the check\'s sites are the ones the card offers, with the same API addresses', () => {
  // The list, as plugin.js declares it.
  const list = /const SITES = (\[[\s\S]*?\]);/.exec(readFileSync(path.join(repoRoot, 'litres.crosspoint-plugin/plugin.js'), 'utf8'))[1];
  const offered = new Function('return ' + list)();
  assert.equal(offered.length, 6);
  assert.deepEqual(Object.entries(SITES), offered.map(([host, , api]) => [host, api]));
  assert.deepEqual(REQUESTS.find((r) => r.name === 'domains').lists, Object.keys(SITES));
});

test('domains matches the fake, and counts every site the plugin offers among production\'s', async () => {
  const { status, output, target } = await checkAgainstStandin({ names: ['domains'] });
  assert.equal(status, 0, output);
  assert.match(output, /^domains +production 200 +fake 200 +match \(\d+ key paths compared\)$/m);
  assert.match(output, /^ {4}6 of 6 of the plugin's sites listed$/m);
  assert.match(output, /^1 requests: 1 match, 0 fail$/m);
  // Sent without a session.
  assert.deepEqual(target.requests.map((r) => [r.path, r.headers['session-id']]), [['/foundation/api/domains', undefined]]);
});

test('a production list of sites without one the plugin offers fails with the count, and prints no host', async () => {
  const { status, output, target } = await checkAgainstStandin({
    names: ['domains'],
    edit: (standin) => {
      standin.domains.splice(standin.domains.findIndex((site) => site.default === 'litres.az'), 1);
      // Hosts the plugin doesn't offer, which the output mustn't show either.
      standin.domains.push({ domain: 'litres.example', subdomains: ['mirror.litres.example', 'litres.example'], default: 'litres.example' });
    },
  });
  assert.equal(status, 1, output);
  assert.match(output, /^domains +production 200 +fake 200 +FAIL \(\d+ key paths compared\)$/m);
  assert.match(output, /^ {4}5 of 6 of the plugin's sites listed$/m);
  const hosts = target.domains.flatMap((site) => [site.domain, site.default, ...site.subdomains]);
  assert.ok(hosts.length > 10);
  for (const host of hosts) assert.ok(!output.includes(host), 'output contains ' + host);
});

test('an empty production list of sites fails with none counted', async () => {
  const { status, output } = await checkAgainstStandin({
    names: ['domains'],
    edit: (standin) => { standin.domains.length = 0; },
  });
  assert.equal(status, 1, output);
  assert.match(output, /^ {4}0 of 6 of the plugin's sites listed$/m);
});

// --- Checking a site ------------------------------------------------------------------

test('a run checks the site\'s API address, another server named with --target, and litres.ru\'s without either', () => {
  assert.deepEqual(resolveRun({ site: 'litres.com' }), { site: 'litres.com', target: 'https://api.litres.com/foundation/api' });
  assert.deepEqual(resolveRun({ site: 'litres.com', target: 'http://127.0.0.1:8787/foundation/api/' }),
    { site: 'litres.com', target: 'http://127.0.0.1:8787/foundation/api' });
  assert.deepEqual(resolveRun({}), { site: 'www.litres.ru', target: 'https://api.litres.ru/foundation/api' });
  assert.deepEqual(resolveRun({ site: undefined, target: undefined }), resolveRun());
  for (const [site, api] of Object.entries(SITES)) assert.deepEqual(resolveRun({ site }), { site, target: api });
  assert.equal(PRODUCTION, SITES['www.litres.ru']);
  for (const site of ['litres.de', 'www.litres.com', 'litres.ru', '']) {
    assert.equal(resolveRun({ site }).error, `${site} isn't one of the plugin's sites: ${Object.keys(SITES).join(', ')}.`, site);
  }
});

test('every request to both servers carries the site in Client-Host, litres.ru by default, and the plugin\'s identity, and covers neither', async () => {
  for (const site of [undefined, 'litres.com', 'litres.pl']) {
    const local = createFakeLitres();
    const { status, output, target } = await checkAgainstStandin({ site, local });
    assert.equal(status, 0, output);
    for (const fake of [target, local]) {
      const api = fake.requests.filter((r) => r.path.startsWith('/foundation/api/'));
      assert.ok(api.length > DEFAULT_RUN.length, String(site));
      assert.deepEqual([...new Set(api.map((r) => r.headers['client-host']))], [site || 'www.litres.ru'], String(site));
      // The check's own User-Agent tells its requests from the plugin's.
      for (const r of api) {
        assert.deepEqual([r.headers['app-id'], r.headers['device-type'], r.headers['user-agent']],
          ['196', 'CROSSPOINT', 'litres-crosspoint contract-check'], r.path);
      }
      // Nothing from the archive, which the plugin never asks for.
      assert.deepEqual(api.filter((r) => r.path.endsWith('/archive')), [], String(site));
      // The cover is fetched as a browser does.
      const covers = fake.requests.filter((r) => r.path.startsWith('/pub/c/'));
      assert.equal(covers.length, 1, String(site));
      for (const name of ['client-host', 'app-id', 'device-type']) assert.equal(covers[0].headers[name], undefined, `${site} ${name}`);
    }
    // Your session reaches the stand-in with the site too.
    assert.ok(target.requests.some((r) => r.headers['session-id'] === target.seededSession && r.headers['client-host'] === (site || 'www.litres.ru')));
  }
});

test('a site the plugin doesn\'t offer ends the run before the session file is read or any server is contacted', async () => {
  const target = createFakeLitres();
  await target.listen(0);
  try {
    const lines = [];
    const status = await runContractCheck({
      target: target.baseUrl, site: 'litres.de', sidFile: path.join(tempDir(), 'missing'), env: {}, out: (l) => lines.push(l),
      createFake: () => assert.fail('no fake should start'),
    });
    assert.equal(status, 2);
    assert.deepEqual(lines, [`litres.de isn't one of the plugin's sites: ${Object.keys(SITES).join(', ')}.`]);
    assert.deepEqual(target.requests, []);

    // The same through the command line.
    const env = { ...process.env };
    delete env.CI;
    const cli = spawnSync(process.execPath, [path.join(repoRoot, 'dev/contract-check/cli.mjs'), '--site', 'litres.de', '--target',
      target.baseUrl, '--sid-file', path.join(tempDir(), 'missing')], { encoding: 'utf8', env });
    assert.equal(cli.status, 2, cli.stdout + cli.stderr);
    assert.match(cli.stdout, /^litres\.de isn't one of the plugin's sites: /);
    assert.doesNotMatch(cli.stdout + cli.stderr, /session file/i);
    assert.deepEqual(target.requests, []);
  } finally {
    await target.close();
  }
});

// --- The plugin's identity --------------------------------------------------------------

const TOKEN = 'oauth.token.unknown-client';

// The bodies a fake gets from now on, in order.
function bodiesOf(fake) {
  const bodies = [];
  const { handle } = fake.router;
  fake.router.handle = (ctx, sessions) => {
    bodies.push(ctx.body);
    return handle(ctx, sessions);
  };
  return bodies;
}

test('the check\'s identity is the card\'s', () => {
  // IDENTITY, as plugin.js declares it.
  const declared = /const IDENTITY = (\{[^}]*\});/.exec(readFileSync(path.join(repoRoot, 'litres.crosspoint-plugin/plugin.js'), 'utf8'))[1];
  assert.deepEqual(IDENTITY, new Function('return ' + declared)());
});

test('the token request asks for the device-code grant with a client neither server registers, and both refuse it alike', async () => {
  const local = createFakeLitres();
  const bodies = {};
  bodies.local = bodiesOf(local);
  const { status, output, target } = await checkAgainstStandin({
    names: [TOKEN], local, edit: (standin) => { bodies.target = bodiesOf(standin); },
  });
  assert.equal(status, 0, output);
  assert.match(output, /^oauth\.token\.unknown-client +production 401 +fake 401 +match/m);
  for (const [fake, [body]] of [[target, bodies.target], [local, bodies.local]]) {
    assert.deepEqual(fake.requests.map((r) => [r.method, r.path, r.headers['content-type'], r.headers['session-id']]),
      [['POST', '/foundation/api/oauth/token', 'application/x-www-form-urlencoded', undefined]]);
    const { device_code: code, ...rest } = Object.fromEntries(new URLSearchParams(body));
    assert.deepEqual(rest, { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: '1' });
    assert.match(code, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  }
});

test('the token request has a new device code each time, so two runs in a row both match', async () => {
  // The stand-in lets a device code through once every five seconds, as
  // production does.
  const target = createFakeLitres({ seed: 'production-standin' });
  const bodies = bodiesOf(target);
  await target.listen(0);
  try {
    for (let run = 0; run < 2; run++) {
      const lines = [];
      assert.equal(await runContractCheck({ target: target.baseUrl, names: [TOKEN], env: {}, out: (l) => lines.push(l) }), 0, lines.join('\n'));
      assert.match(lines.join('\n'), /^oauth\.token\.unknown-client +production 401 +fake 401 +match/m);
    }
    const codes = bodies.map((body) => new URLSearchParams(body).get('device_code'));
    assert.equal(codes.length, 2);
    assert.notEqual(codes[0], codes[1]);
  } finally {
    await target.close();
  }
});

test('production that doesn\'t know the plugin\'s app id fails the token request, naming both statuses', async () => {
  const { status, output } = await checkAgainstStandin({
    names: ['oauth.authorize-device.unknown-client', TOKEN],
    // Production's answer to an unknown app id, on the only endpoint of the
    // plugin's that gives one.
    edit: ({ router }) => {
      router.add('POST', '/test/unknown-app-id', () => {
        throw paramsInvalid([{ loc: ['header', 'app-id'], msg: 'Input should be a known app id', type: 'enum' }]);
      });
      const { handle } = router;
      router.handle = (ctx, sessions) => handle(ctx.path === '/oauth/token' ? Object.assign(ctx, { path: '/test/unknown-app-id' }) : ctx, sessions);
    },
  });
  assert.equal(status, 1);
  assert.match(output, /^oauth\.authorize-device\.unknown-client +production 401 +fake 401 +match/m);
  assert.match(output, /^oauth\.token\.unknown-client +production 422 +fake 401 +FAIL: different statuses/m);
  assert.match(output, /^2 requests: 1 match, 1 fail$/m);
});

test('--site litres.pl with the token request named checks litres.pl\'s API address, without a session file', async () => {
  assert.deepEqual(resolveRun({ site: 'litres.pl' }), { site: 'litres.pl', target: 'https://api.litres.pl/foundation/api' });
  const target = createFakeLitres({ seed: 'production-standin' });
  await target.listen(0);
  try {
    const lines = [];
    const status = await runContractCheck({
      target: target.baseUrl, site: 'litres.pl', sidFile: path.join(tempDir(), 'missing'), names: [TOKEN], env: {}, out: (l) => lines.push(l),
    });
    assert.equal(status, 0, lines.join('\n'));
    assert.deepEqual(target.requests.map((r) => [r.path, r.headers['client-host'], r.headers['app-id']]),
      [['/foundation/api/oauth/token', 'litres.pl', '196']]);
  } finally {
    await target.close();
  }
});

// --- The reader's pages ---------------------------------------------------------

// The check's name for each of the reader's lists, in device.json's order.
const READER_LISTS = {
  Recent: 'users.me.arts',
  'Reading now': 'users.me.arts.in-progress',
  Finished: 'users.me.arts.finished',
};
const registered = (name) => REQUESTS.find((r) => r.name === name).path;

test('the reader\'s list requests are the ones device.json sends for pages 1 and 2', () => {
  const { manifest } = parseManifest(readFileSync(path.join(repoRoot, 'litres.crosspoint-plugin/device.json'), 'utf8'));
  assert.deepEqual(manifest.browse.lists.map((list) => list.title), Object.keys(READER_LISTS));
  for (const list of manifest.browse.lists) {
    // The firmware's request for a page of the list, without the API address.
    const sent = (page) => render(list.url || manifest.browse.request.url,
      { config: [['api', '']], page, pageSize: manifest.browse.pageSize });
    const name = READER_LISTS[list.title];
    assert.equal(registered(name), sent(1), list.title);
    assert.equal(registered(name + '.signed-out'), sent(1), list.title);
    assert.equal(registered(name + '.page-2'), sent(2), list.title);
  }
});

const READER_REQUESTS = Object.values(READER_LISTS).flatMap((n) => [n, n + '.signed-out', n + '.page-2']);

test('the reader\'s pages match the fake, and both servers refuse page zero and an unknown art type', async () => {
  const names = [...READER_REQUESTS, 'users.me.arts.page-zero', 'users.me.arts.unknown-art-type'];
  const { status, output } = await checkAgainstStandin({ names });
  assert.equal(status, 0, output);
  assert.match(output, /^users\.me\.arts\.page-2 +production 200 +fake 200 +match/m);
  assert.match(output, /^users\.me\.arts\.page-zero +production 422 +fake 422 +match/m);
  assert.match(output, /^users\.me\.arts\.unknown-art-type +production 422 +fake 422 +match/m);
  assert.match(output, new RegExp(`^${names.length} requests: ${names.length} match, 0 fail`, 'm'));
});

test('production that ignores art_types fails the unknown art type, naming both statuses, while the reader\'s lists match', async () => {
  const names = [...READER_REQUESTS, 'users.me.arts.unknown-art-type'];
  const { status, output } = await checkAgainstStandin({
    names,
    // Production before it took art_types ignored the parameter.
    edit: (standin) => {
      const { handle } = standin.router;
      standin.router.handle = (ctx, sessions) => {
        ctx.query.delete('art_types');
        return handle(ctx, sessions);
      };
    },
  });
  assert.equal(status, 1);
  // A list of every type has the shape of a list of two, so only the refused value tells.
  for (const name of READER_REQUESTS) {
    assert.match(output, new RegExp(`^${name.replace(/\./g, '\\.')} +production (200|403) +fake (200|403) +match`, 'm'), name);
  }
  assert.match(output, /^users\.me\.arts\.unknown-art-type +production 200 +fake 422 +FAIL: different statuses/m);
  assert.match(output, new RegExp(`^${names.length} requests: ${names.length - 1} match, 1 fail`, 'm'));
});

test('--site litres.pl with the unknown art type named checks litres.pl\'s API address with that request alone', async () => {
  const name = 'users.me.arts.unknown-art-type';
  assert.deepEqual(resolveRun({ site: 'litres.pl' }), { site: 'litres.pl', target: 'https://api.litres.pl/foundation/api' });
  assert.deepEqual(selectRequests(REQUESTS, [name]).selected.map((r) => r.name), [name]);

  const { status, output, target, local } = await checkAgainstStandin({ site: 'litres.pl', names: [name] });
  assert.equal(status, 0, output);
  assert.match(output, /^users\.me\.arts\.unknown-art-type +production 422 +fake 422 +match/m);
  assert.match(output, /^1 requests: 1 match, 0 fail$/m);
  for (const fake of [target, local]) {
    assert.deepEqual(fake.requests.map((r) => [r.path, r.search, r.headers['client-host'], r.headers['session-id']]),
      [['/foundation/api/users/me/arts', 'art_types=maybe&limit=1', 'litres.pl', fake.seededSession]]);
  }
});

test('production that ignores page numbers fails page zero, naming both statuses', async () => {
  const { status, output } = await checkAgainstStandin({
    names: ['users.me.arts.page-2', 'users.me.arts.page-zero'],
    // Production before it paged by page number ignored page and page_size.
    edit: (standin) => {
      const { handle } = standin.router;
      standin.router.handle = (ctx, sessions) => {
        for (const key of ['page', 'page_size']) ctx.query.delete(key);
        return handle(ctx, sessions);
      };
    },
  });
  assert.equal(status, 1);
  // Page 2 then has the shape of the first page, so only page zero tells.
  assert.match(output, /^users\.me\.arts\.page-2 +production 200 +fake 200 +match/m);
  assert.match(output, /^users\.me\.arts\.page-zero +production 200 +fake 422 +FAIL: different statuses/m);
});

test('a production list of 16 text books leaves its page 2 not compared, and passes', async () => {
  const { status, output } = await checkAgainstStandin({
    names: ['users.me.arts.page-2'],
    edit: ({ state }) => {
      const recent = state.library.filter((b) => TEXT_BOOK_TYPES.includes(b.art_type) && readingState(state, b).state !== ARCHIVED);
      const extra = new Set(recent.slice(16).map((b) => b.id));
      state.library = state.library.filter((b) => !extra.has(b.id));
    },
  });
  assert.equal(status, 0, output);
  assert.match(output, /^users\.me\.arts\.page-2 +production 200 +fake 200 +match \(\d+ key paths compared\)\n {4}not compared: \d+ key paths below lists production returned empty$/m);
});

test('a production list longer than the fake\'s counts its page 2 books as not compared, and passes', async () => {
  const { status, output } = await checkAgainstStandin({
    names: ['users.me.arts.in-progress.page-2'],
    // The developer reads more than 16 text books; the fake's Reading now
    // holds 6, so its page 2 is empty.
    standin: { generatedBooks: 20 },
    edit: ({ state }) => {
      state.library.filter((b) => b.art_type === TEXT_BOOK && readingState(state, b).state !== ARCHIVED).forEach((b, n) => {
        state.readingStates.set(b.id, { state: READING, at: new Date(Date.UTC(2020, 0, 1) - n * 60_000).toISOString().slice(0, 19) });
      });
    },
  });
  assert.equal(status, 0, output);
  assert.match(output, /^users\.me\.arts\.in-progress\.page-2 +production 200 +fake 200 +match \(\d+ key paths compared\)\n {4}not compared: \d+ key paths below lists the fake returned empty$/m);
  assert.doesNotMatch(output, /only in production/);
});

// --- Signing in with the plugin's client --------------------------------------------------

// A session file inside the repository, which the check refuses to read: a
// --sign-in run that passes with it read no session file.
const REFUSED_SID_FILE = path.join(repoRoot, 'sid');
// What a session id, an access or refresh token, and a device code look like.
const SECRET = /[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

const tokenPolls = (requests) => requests.filter((r) => r.path.endsWith('/oauth/token'));

// Runs the check with --sign-in against a stand-in for production. Once the
// stand-in has had a poll for its code (or at once, with `early`), `decide`
// approves, denies or leaves that code. `wrap` may put a server in front of
// the stand-in, returning {baseUrl, close}; `edit` may add endpoints to both.
async function signInAgainstStandin({
  decide = (target, code) => target.oauth.approve(code),
  early = false,
  names = [],
  registry = REQUESTS,
  standin = {},
  wrap,
  edit = () => {},
} = {}) {
  const target = createFakeLitres({ seed: 'production-standin', deviceInterval: 0.05, ...standin });
  const local = createFakeLitres({ deviceInterval: 0.05 });
  edit(target, local);
  await target.listen(0);
  const front = wrap ? await wrap(target) : { baseUrl: target.baseUrl, close: async () => {} };
  const lines = [];
  let watcher;
  try {
    const out = (line) => {
      lines.push(line);
      const code = /\(code ([A-Z0-9]{6})\)/.exec(line);
      if (!code) return;
      if (early) {
        decide(target, code[1]);
        return;
      }
      watcher = setInterval(() => {
        if (tokenPolls(target.requests).length === 0) return;
        clearInterval(watcher);
        decide(target, code[1]);
      }, 5);
    };
    const status = await runContractCheck({
      target: front.baseUrl, signIn: true, sidFile: REFUSED_SID_FILE, names, registry, env: {}, out, createFake: () => local,
    });
    return { status, output: lines.join('\n'), target, local };
  } finally {
    clearInterval(watcher);
    await front.close();
    await target.close();
  }
}

// The session the stand-in issued to the check, from the requests it sent.
const signedInSid = (target) =>
  target.requests.map((r) => r.headers['session-id']).find((sid) => sid && sid !== target.seededSession);

test('--sign-in signs in with the plugin\'s client, sends the run with that session, and signs it out', async () => {
  const { status, output, target, local } = await signInAgainstStandin();
  assert.equal(status, 0, output);
  // The approval line, with the code and the link, and nothing else of the answer.
  const userCode = /\(code ([A-Z0-9]{6})\)/.exec(output)[1];
  assert.match(output, new RegExp(`^Approve the sign-in at http://127\\.0\\.0\\.1:${target.port}/connect\\?code=${userCode} \\(code ${userCode}\\) within 15 minutes\\.$`, 'm'));
  for (const name of ['oauth.token.pending', 'oauth.token', 'auth.logout', 'users.me.ended-session']) {
    assert.match(output, new RegExp(`^${name.replaceAll('.', '\\.')} +production \\d+ +fake \\d+ +match`, 'm'));
  }
  assert.match(output, /^oauth\.token +production 200 +fake 200 +match.*\n {4}refresh_token: production null, fake null$/m);
  assert.match(output, /^auth\.logout +production 200 +fake 200 +match/m);
  assert.match(output, /^users\.me\.ended-session +production 403 +fake 403 +match/m);
  assert.match(output, new RegExp(`${DEFAULT_RUN.length + 4} requests: ${DEFAULT_RUN.length + 4} match, 0 fail`));

  // Every request with a session carried the signed-in one, which ended.
  const sid = signedInSid(target);
  assert.ok(sid);
  const withSession = target.requests.filter((r) => r.headers['session-id']);
  assert.ok(withSession.length > 10);
  assert.ok(withSession.every((r) => r.headers['session-id'] === sid));
  assert.equal(target.sessions.lookup(sid), null);
  assert.equal(target.sessions.lookup(target.seededSession), target.state.user);
  assert.equal(target.requests.filter((r) => r.path.endsWith('/auth/logout') && r.headers['session-id'] === sid).length, 1);
  // The fake signed in and out alongside.
  const localSid = signedInSid(local);
  assert.ok(localSid);
  assert.equal(local.sessions.lookup(localSid), null);
  // The reader's polls: the device-code grant with the plugin's client_id.
  assert.ok(tokenPolls(target.requests).length >= 2);
  // No session id, token or device code in the output.
  assert.doesNotMatch(output, SECRET);
  assert.ok(!output.includes(sid) && !output.includes(localSid));
});

test('--sign-in approved before the first poll leaves the pending answer not compared, and passes', async () => {
  const { status, output, target } = await signInAgainstStandin({ early: true, names: ['users.me'] });
  assert.equal(status, 0, output);
  assert.match(output, /^oauth\.token\.pending +not compared: production gave the session at its first poll$/m);
  assert.match(output, /^oauth\.token +production 200 +fake 200 +match/m);
  assert.equal(tokenPolls(target.requests).length, 1);
  assert.match(output, /5 requests: 4 match, 0 fail, 1 not compared/);
});

test('--sign-in waits out a 429 for as long as Retry-After says', async () => {
  // In front of the stand-in, answer the first poll with 429 and Retry-After: 1.
  const polls = [];
  const wrap = async (target) => {
    const server = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const isPoll = req.method === 'POST' && req.url.endsWith('/oauth/token');
      if (isPoll) polls.push(Date.now());
      if (isPoll && polls.length === 1) {
        res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '1' });
        res.end(JSON.stringify({ status: 429, error: { type: 'TooManyRequests', title: 'Too many requests', detail: '' } }));
        return;
      }
      const answer = await fetch(target.baseUrl.replace(/\/foundation\/api$/, '') + req.url, {
        method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined, redirect: 'manual',
      });
      res.writeHead(answer.status, { 'content-type': answer.headers.get('content-type') || 'application/json' });
      res.end(Buffer.from(await answer.arrayBuffer()));
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    return {
      baseUrl: `http://127.0.0.1:${server.address().port}/foundation/api`,
      close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }),
    };
  };
  const { status, output } = await signInAgainstStandin({ wrap, names: ['users.me'] });
  assert.equal(status, 0, output);
  assert.ok(polls.length >= 3, output);
  assert.ok(polls[1] - polls[0] >= 1000, `the next poll came ${polls[1] - polls[0]} ms after the 429`);
});

test('--sign-in denied or expired fails, sends nothing with a session, and exits non-zero', async () => {
  for (const [what, options, reason] of [
    ['denied', { decide: (target, code) => target.oauth.deny(code) }, /the code was denied on Litres/],
    ['expired', { decide: () => {}, standin: { deviceLifetime: 0.2 } }, /the code expired before it was approved/],
  ]) {
    const { status, output, target, local } = await signInAgainstStandin(options);
    assert.equal(status, 1, what + '\n' + output);
    assert.match(output, new RegExp('^oauth\\.token +FAIL: ' + reason.source, 'm'), what);
    assert.match(output, /^users\.me +not compared: no session, because the sign-in didn't complete$/m, what);
    assert.doesNotMatch(output, /^(auth\.logout|users\.me\.ended-session) /m, what);
    assert.deepEqual(target.requests.filter((r) => r.headers['session-id']), [], what);
    assert.deepEqual(local.requests.filter((r) => r.headers['session-id']), [], what);
  }
});

test('--sign-in still signs out when a request fails mid-run', async () => {
  const registry = [{ name: 'test.differs', method: 'GET', path: '/test/differs', session: true, sideEffects: false }];
  const edit = (target, local) => {
    target.router.add('GET', '/test/differs', () => ({ count: 1 }), { session: true });
    local.router.add('GET', '/test/differs', () => ({ count: 'one' }), { session: true });
  };
  const { status, output, target } = await signInAgainstStandin({ registry, edit });
  assert.equal(status, 1, output);
  assert.match(output, /^test\.differs +production 200 +fake 200 +FAIL/m);
  assert.match(output, /^auth\.logout +production 200 +fake 200 +match/m);
  const sid = signedInSid(target);
  assert.ok(sid);
  assert.equal(target.sessions.lookup(sid), null);
});

test('--sign-in with CI set still refuses before any request', async () => {
  const target = createFakeLitres();
  await target.listen(0);
  try {
    const lines = [];
    const status = await runContractCheck({
      target: target.baseUrl, signIn: true, env: { CI: 'true' }, out: (l) => lines.push(l),
      createFake: () => assert.fail('no fake should start'),
    });
    assert.equal(status, 2);
    assert.deepEqual(target.requests, []);
  } finally {
    await target.close();
  }
});
