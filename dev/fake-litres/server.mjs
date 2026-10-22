import http from 'node:http';

import { createRouter } from './router.mjs';
import * as arts from './routes/arts.mjs';
import * as auth from './routes/auth.mjs';
import * as covers from './routes/covers.mjs';
import * as details from './routes/details.mjs';
import * as files from './routes/files.mjs';
import * as oauth from './routes/oauth.mjs';
import * as sites from './routes/sites.mjs';
import * as users from './routes/users.mjs';
import { createSessionStore, seededSessionId } from './sessions.mjs';
import { siteOf } from './sites.mjs';
import { createState } from './state.mjs';

export const BASE_PATH = '/foundation/api';
// The project's name before it became litres-crosspoint, kept on purpose:
// the generated books and the seeded session id derive from the seed, and the
// docs, the tests and the simulator check rely on them.
export const DEFAULT_SEED = 'litres-sd-plugin';

// Each later change adds its endpoints as one more module here. A module's
// register() may return test controls, which become properties of the fake.
const ROUTE_MODULES = [users, oauth, auth, arts, files, covers, details, sites];

// Options:
//   seed            the seeded data and session id
//   clients         {client_id: [grant types]}; by default the client_id
//                   in litres/config.json with the device-code grant
//   deviceInterval  device-code poll interval in seconds (production: 5)
//   deviceLifetime  device-code lifetime in seconds (production: 900)
//   downloadLimit   file links per book and user, after which the link
//                   request is refused; by default there is no limit
//   generatedBooks  how many generated books follow the seeded ones in the
//                   seeded user's library; none by default
export function createFakeLitres({
  seed = DEFAULT_SEED,
  clients = oauth.DEFAULT_CLIENTS,
  deviceInterval = oauth.DEVICE_INTERVAL,
  deviceLifetime = oauth.DEVICE_LIFETIME,
  downloadLimit = null,
  generatedBooks = 0,
} = {}) {
  const state = createState(seed, { generatedBooks });
  const sessions = createSessionStore();
  const router = createRouter();
  // Outside the API base path: the approval page, the book files and covers.
  const pages = createRouter();
  const env = { state, sessions, pages, options: { clients, deviceInterval, deviceLifetime, downloadLimit } };
  const controls = {};
  for (const mod of ROUTE_MODULES) Object.assign(controls, mod.register(router, env));

  const seededSession = sessions.issue(state.user, seededSessionId(seed));
  const requests = [];

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const url = new URL(req.url, 'http://fake.invalid');
    // `query` holds the last value of each parameter, and `search` the query
    // string as sent, without its `?`, for every value of a repeated one.
    const queryAt = req.url.indexOf('?');
    requests.push({
      method: req.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      search: queryAt === -1 ? '' : req.url.slice(queryAt + 1),
      headers: { ...req.headers },
    });

    const inApi = url.pathname === BASE_PATH || url.pathname.startsWith(BASE_PATH + '/');
    // `site` is the Litres site the request asks for, by its Client-Host.
    const ctx = {
      method: req.method,
      path: inApi ? url.pathname.slice(BASE_PATH.length) || '/' : url.pathname,
      query: url.searchParams,
      headers: req.headers,
      body: Buffer.concat(chunks).toString('utf8'),
      state,
      site: siteOf(req.headers['client-host']),
    };
    let reply;
    try {
      reply = await (inApi ? router : pages).handle(ctx, sessions);
    } catch (err) {
      reply = { status: 500, headers: { 'content-type': 'text/plain' }, body: String(err && err.stack) };
    }
    const body = Buffer.from(reply.body);
    res.writeHead(reply.status, { ...reply.headers, 'content-length': body.length });
    res.end(body);
  });

  const fake = {
    ...controls,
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
