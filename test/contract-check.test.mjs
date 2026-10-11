import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';

import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import { raw } from '../dev/fake-litres/router.mjs';
import { TEXT_BOOK } from '../dev/fake-litres/state.mjs';
import { REQUESTS, selectRequests } from '../dev/contract-check/registry.mjs';
import { PRODUCTION, runContractCheck } from '../dev/contract-check/run.mjs';
import { compareShapes, extractShape } from '../dev/contract-check/shape.mjs';
import { readSid, sidFilePath } from '../dev/contract-check/sid-file.mjs';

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

// --- Session file --------------------------------------------------------------

test('the session file defaults to ~/.config/litres-sd-plugins/sid', () => {
  const home = tempDir();
  fs.mkdirSync(path.join(home, '.config', 'litres-sd-plugins'), { recursive: true });
  const file = writeSid(path.join(home, '.config', 'litres-sd-plugins'), 'default-sid');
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

test('the registry covers the requests the plugin relies on, all without side effects', () => {
  assert.deepEqual(REQUESTS.map((r) => [r.name, r.method, r.path, r.session, r.sideEffects]), [
    ['users.me.signed-out', 'GET', '/users/me', false, false],
    ['users.me', 'GET', '/users/me', true, false],
    ['users.me.arts', 'GET', '/users/me/arts?art_groups=1&limit=16', true, false],
    ['users.me.arts.signed-out', 'GET', '/users/me/arts?art_groups=1&limit=16', false, false],
    ['users.me.arts.in-progress', 'GET', '/users/me/arts/in-progress?art_groups=1&limit=16', true, false],
    ['users.me.arts.in-progress.signed-out', 'GET', '/users/me/arts/in-progress?art_groups=1&limit=16', false, false],
    ['users.me.arts.finished', 'GET', '/users/me/arts/finished?art_groups=1&limit=16', true, false],
    ['users.me.arts.finished.signed-out', 'GET', '/users/me/arts/finished?art_groups=1&limit=16', false, false],
    ['users.me.arts.archive', 'GET', '/users/me/arts/archive?art_groups=1&limit=16', true, false],
    ['users.me.arts.archive.signed-out', 'GET', '/users/me/arts/archive?art_groups=1&limit=16', false, false],
    ['arts.files.link.unknown-file', 'GET', '/arts/files/2147483647/link?extension=epub', false, false],
    ['auth.logout.signed-out', 'POST', '/auth/logout', false, false],
    ['oauth.authorize-device.unknown-client', 'POST', '/oauth/authorize-device', false, false],
  ]);
  const device = REQUESTS.find((r) => r.name === 'oauth.authorize-device.unknown-client');
  assert.equal(device.body, 'client_id=1');
  assert.deepEqual(device.headers, { 'Content-Type': 'application/x-www-form-urlencoded' });
  assert.match(selectRequests(REQUESTS, ['nope']).error, /Unknown request: nope/);
});

test('no registered request signs out with a session', () => {
  // It would end the developer's own Litres session.
  assert.deepEqual(REQUESTS.filter((r) => r.path.startsWith('/auth/logout') && r.session), []);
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
    assert.deepEqual(target.requests.map((r) => r.method), DEFAULT_RUN.map((r) => r.method));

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
    // Every key path of the 16 books the fake returned, in one line.
    const { library } = createFakeLitres().state;
    const sent = library.filter((b) => b.art_type === TEXT_BOOK && !b.is_archived).slice(0, 16);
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
