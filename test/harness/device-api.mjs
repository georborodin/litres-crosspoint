// The `api` object the firmware's plugin host (js/plugin-host.js) passes to
// plugin.js, with the device side of each call emulated in-process. Requests
// are real HTTP, normally to the in-process fake Litres API.
import {
  FETCH_MAX_SEGMENT_SIZE,
  FETCH_SEGMENT_SIZE,
  MAX_PLUGIN_FILE,
  MAX_REDIRECTS,
  REDIRECT_STATUSES,
  RELAY_BODY_LIMIT,
  isLibraryBookFile,
  isPluginPath,
  markLibraryIndexDirty,
} from './firmware.mjs';
import { checkHost, header, rawRequest } from './http.mjs';
import { createSdCard } from './sdcard.mjs';

// Errors the host raises for a non-2xx device answer (`_readResponse`), with
// the device's JSON answer as `result` when there is one.
function hostError(path, status, error, result) {
  const err = new Error(path + ' ' + status + (error ? ': ' + error : ''));
  err.status = status;
  if (result) err.result = result;
  return err;
}

function origin(url) {
  const u = new URL(url);
  return u.protocol + '//' + u.host;
}

// Options:
//   name        plugin name (api.name); dir defaults to /.crosspoint/plugins/<name>
//   sd          an in-memory SD card from createSdCard(); a fresh one by default
//   allowHosts  host names the device may reach besides loopback. Tests stay
//               offline unless they list a host here.
export function createDeviceApi({ name = 'litres', dir, sd = createSdCard(), allowHosts = [] } = {}) {
  const pluginDir = dir || '/.crosspoint/plugins/' + name;

  // POST /api/relay: one request, no redirects, a 64 KB body cap. Over the
  // cap the device closes the connection, and the host throws the same 502
  // as for a failed request.
  async function relay(method, url, headers, body) {
    checkHost(url, allowHosts);
    let res;
    try {
      res = await rawRequest(method || 'GET', url, headers || {}, body || '');
    } catch {
      res = null;
    }
    if (!res || res.body.length > RELAY_BODY_LIMIT) {
      throw hostError('/api/relay', 502, 'relay failed; large bodies need /api/fetch');
    }
    return { status: res.status, headers: res.headers, body: res.body.toString('utf8') };
  }

  // The device half of POST /api/fetch (handleFetch + fetchResumable).
  async function deviceFetch({ url, dest, headers, offset, maxBytes }) {
    let limit = Math.min(maxBytes || 0, FETCH_MAX_SEGMENT_SIZE);
    if (!url || !isPluginPath(dest)) return [400, { error: 'bad url/dest' }];
    const part = dest + '.part';
    if (offset === 0) {
      sd.write(part, Buffer.alloc(0));
    } else {
      const existing = sd.read(part);
      if (!existing || existing.length !== offset) {
        return [409, { error: 'offset mismatch', bytes: existing ? existing.length : 0 }];
      }
    }

    const startOrigin = origin(url);
    let current = url;
    let res;
    for (let redirects = 0; ; redirects++) {
      checkHost(current, allowHosts);
      // The plugin's headers stay with the starting origin.
      const sent = origin(current) === startOrigin ? { ...(headers || {}) } : {};
      if (offset > 0) sent.Range = 'bytes=' + offset + '-';
      try {
        res = await rawRequest('GET', current, sent);
      } catch {
        res = { status: -1, headers: [], body: Buffer.alloc(0) };
      }
      if (!REDIRECT_STATUSES.includes(res.status)) break;
      const location = header(res.headers, 'location');
      if (redirects >= MAX_REDIRECTS || !location) break;
      current = new URL(location, current).href;
    }

    const status = res.status;
    const ok2xx = status >= 200 && status < 300;
    let total = 0;
    let written = offset;
    let complete = false;
    let segmentBoundary = false;
    let failure = null;
    if (ok2xx) {
      let body = res.body;
      if (status === 206) {
        const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header(res.headers, 'content-range') || '');
        if (!m || Number(m[1]) !== offset) failure = 'download truncated';
        else total = Number(m[3]);
      } else if (offset > 0) {
        // The server ignored Range: the .part starts again from this answer,
        // and this request finishes the whole body.
        sd.write(part, Buffer.alloc(0));
        written = 0;
        limit = 0;
        total = Number(header(res.headers, 'content-length') || 0);
      } else {
        total = Number(header(res.headers, 'content-length') || 0);
      }
      if (!failure) {
        if (limit > 0 && body.length >= limit) {
          body = body.subarray(0, limit);
          segmentBoundary = true;
        }
        sd.append(part, body);
        written += body.length;
        complete = segmentBoundary ? total > 0 && written >= total : status !== 206 || written === total;
      }
    }
    const midSegment = segmentBoundary && !complete && ok2xx;
    if ((!complete && ok2xx && !midSegment) || failure) {
      sd.remove(part);
      return [502, { error: failure || 'download truncated', bytes: written, complete: false }];
    }
    const result = {};
    if (!ok2xx) {
      sd.remove(part);
      result.error = status < 0 ? 'transport failure' : 'http status';
    } else if (complete) {
      sd.rename(part, dest);
      // A book file in place marks Library's index stale.
      if (isLibraryBookFile(dest)) markLibraryIndexDirty(sd);
    }
    Object.assign(result, { status, bytes: written, complete });
    if (total > 0) result.total = total;
    return [200, result];
  }

  // The host half (js/plugin-host.js fetchToSd): 2 MB requests until done.
  // An answer that names an error, such as a non-2xx status, throws with the
  // device's result. A method or a body, which the device sends once without
  // segments, isn't modelled.
  async function fetchToSd(url, dest, headers, options) {
    if ((options?.method && options.method.toUpperCase() !== 'GET') || options?.body) {
      throw new Error('the harness does not model fetchToSd with a method or a body');
    }
    let offset = 0;
    for (;;) {
      const [code, result] = await deviceFetch({ url, dest, headers, offset, maxBytes: FETCH_SEGMENT_SIZE });
      if (code < 200 || code >= 300) throw hostError('/api/fetch', code, result.error, result);
      if (result.complete !== false) return result;
      if (result.error) {
        const err = new Error('/api/fetch: ' + result.error + (result.status ? ' (HTTP ' + result.status + ')' : ''));
        err.result = result;
        throw err;
      }
      if (!Number.isFinite(result.bytes) || result.bytes <= offset) throw new Error('/api/fetch made no progress');
      offset = result.bytes;
    }
  }

  // POST /api/plugin-fs: a small file, written whole or not at all. A book
  // file marks Library's index stale, as with /api/fetch.
  async function writeFile(path, dataB64) {
    const bytes = Buffer.from(dataB64 || '', 'base64');
    if (!isPluginPath(path)) throw hostError('/api/plugin-fs', 400, 'bad path');
    if (bytes.length > MAX_PLUGIN_FILE) throw hostError('/api/plugin-fs', 413, 'too large');
    if (bytes.length === 0) throw hostError('/api/plugin-fs', 400, 'empty body');
    sd.write(path, bytes);
    if (isLibraryBookFile(path)) markLibraryIndexDirty(sd);
    return { ok: true, bytes: bytes.length };
  }

  return {
    sd,
    api: {
      name,
      dir: pluginDir,
      relay,
      writeFile,
      fetchToSd,
      crypto() {
        throw new Error('api.crypto is not emulated by the harness');
      },
      registerAction() {},
      pluginFile: (file) => '/plugin?name=' + encodeURIComponent(name) + '&file=' + encodeURIComponent(file),
    },
  };
}
