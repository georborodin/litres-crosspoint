// Runs plugin.js the way the reader's web UI does: in its own global scope,
// registering a render function through CrossPoint.registerPlugin.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';

import { createDeviceApi } from './device-api.mjs';
import { HIDDEN_ITEMS, isSensitivePath } from './firmware.mjs';

// What takes listeners as the browser does, an element or the window: the
// same one once per type and phase. fireEvent() hands them an event.
function eventTarget() {
  const listeners = [];
  const capture = (options) => (typeof options === 'object' && options !== null ? !!options.capture : !!options);
  const same = (type, listener, options) => (l) => l.type === type && l.listener === listener && l.capture === capture(options);
  return {
    listeners,
    addEventListener(type, listener, options) {
      if (!listeners.some(same(type, listener, options))) listeners.push({ type, listener, capture: capture(options) });
    },
    removeEventListener(type, listener, options) {
      const at = listeners.findIndex(same(type, listener, options));
      if (at >= 0) listeners.splice(at, 1);
    },
  };
}

// A fake document holding only the listed element ids. Any other lookup fails
// the test, so a test lists every id its code path touches. Elements take
// listeners as the browser does.
export function fakeDocument(ids, defaults = {}) {
  const elements = Object.fromEntries(ids.map((id) => [id, {
    id,
    value: '',
    textContent: '',
    innerHTML: '',
    disabled: false,
    checked: false,
    onclick: null,
    onchange: null,
    oninput: null,
    style: {},
    ...eventTarget(),
    ...(defaults[id] || {}),
  }]));
  return {
    elements,
    getElementById(id) {
      assert.ok(elements[id], 'unexpected element lookup: ' + id);
      return elements[id];
    },
  };
}

// Fires an event of `type` at a fake element's listeners, as the browser does
// on its way to `target`: an element inside it, such as an image in a row the
// card rendered, or the element itself (the default). On the way to an element
// inside, only capture listeners get an event that doesn't bubble, such as an
// image's `error`. Returns the event.
export function fireEvent(element, type, { target = element, bubbles = false } = {}) {
  const event = {
    type,
    target,
    currentTarget: element,
    bubbles,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
    stopPropagation() {},
  };
  for (const { type: wanted, listener, capture } of [...element.listeners]) {
    if (wanted === type && (target === element || capture || bubbles)) listener.call(element, event);
  }
  return event;
}

// The sandbox's fetch: the device's same-origin endpoints, answered from the
// in-memory SD card and the plugin folder on disk. Anything else goes to
// `fallback`, or fails the test.
export function deviceFetch({ sd, pluginRoot, fallback }) {
  return async function fetch(input, options = {}) {
    const url = new URL(String(input), 'http://crosspoint.local');
    const method = (options.method || 'GET').toUpperCase();
    if (url.origin === 'http://crosspoint.local' && method === 'GET') {
      if (url.pathname === '/download') return download(sd, url.searchParams.get('path'));
      if (url.pathname === '/api/files') return listFiles(sd, url.searchParams.get('path') || '/');
      if (url.pathname === '/plugin' && pluginRoot) {
        return pluginAsset(pluginRoot, url.searchParams.get('name'), url.searchParams.get('file'));
      }
    }
    if (url.origin === 'http://crosspoint.local' && method === 'POST' && url.pathname === '/delete') {
      return deleteItem(sd, await requestArgs(url, options));
    }
    if (fallback) return fallback(input, options);
    assert.fail('unexpected fetch: ' + method + ' ' + input);
  };
}

// A request's arguments as the device's web server reads them: the query,
// then a form-encoded body. Any other body, such as a plain-text one, adds
// none.
async function requestArgs(url, options) {
  const args = new URLSearchParams(url.search);
  const request = new Request(url, { method: 'POST', headers: options.headers, body: options.body });
  if (/application\/x-www-form-urlencoded/i.test(request.headers.get('content-type') || '')) {
    for (const [name, value] of new URLSearchParams(await request.text())) args.append(name, value);
  }
  return args;
}

function normalize(p) {
  return '/' + String(p || '').split('/').filter(Boolean).join('/');
}

function text(status, body) {
  return new Response(body, { status, headers: { 'content-type': 'text/plain' } });
}

function download(sd, raw) {
  if (raw === null) return text(400, 'Missing path');
  const p = normalize(raw);
  if (p === '/') return text(400, 'Invalid path');
  const name = p.slice(p.lastIndexOf('/') + 1);
  if (name.startsWith('.') || isSensitivePath(p)) return text(403, 'Cannot access system files');
  if (HIDDEN_ITEMS.includes(name)) return text(403, 'Cannot access protected items');
  if (!sd.exists(p)) return text(404, 'Item not found');
  if (sd.isDirectory(p)) return text(400, 'Path is a directory');
  return new Response(sd.read(p), { status: 200, headers: { 'content-type': 'application/octet-stream' } });
}

