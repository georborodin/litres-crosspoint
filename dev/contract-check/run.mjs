import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createFakeLitres } from '../fake-litres/server.mjs';
import { REQUESTS, selectRequests } from './registry.mjs';
import { compareShapes, extractShape } from './shape.mjs';
import { SidFileError, readSid, sidFilePath } from './sid-file.mjs';

export const PRODUCTION = 'https://api.litres.ru/foundation/api';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// One request; the result is a shape, or the transport error's code. Headers
// and the body never leave this function.
async function shapeOf(baseUrl, request, sid) {
  const headers = { 'User-Agent': 'litres-sd-plugin contract-check', ...request.headers };
  if (sid) headers['Session-Id'] = sid;
  try {
    const res = await fetch(baseUrl + request.path, {
      method: request.method,
      headers,
      body: request.body,
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
    });
    return extractShape(res.status, await res.text());
  } catch (err) {
    return { error: (err.cause && err.cause.code) || err.name };
  }
}

const label = (path) => path || '(body)';
const types = (list) => list.join('|');

function report(out, request, production, fake, width) {
  const name = request.name.padEnd(width);
  const sent = request.sideEffects ? '  (has side effects; sent once because you named it)' : '';
  const status = (shape) => (shape.error ? `error (${shape.error})` : String(shape.status));
  if (production.error || fake.error) {
    out(`${name}  production ${status(production)}  fake ${status(fake)}  FAIL${sent}`);
    return false;
  }
  const diff = compareShapes(production, fake);
  if (diff.status) {
    out(`${name}  production ${production.status}  fake ${fake.status}  FAIL: different statuses${sent}`);
    return false;
  }
  out(`${name}  production ${production.status}  fake ${fake.status}  ${diff.match ? 'match' : 'FAIL'} (${diff.compared} key paths compared)${sent}`);
  if (diff.notCompared.length) {
    out(`    not compared: ${diff.notCompared.length} key paths below lists production returned empty`);
  }
  for (const { path, types: t } of diff.fakeOnly) out(`    only in the fake: ${label(path)} (${types(t)})`);
  for (const c of diff.conflicts) {
    out(`    types differ: ${label(c.path)} (production ${types(c.production)}, fake ${types(c.fake)})`);
  }
  for (const { path, types: t } of diff.productionOnly) out(`    only in production, for information: ${label(path)} (${types(t)})`);
  return diff.match;
}

// Runs the check and returns the exit status: 0 when every request matches,
// 1 when one doesn't, 2 when the check refuses to run. Its output holds only
// request names, statuses, key paths, types and counts.
export async function runContractCheck({
  target = PRODUCTION,
  sidFile,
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
  const { selected, error } = selectRequests(registry, names);
  if (error) {
    out(error);
    return 2;
  }
  let sid = '';
  if (selected.some((r) => r.session)) {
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
    out(`Contract check: ${target} against the fake API (key paths and types only; no values)`);
    const width = Math.max(...selected.map((r) => r.name.length));
    let failed = 0;
    for (const request of selected) {
      const production = await shapeOf(target, request, request.session ? sid : '');
      const fakeShape = await shapeOf(fake.baseUrl, request, request.session ? fake.seededSession : '');
      if (!report(out, request, production, fakeShape, width)) failed++;
    }
    out(`${selected.length} requests: ${selected.length - failed} match, ${failed} fail`);
    return failed ? 1 : 0;
  } finally {
    await fake.close();
  }
}
