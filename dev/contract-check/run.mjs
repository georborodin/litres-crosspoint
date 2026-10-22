import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { DEVICE_CODE_GRANT, PLUGIN_CLIENT_ID } from '../fake-litres/routes/oauth.mjs';
import { createFakeLitres } from '../fake-litres/server.mjs';
import { DEFAULT_SITE, IDENTITY, REQUESTS, SITES, selectRequests } from './registry.mjs';
import { compareShapes, extractShape } from './shape.mjs';
import { SidFileError, readSid, sidFilePath } from './sid-file.mjs';

// Where a run goes by default: the default site's API address on production.
export const PRODUCTION = SITES[DEFAULT_SITE];

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const USER_AGENT = 'litres-crosspoint contract-check';
// How the reader follows a file's redirects (freeink-sdk ResumableFetch.h).
const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = [301, 302, 303, 307, 308];
// The start of a file is enough to tell an EPUB.
const FILE_START = 1024;
const EPUB_TYPE = 'application/epub+zip';

// The reader's sign-in (litres/device.json, auth), which --sign-in sends with
// the plugin's client_id, and the firmware's defaults for an answer without
// an interval or a lifetime, in seconds.
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };
const AUTHORIZE = { method: 'POST', path: '/oauth/authorize-device', headers: FORM, body: 'client_id=' + PLUGIN_CLIENT_ID };
const tokenPoll = (deviceCode) => ({
  method: 'POST',
  path: '/oauth/token',
  headers: FORM,
  body: `grant_type=${encodeURIComponent(DEVICE_CODE_GRANT)}&device_code=${encodeURIComponent(deviceCode)}` +
    `&client_id=${encodeURIComponent(PLUGIN_CLIENT_ID)}`,
});
const DEFAULT_INTERVAL = 5;
const DEFAULT_LIFETIME = 900;
// What --sign-in reports besides the registered requests, in order.
const SIGN_IN_STEPS = ['oauth.token.pending', 'oauth.token', 'auth.logout', 'users.me.ended-session'];

const errorCode = (err) => (err.cause && err.cause.code) || err.name;
const ok = (status) => status >= 200 && status < 300;

// The site a run sends in Client-Host, and the server it checks: that site's
// API address on production, unless `target` names another server. {error}
// for a site the plugin doesn't offer.
export function resolveRun({ site = DEFAULT_SITE, target } = {}) {
  if (!Object.hasOwn(SITES, site)) {
    return { error: `${site} isn't one of the plugin's sites: ${Object.keys(SITES).join(', ')}.` };
  }
  return { site, target: (target || SITES[site]).replace(/\/+$/, '') };
}

// One API request to a server, for its site and with the plugin's identity:
// {status, text, retryAfter}, or the transport error's code. Headers and
// bodies stay inside this module; what leaves it is reduced to shapes,
// statuses, counts and verdicts first.
async function call(server, { method, path, headers, body }, sid) {
  const sent = { 'User-Agent': USER_AGENT, ...headers, 'Client-Host': server.site, ...IDENTITY };
  if (sid) sent['Session-Id'] = sid;
  const content = typeof body === 'function' ? body() : body;
  try {
    const res = await fetch(server.baseUrl + path, { method, headers: sent, body: content, redirect: 'manual', signal: AbortSignal.timeout(20000) });
    return { status: res.status, text: await res.text(), retryAfter: Number(res.headers.get('retry-after')) || 0 };
  } catch (err) {
    return { error: errorCode(err) };
  }
}

const shapeOf = (res) => (res.error ? { error: res.error } : extractShape(res.status, res.text));
// The type a shape holds at a key path, such as 'string' or 'null', or
// 'absent'.
const typeAt = (shape, key) => (shape.paths && shape.paths.has(key) ? [...shape.paths.get(key)].sort().join('|') : 'absent');

// The value at a dotted path in a JSON text, or undefined.
function valueAt(text, dotted) {
  let node;
  try {
    node = JSON.parse(text);
  } catch {
    return undefined;
  }
  for (const key of dotted.split('.')) node = node !== null && typeof node === 'object' ? node[key] : undefined;
  return node;
}

