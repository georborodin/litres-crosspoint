import { ApiError } from './errors.mjs';

// A handler normally returns the payload; it returns raw() to answer outside
// the envelope (redirects, HTML pages), or withStatus() for a non-200 success.
const RAW = Symbol('raw');
const STATUS = Symbol('status');

export function raw({ status = 200, headers = {}, body = '' }) {
  return { [RAW]: true, status, headers, body };
}

export function withStatus(status, payload) {
  return { [STATUS]: status, payload };
}

export function successBody(status, payload) {
  return { status, error: null, payload };
}

// Error bodies carry no `payload` key at all, as in production.
export function errorBody(err) {
  return { status: err.status, error: { type: err.type, ...err.fields } };
}

function compile(pattern) {
  const names = [];
  const source = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:(\w+)/g, (_, name) => {
    names.push(name);
    return '([^/]+)';
  });
  return { regex: new RegExp('^' + source + '$'), names };
}

export function createRouter() {
  const routes = [];

  return {
    // options.session: the endpoint needs a signed-in user. The gate runs
    // before the handler, which then gets ctx.user and ctx.sessionId.
    add(method, pattern, handler, options = {}) {
      routes.push({ method: method.toUpperCase(), ...compile(pattern), handler, session: !!options.session });
    },

    // Resolves a request to {status, headers, body}; body is a string.
    async handle(ctx, sessions) {
      let route;
      let match;
      for (const r of routes) {
        if (r.method !== ctx.method) continue;
        match = r.regex.exec(ctx.path);
        if (match) {
          route = r;
          break;
        }
      }
      // Production's gateway answers unknown routes with a bare 404.
      if (!route) return { status: 404, headers: {}, body: '' };

      ctx.params = Object.fromEntries(route.names.map((name, i) => [name, decodeURIComponent(match[i + 1])]));
      try {
        if (route.session) {
          const sessionId = ctx.headers['session-id'];
          const user = sessions.lookup(sessionId);
          if (!user) throw sessions.rejection();
          ctx.sessionId = sessionId;
          ctx.user = user;
        }
        const result = await route.handler(ctx);
        if (result && result[RAW]) return { status: result.status, headers: result.headers, body: result.body };
        const status = result && result[STATUS] ? result[STATUS] : 200;
        const payload = result && result[STATUS] ? result.payload : result;
        return json(status, successBody(status, payload === undefined ? {} : payload));
      } catch (err) {
        if (err instanceof ApiError) return json(err.status, errorBody(err), err.headers);
        throw err;
      }
    },
  };
}

function json(status, body, headers = {}) {
  return { status, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) };
}