// POST /delete (handleDelete) with one `path`: 200 once the file or the empty
// folder is gone, hidden ones included, and 500 for the root, a credential
// store, a protected name, a missing item or a folder that isn't empty.
function deleteItem(sd, args) {
  assert.ok(!args.has('paths'), 'the sandbox models /delete with one `path` only');
  if (!args.has('path')) return text(400, 'Missing `path` or `paths` argument');
  const p = normalize(args.get('path'));
  const name = p.slice(p.lastIndexOf('/') + 1);
  let refused = null;
  if (p === '/') refused = 'cannot delete root';
  else if (isSensitivePath(p) || HIDDEN_ITEMS.includes(name)) refused = 'protected file';
  else if (!sd.exists(p)) refused = 'not found';
  else if (sd.isDirectory(p) && sd.list(p).length > 0) refused = 'folder not empty';
  if (refused) return text(500, 'Failed to delete some items: ' + p + ' (' + refused + '); ');
  if (sd.isDirectory(p)) sd.rmdir(p);
  else sd.remove(p);
  return text(200, 'All items deleted successfully');
}

function listFiles(sd, raw) {
  const p = normalize(raw);
  const entries = sd.isDirectory(p) ? sd.list(p) : [];
  const body = entries
    .filter((e) => !e.name.startsWith('.') && !HIDDEN_ITEMS.includes(e.name))
    .map((e) => ({
      name: e.name,
      size: e.isDirectory ? 0 : sd.read(e.path).length,
      isDirectory: e.isDirectory,
      isEpub: !e.isDirectory && /\.epub$/i.test(e.name),
    }));
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}

async function pluginAsset(pluginRoot, name, file) {
  if (!name || !file || file.includes('..') || name.includes('/') || name.includes('..')) return text(400, 'bad name/file');
  try {
    return new Response(await readFile(path.join(pluginRoot, name, file)), { status: 200 });
  } catch {
    return text(404, 'Not found');
  }
}

// The globals a plugin can rely on in the browser. `extra` adds or replaces
// any of them (document, window, DOMParser, ...).
function baseGlobals() {
  return {
    URL, URLSearchParams, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView, Map, Set, Date, Math, JSON,
    Array, String, Number, Boolean, Object, Promise, Error, RegExp, Symbol, encodeURIComponent, decodeURIComponent,
    encodeURI, decodeURI, atob, btoa, setTimeout, clearTimeout, setInterval, clearInterval, console, Response,
    Headers, Blob, FormData, AbortController, isNaN, isFinite, parseInt, parseFloat,
  };
}

// Loads a plugin and returns everything a test drives it with:
//   render(container) calls the registered render function with the api
//   api, sd           the emulated device API and its in-memory SD card
//   document          the fake document (from `ids`, or `globals.document`)
//   setHash(hash)     changes the page's hash, '' or '#...', and fires
//                     `hashchange` at the window, as the browser does
// The window is the plugin's global scope, as in the browser, and takes
// listeners like an element. `location` holds only the page's hash, which
// a test may also set directly. Options: source (instead of reading `file`),
// ids, globals, device (options for createDeviceApi), pluginRoot (folder
// holding <name>/ for /plugin), fetch (fallback for non-device URLs), hash
// (the page's hash as it loads, '' by default), languages (what the browser's
// `navigator.languages` holds, American English alone by default).
export async function loadPlugin(file, options = {}) {
  const source = options.source ?? await readFile(file, 'utf8');
  const { api, sd } = createDeviceApi(options.device);
  const document = options.globals?.document ?? fakeDocument(options.ids || []);
  // As in js/plugin-host.js, registerPlugin counts only while the script
  // runs: the host keeps the render function on the running script element.
  let registered;
  let running = true;
  const context = vm.createContext({
    ...baseGlobals(),
    ...eventTarget(),
    CrossPoint: { registerPlugin(fn) { if (running) registered = fn; } },
    document,
    location: { hash: options.hash || '' },
    navigator: { languages: options.languages ?? ['en-US'] },
    fetch: deviceFetch({ sd, pluginRoot: options.pluginRoot, fallback: options.fetch }),
    ...options.globals,
  });
  context.window = context.window || context;
  vm.runInContext(source, context, { filename: String(file) });
  running = false;
  assert.equal(typeof registered, 'function', file + ' should call CrossPoint.registerPlugin');
  return {
    api,
    sd,
    document,
    context,
    render: (container = { innerHTML: '' }) => registered(container, api),
    setHash(hash) {
      context.location.hash = hash;
      return fireEvent(context.window, 'hashchange');
    },
  };
}