// How many of `hosts` a /domains answer lists among the subdomains of its
// sites.
function listedHosts(text, hosts) {
  const sites = valueAt(text, 'payload.data');
  const listed = new Set((Array.isArray(sites) ? sites : [])
    .flatMap((site) => (site && Array.isArray(site.subdomains) ? site.subdomains : [])));
  return hosts.filter((host) => listed.has(host)).length;
}

// A ZIP whose first entry is a stored `mimetype` file holding the EPUB media
// type, as an EPUB starts.
export function isEpub(start) {
  if (start.length < 30 || start.readUInt32LE(0) !== 0x04034b50 || start.readUInt16LE(8) !== 0) return false;
  const nameEnd = 30 + start.readUInt16LE(26);
  const dataStart = nameEnd + start.readUInt16LE(28);
  return start.toString('latin1', 30, nameEnd) === 'mimetype' &&
    start.toString('latin1', dataStart, dataStart + EPUB_TYPE.length) === EPUB_TYPE;
}

// The start of a JPEG, PNG, GIF, WebP or SVG image, as a browser would
// show it.
export function isImage(start) {
  const has = (bytes) => bytes.every((byte, i) => start[i] === byte);
  if (has([0xff, 0xd8, 0xff]) || has([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return true;
  const text = start.toString('latin1');
  if (/^GIF8[79]a/.test(text) || (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP')) return true;
  const markup = start.toString('utf8').replace(/^\uFEFF/, '');
  return /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(markup);
}

async function readStart(res) {
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (length < FILE_START) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      length += value.length;
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(chunks);
}

// Fetches a URL the way the reader fetches a book: with no session or other
// header of the plugin's, following at most five redirects. Reads only the
// start of the body. Returns {status, redirects, epub}, or {error, redirects}.
async function fetchFile(url) {
  let current = url;
  for (let redirects = 0; ; redirects++) {
    let res;
    try {
      res = await fetch(current, { headers: { 'User-Agent': USER_AGENT }, redirect: 'manual', signal: AbortSignal.timeout(60000) });
    } catch (err) {
      return { error: errorCode(err), redirects };
    }
    const location = res.headers.get('location');
    if (REDIRECT_STATUSES.includes(res.status) && location && redirects < MAX_REDIRECTS) {
      await res.body?.cancel();
      try {
        current = new URL(location, current).href;
      } catch {
        return { error: 'invalid redirect', redirects: redirects + 1 };
      }
      continue;
    }
    if (!ok(res.status)) {
      await res.body?.cancel();
      return { status: res.status, redirects, epub: false };
    }
    return { status: res.status, redirects, epub: isEpub(await readStart(res)) };
  }
}

// Fetches an image the way a browser does for a page: without the session or
// any other header of the plugin's, following redirects. Reads only the start
// of the body. Returns {status, image}, or {error}.
async function fetchImage(url) {
  let res;
  try {
    res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(20000) });
  } catch (err) {
    return { error: errorCode(err) };
  }
  if (!ok(res.status)) {
    await res.body?.cancel();
    return { status: res.status, image: false };
  }
  return { status: res.status, image: isImage(await readStart(res)) };
}

// The path a request takes on one server: its own, or, with `resolve`, the
// path for what was picked from that server's list. {path}, or {url} for an
// `image` request; {none: true} when the list holds nothing to pick, or
// {error}.
async function pathOn(server, request) {
  const { resolve } = request;
  if (!resolve) return { path: request.path };
  const listed = await call(server, { method: 'GET', path: resolve.list }, server.sid);
  if (listed.error) return { error: listed.error };
  if (!ok(listed.status)) return { error: 'status ' + listed.status };
  const payload = valueAt(listed.text, 'payload');
  if (!payload || !Array.isArray(payload.data)) return { error: 'no payload.data list' };
  const picked = resolve.pick(payload);
  if (!picked) return { none: true };
  return request.image ? { url: request.image(picked, server.baseUrl) } : { path: resolve.path(picked) };
}

// The request's shape on one server, with how many of the hosts in `lists`
// it lists, and with `follow`, what fetching the URL in a 2xx response gave.
async function exchange(server, request, path) {
  const res = await call(server, { ...request, path }, request.session ? server.sid : '');
  if (res.error) return { error: res.error };
  const shape = extractShape(res.status, res.text);
  if (request.lists) shape.listed = ok(res.status) ? listedHosts(res.text, request.lists) : 0;
  if (request.follow && ok(res.status)) {
    const url = valueAt(res.text, request.follow);
    shape.file = typeof url === 'string' && url ? await fetchFile(url) : { error: 'no URL', redirects: 0 };
  }
  return shape;
}

// One request to production and to the fake. A request with `resolve` is
// sent to neither server unless both found a book for it.
async function check(request, production, fake) {
  const where = request.resolve && request.resolve.list;
  const what = (request.resolve && request.resolve.what) || 'book';
  const productionPath = await pathOn(production, request);
  if (productionPath.none && request.resolve.optional) return { notCompared: `no ${what} in production's ${where}` };
  const fakePath = await pathOn(fake, request);
  if (productionPath.error || fakePath.error) {
    const why = (p) => (p.error ? `error (${p.error})` : 'listed');
    return { failure: `could not list ${where}: production ${why(productionPath)}, fake ${why(fakePath)}` };
  }
  if (productionPath.none || fakePath.none) {
    return { failure: `no suitable ${what} in ${productionPath.none ? 'production' : 'the fake'}'s ${where}, so nothing else was sent` };
  }
  if (request.image) return { images: { production: await fetchImage(productionPath.url), fake: await fetchImage(fakePath.url) } };
  return { production: await exchange(production, request, productionPath.path), fake: await exchange(fake, request, fakePath.path) };
}

// Polls a server for a device code's session once, waiting out each 429 for
// as long as its Retry-After says, as the card does.
async function pollOnce(server, deviceCode) {
  for (;;) {
    const res = await call(server, tokenPoll(deviceCode));
    if (res.status !== 429) return res;
    await sleep(Math.max(res.retryAfter, 1) * 1000);
  }
}

// Signs in to production with the plugin's client_id the way the reader does,
// and to the fake alongside, for --sign-in. The developer approves
// production's code, and the check approves the fake's once production has
// given its session. Returns the steps to report, as [name, result], and each
// server's session, or '' when it gave none.
async function signIn(production, local, fake, out) {
  const none = { production: '', fake: '' };
  const fail = (failure) => ({ ...none, steps: [['oauth.token', { failure }]] });
  const [prodCode, fakeCode] = [await call(production, AUTHORIZE), await call(local, AUTHORIZE)];
  const code = (res) => (res.error || !ok(res.status) ? null : valueAt(res.text, 'payload.data'));
  const [prod, own] = [code(prodCode), code(fakeCode)];
  if (!prod || !own) {
    const why = (res) => (res.error ? `error (${res.error})` : String(res.status));
    return fail(`could not get a device code: production ${why(prodCode)}, fake ${why(fakeCode)}`);
  }
  const positive = (value, fallback) => (Number.isFinite(value) && value > 0 ? value : fallback);
  const interval = positive(prod.interval, DEFAULT_INTERVAL);
  const lifetime = positive(prod.expires_in, DEFAULT_LIFETIME);
  const minutes = Math.ceil(lifetime / 60);
  out(`Approve the sign-in at ${prod.verification_uri_complete} (code ${prod.user_code}) within ${minutes} minute${minutes === 1 ? '' : 's'}.`);

  // Every `interval` seconds, or longer when a 429 says so, until production
  // gives the session, refuses the code, or its lifetime has passed.
  const deadline = Date.now() + lifetime * 1000;
  let pending = null;
  let wait = interval;
  for (;;) {
    await sleep(wait * 1000);
    wait = interval;
    const res = await call(production, tokenPoll(prod.device_code));
    if (res.error) return fail(`could not poll production: error (${res.error})`);
    if (res.status === 429) {
      wait = Math.max(interval, res.retryAfter);
      continue;
    }
    const sid = ok(res.status) ? valueAt(res.text, 'payload.data.sid') : undefined;
    if (typeof sid === 'string' && sid) {
      // A fake code that can no longer be approved gives no session, and
      // production's is still signed out at the end.
      try {
        fake.oauth.approve(own.user_code);
      } catch {}
      const mine = await pollOnce(local, own.device_code);
      const fakeSid = mine.error || !ok(mine.status) ? '' : valueAt(mine.text, 'payload.data.sid');
      const pendingResult = pending || { notCompared: 'production gave the session at its first poll' };
      const [prodToken, fakeToken] = [shapeOf(res), shapeOf(mine)];
      // Null on one side matches, so the shapes alone hide whether the
      // client has refresh tokens on: say which type each server sent.
      const refresh = `refresh_token: production ${typeAt(prodToken, 'payload.data.refresh_token')}, ` +
        `fake ${typeAt(fakeToken, 'payload.data.refresh_token')}`;
      return {
        steps: [['oauth.token.pending', pendingResult], ['oauth.token', { production: prodToken, fake: fakeToken, notes: [refresh] }]],
        production: sid,
        fake: typeof fakeSid === 'string' ? fakeSid : '',
      };
    }
    const type = valueAt(res.text, 'error.type');
    if (type === 'AuthorizationPendingError') {
      // The fake's code has never been polled, so its answer is pending too.
      if (!pending) pending = { production: shapeOf(res), fake: shapeOf(await pollOnce(local, own.device_code)) };
    } else if (type === 'AccessDeniedError') {
      return fail('the code was denied on Litres, so no request with a session was sent');
    } else if (type === 'ExpiredTokenError') {
      return fail('the code expired before it was approved, so no request with a session was sent');
    } else {
      return fail(`production answered a poll with ${res.status}, so no request with a session was sent`);
    }
    if (Date.now() + wait * 1000 > deadline) {
      return fail('the code expired before it was approved, so no request with a session was sent');
    }
  }
}

// Ends the sessions --sign-in got, on each server that gave one, and then asks
// each for the current user with it, which it must refuse. Returns the steps
// to report, as [name, result].
async function signOut(production, local) {
  if (!production.sid && !local.sid) return [];
  const step = async (request) => {
    const prod = production.sid ? shapeOf(await call(production, request, production.sid)) : null;
    const fake = local.sid ? shapeOf(await call(local, request, local.sid)) : null;
    if (prod && fake) return { production: prod, fake };
    return { notCompared: `${prod ? 'the fake' : 'production'} gave no session` };
  };
  const logout = await step({ method: 'POST', path: '/auth/logout' });
  return [['auth.logout', logout], ['users.me.ended-session', await step({ method: 'GET', path: '/users/me' })]];
}

const label = (path) => path || '(body)';
const types = (list) => list.join('|');

function describeImage(answer) {
  return answer.error ? `error (${answer.error})` : `${answer.status}, ${answer.image ? 'an image' : 'not an image'}`;
}

function describeFile(file) {
  if (!file) return 'not fetched';
  const after = `after ${file.redirects} redirect${file.redirects === 1 ? '' : 's'}`;
  if (file.error) return `error (${file.error}) ${after}`;
  return `${file.status} ${after}, ${file.epub ? 'an EPUB' : 'not an EPUB'}`;
}

// Prints one request's verdict: 'match', 'fail' or 'not compared'.
function report(out, request, result, width) {
  const name = request.name.padEnd(width);
  const sent = request.sideEffects ? '  (has side effects; sent once because you named it)' : '';
  if (result.notCompared) {
    out(`${name}  not compared: ${result.notCompared}${sent}`);
    return 'not compared';
  }
  if (result.failure) {
    out(`${name}  FAIL: ${result.failure}${sent}`);
    return 'fail';
  }
  const status = (shape) => (shape.error ? `error (${shape.error})` : String(shape.status));
  if (result.images) {
    const { production, fake } = result.images;
    const match = [production, fake].every((answer) => answer.status === 200 && answer.image);
    out(`${name}  production ${status(production)}  fake ${status(fake)}  ${match ? 'match' : 'FAIL'}${sent}`);
    out(`    image: production ${describeImage(production)}; fake ${describeImage(fake)}`);
    return match ? 'match' : 'fail';
  }
  const { production, fake } = result;
  if (production.error || fake.error) {
    out(`${name}  production ${status(production)}  fake ${status(fake)}  FAIL${sent}`);
    return 'fail';
  }
  const diff = compareShapes(production, fake);
  if (diff.status) {
    out(`${name}  production ${production.status}  fake ${fake.status}  FAIL: different statuses${sent}`);
    return 'fail';
  }
  // A followed URL must lead to an EPUB on both servers, and production must
  // list every host in `lists`.
  const match = diff.match && (!request.follow || !!(production.file?.epub && fake.file?.epub)) &&
    (!request.lists || production.listed === request.lists.length);
  out(`${name}  production ${production.status}  fake ${fake.status}  ${match ? 'match' : 'FAIL'} (${diff.compared} key paths compared)${sent}`);
  if (request.follow) {
    out(`    file at ${request.follow}: production ${describeFile(production.file)}; fake ${describeFile(fake.file)}`);
  }
  if (request.lists) out(`    ${production.listed} of ${request.lists.length} of the plugin's sites listed`);
  for (const note of result.notes || []) out('    ' + note);
  if (diff.notCompared.length) {
    out(`    not compared: ${diff.notCompared.length} key paths below lists production returned empty`);
  }
  if (diff.notComparedFake.length) {
    out(`    not compared: ${diff.notComparedFake.length} key paths below lists the fake returned empty`);
  }
  for (const { path, types: t } of diff.fakeOnly) out(`    only in the fake: ${label(path)} (${types(t)})`);
  for (const c of diff.conflicts) {
    out(`    types differ: ${label(c.path)} (production ${types(c.production)}, fake ${types(c.fake)})`);
  }
  for (const { path, types: t } of diff.productionOnly) out(`    only in production, for information: ${label(path)} (${types(t)})`);
  return match ? 'match' : 'fail';
}

// Runs the check for `site`, the plugin's default unless named, and returns
// the exit status: 0 when no request fails, 1 when one does, 2 when the check
// refuses to run. Its output holds only request names and paths, statuses,
// key paths, types, counts and verdicts, and no host production lists. With
// `signIn`, it first signs in with the plugin's client, sends the requests
// that need a session with that session instead of the session file's, and
// signs it out at the end; the output then also holds the code to approve.
export async function runContractCheck({
  target,
  site,
  sidFile,
  signIn: signingIn = false,
  names = [],
  env = process.env,
  home,
  out = console.log,
  registry = REQUESTS,
  createFake = () => createFakeLitres(),
  repoRoot = REPO_ROOT,
} = {}) {
  if (env.CI !== undefined) {
    out('The contract check is local-only: it refuses to run when CI is set.');
    return 2;
  }
  const run = resolveRun({ site, target });
  if (run.error) {
    out(run.error);
    return 2;
  }
  const { selected, error } = selectRequests(registry, names);
  if (error) {
    out(error);
    return 2;
  }
  let sid = '';
  // A resolved path comes from a list sent with the session. With --sign-in
  // the session comes from the sign-in.
  if (!signingIn && selected.some((r) => r.session || r.resolve)) {
    try {
      sid = readSid(sidFilePath({ option: sidFile, env, home }), { repoRoot });
    } catch (err) {
      if (!(err instanceof SidFileError)) throw err;
      out(err.message);
      return 2;
    }
  }

  const fake = createFake();
  await fake.listen(0);
  try {
    out(`Contract check: ${run.target} against the fake API (key paths and types only; no values)`);
    const width = Math.max(...[...(signingIn ? SIGN_IN_STEPS : []), ...selected.map((r) => r.name)].map((n) => n.length));
    const verdicts = { match: 0, fail: 0, 'not compared': 0 };
    let total = 0;
    const tally = (request, result) => {
      verdicts[report(out, request, result, width)]++;
      total++;
    };
    const production = { baseUrl: run.target, sid, site: run.site };
    const local = { baseUrl: fake.baseUrl, sid: fake.seededSession, site: run.site };
    let signedIn = true;
    if (signingIn) {
      const signed = await signIn(production, local, fake, out);
      for (const [name, result] of signed.steps) tally({ name }, result);
      production.sid = signed.production;
      local.sid = signed.fake;
      signedIn = !!(signed.production && signed.fake);
    }
    try {
      for (const request of selected) {
        if (!signedIn && (request.session || request.resolve)) {
          tally(request, { notCompared: 'no session, because the sign-in didn\'t complete' });
        } else {
          tally(request, await check(request, production, local));
        }
      }
    } finally {
      if (signingIn) for (const [name, result] of await signOut(production, local)) tally({ name }, result);
    }
    const skipped = verdicts['not compared'] ? `, ${verdicts['not compared']} not compared` : '';
    out(`${total} requests: ${verdicts.match} match, ${verdicts.fail} fail${skipped}`);
    return verdicts.fail ? 1 : 0;
  } finally {
    await fake.close();
  }
}
