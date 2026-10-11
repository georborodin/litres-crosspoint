import http from 'node:http';
import https from 'node:https';

// The firmware's client always sends its own User-Agent, before any header a
// plugin or a manifest supplies (SecureHttpClient::writeRequest).
export const FIRMWARE_USER_AGENT = 'CrossPoint';

// One HTTP exchange with no redirect following. Sends headers the way the
// firmware's client writes them: Host, `User-Agent: CrossPoint`, then the
// given headers appended in order, duplicates kept, then Content-Length.
// `headers` is an object or a list of [name, value] pairs. Resolves to
// {status, headers: [[lowercase name, value], ...], body: Buffer}; header
// order and duplicates are kept, as the device reports them.
export function rawRequest(method, url, headers = {}, body = '') {
  const target = new URL(url);
  const transport = target.protocol === 'https:' ? https : http;
  const payload = Buffer.from(body || '');
  // Node sends an array of headers as is, without adding Host.
  const sent = ['Host', target.host, 'User-Agent', FIRMWARE_USER_AGENT];
  for (const [name, value] of Array.isArray(headers) ? headers : Object.entries(headers)) sent.push(name, String(value));
  if (payload.length) sent.push('Content-Length', String(payload.length));
  return new Promise((resolve, reject) => {
    const req = transport.request(target, { method, headers: sent }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const pairs = [];
        for (let i = 0; i < res.rawHeaders.length; i += 2) {
          pairs.push([res.rawHeaders[i].toLowerCase(), res.rawHeaders[i + 1]]);
        }
        resolve({ status: res.statusCode, headers: pairs, body: Buffer.concat(chunks) });
      });
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(payload);
  });
}

const LOOPBACK = /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])$/;

// Tests stay offline: the emulated device reaches loopback, plus any host a
// test lists in allowHosts.
export function checkHost(url, allowHosts = []) {
  const { hostname } = new URL(url);
  if (LOOPBACK.test(hostname) || allowHosts.includes(hostname)) return;
  throw new Error('device API refused non-loopback host ' + hostname + ' (allow it with allowHosts)');
}

export function header(pairs, name) {
  const found = pairs.find(([key]) => key === name);
  return found ? found[1] : undefined;
}
