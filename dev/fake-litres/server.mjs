import http from 'node:http';

import { createRouter } from './router.mjs';
import * as users from './routes/users.mjs';
import { createSessionStore, seededSessionId } from './sessions.mjs';
import { createState } from './state.mjs';

export const BASE_PATH = '/foundation/api';
export const DEFAULT_SEED = 'litres-sd-plugin';

// Each later change adds its endpoints as one more module here.
const ROUTE_MODULES = [users];

export function createFakeLitres({ seed = DEFAULT_SEED } = {}) {
  const state = createState(seed);
  const sessions = createSessionStore();
  const router = createRouter();
  for (const mod of ROUTE_MODULES) mod.register(router, state);

  const seededSession = sessions.issue({ profile: state.user }, seededSessionId(seed));
  const requests = [];

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const url = new URL(req.url, 'http://fake.invalid');
    requests.push({
      method: req.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      headers: { ...req.headers },
    });

    let reply;
    if (url.pathname !== BASE_PATH && !url.pathname.startsWith(BASE_PATH + '/')) {
      reply = { status: 404, headers: {}, body: '' };
    } else {
      const ctx = {
        method: req.method,
        path: url.pathname.slice(BASE_PATH.length) || '/',
        query: url.searchParams,
        headers: req.headers,
        body: Buffer.concat(chunks).toString('utf8'),
        state,
      };
      try {
        reply = await router.handle(ctx, sessions);
      } catch (err) {
        reply = { status: 500, headers: { 'content-type': 'text/plain' }, body: String(err && err.stack) };
      }
    }
    const body = Buffer.from(reply.body);
    res.writeHead(reply.status, { ...reply.headers, 'content-length': body.length });
    res.end(body);
  });

  const fake = {
    state,
    sessions,
    router,
    requests,
    seededSession,
    baseUrl: null,
    clearRequests() {
      requests.length = 0;
    },
    listen(port = 0, host = '127.0.0.1') {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          const address = server.address();
          const shown = host === '0.0.0.0' ? '127.0.0.1' : host;
          fake.port = address.port;
          fake.baseUrl = `http://${shown}:${address.port}${BASE_PATH}`;
          resolve(fake.baseUrl);
        });
      });
    },
    close() {
      return new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      });
    },
  };
  return fake;
}
