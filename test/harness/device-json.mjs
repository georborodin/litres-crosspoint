// Interprets a device.json the way the reader's firmware does at the release
// pinned in firmware.mjs (PluginCatalogActivity.cpp, PluginCatalogPaging.h,
// PluginHttp.cpp, JsonListParser.cpp and StringUtils.cpp), and reports the
// mistakes the reader would only show as an empty list or a generic error.
//
// Modelled: JSON browse with lists, search and the four ways of paging;
// device-code sign-in; single-file downloads with an optional url_path hop,
// Library's marker and a sidecar. Not modelled: XML browse, bundle downloads,
// the password grant, events, and what lists can do beyond a title, url and
// body (lists_url, notices, requires, compatibility, item details).
import { createHash } from 'node:crypto';

import {
  FIRMWARE_FAMILY,
  FIRMWARE_VERSION,
  MAX_API_RESPONSE,
  MAX_BROWSE_RESPONSE,
  MAX_MANIFEST_SIZE,
  MAX_PAGE_SIZE,
  MAX_REDIRECTS,
  MAX_TOKEN_FILE_SIZE,
  PLUGIN_API,
  PLUGIN_CAPABILITIES,
  REDIRECT_STATUSES,
  isLibraryBookFile,
  isPluginPath,
  limitFor,
  markLibraryIndexDirty,
  pagingOf,
} from './firmware.mjs';
import { FIRMWARE_USER_AGENT, checkHost, header, rawRequest } from './http.mjs';
import { createSdCard } from './sdcard.mjs';

export { FIRMWARE_COMMIT } from './firmware.mjs';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const str = (value, fallback = '') => (typeof value === 'string' ? value : fallback);
const at = (node, key) => (isObject(node) ? node[key] : undefined);

// --- Templates ---------------------------------------------------------------

// pluginhttp::urlEncodeQuery: UTF-8 bytes, unreserved characters kept.
export function urlEncodeQuery(text) {
  let out = '';
  for (const byte of Buffer.from(text, 'utf8')) {
    const c = String.fromCharCode(byte);
    out += /[A-Za-z0-9\-_.~]/.test(c) ? c : '%' + byte.toString(16).toUpperCase().padStart(2, '0');
  }
  return out;
}

// pluginhttp::escapeUrl, which every request's URL goes through: spaces,
// control characters and bytes outside ASCII become %XX.
export function escapeUrl(url) {
  let out = '';
  for (const byte of Buffer.from(url, 'utf8')) {
    out += byte > 0x20 && byte < 0x7f ? String.fromCharCode(byte) : '%' + byte.toString(16).toUpperCase().padStart(2, '0');
  }
  return out;
}

// Replaces left to right without rescanning inserted text, like substituteAll.
function substituteAll(text, key, value) {
  return text.split(key).join(value);
}

const ITEM_FIELDS = ['id', 'title', 'author', 'url'];

// PluginCatalogActivity::substituted, then the step-only variables, in the
// firmware's order. `config` is a list of [key, value] pairs, and only those
// keys become {cfg.KEY}. `paging` is how the browse request in use pages
// (firmware.mjs pagingOf), which decides {limit}; by default the template's
// own. `listId` is the open list's id. deviceCode, md5 and dest apply only
// when given: the firmware substitutes them only in the poll request and in
// the sidecar.
export function render(template, vars = {}) {
  const { token = '', config = [], page = 1, pageSize = 8, query = '', item = null, listId = '' } = vars;
  const paging = vars.paging || pagingOf(template);
  let s = substituteAll(template, '{token}', token);
  for (const [key, value] of config) s = substituteAll(s, '{cfg.' + key + '}', value);
  s = substituteAll(s, '{firmware_family}', FIRMWARE_FAMILY);
  s = substituteAll(s, '{firmware_version}', FIRMWARE_VERSION);
  s = substituteAll(s, '{plugin_capabilities}', PLUGIN_CAPABILITIES);
  s = substituteAll(s, '{plugin_api}', String(PLUGIN_API));
  s = substituteAll(s, '{page}', String(page));
  s = substituteAll(s, '{limit}', String(limitFor(paging, pageSize)));
  s = substituteAll(s, '{offset}', String(Math.max(0, page - 1) * pageSize));
  s = substituteAll(s, '{list_id}', listId);
  s = substituteAll(s, '{list_id_enc}', urlEncodeQuery(listId));
  s = substituteAll(s, '{query}', urlEncodeQuery(query));
  s = substituteAll(s, '{query_raw}', query);
  if (item) {
    for (const field of ITEM_FIELDS) s = substituteAll(s, '{' + field + '}', item[field] || '');
    for (const field of ITEM_FIELDS) s = substituteAll(s, '{' + field + '_enc}', urlEncodeQuery(item[field] || ''));
  }
  if (vars.deviceCode !== undefined) s = substituteAll(s, '{device_code}', vars.deviceCode);
  if (vars.md5 !== undefined) s = substituteAll(s, '{md5}', vars.md5);
  if (vars.dest !== undefined) s = substituteAll(s, '{dest}', vars.dest);
  return s;
}

// Placeholders left after rendering. The firmware would send them literally.
export function placeholders(text) {
  return text.match(/\{[A-Za-z_][A-Za-z0-9_.]*\}/g) || [];
}

// --- JSON paths ----------------------------------------------------------------

function segments(dotted) {
  return dotted.split('.').filter(Boolean);
}

const isIndex = (segment) => /^[0-9]/.test(segment);

// pluginhttp::resolvePath on ArduinoJson: a numeric segment indexes an array,
// any other segment looks up an object key. undefined when nothing is there.
export function resolvePath(node, dotted) {
  for (const segment of segments(dotted)) {
    if (node === null || node === undefined) return undefined;
    if (isIndex(segment)) node = Array.isArray(node) ? node[parseInt(segment, 10)] : undefined;
    else node = isObject(node) && Object.hasOwn(node, segment) ? node[segment] : undefined;
  }
  return node;
}

// pluginhttp::variantToString: strings as they are, integers as decimal text,
// anything else as ''.
export function variantToString(value) {
  if (typeof value === 'string') return value;
  if (Number.isInteger(value)) return String(value);
  return '';
}

// JsonListParser walks the stream: an object key matches its segment as text
// (numeric or not), an array element matches a numeric segment.
function listNode(node, dotted) {
  for (const segment of segments(dotted)) {
    if (Array.isArray(node)) node = isIndex(segment) ? node[parseInt(segment, 10)] : undefined;
    else if (isObject(node)) node = Object.hasOwn(node, segment) ? node[segment] : undefined;
    else return undefined;
  }
  return node;
}

// Item fields capture strings and numbers as text; an empty path never matches.
// (The firmware keeps a number's source text; JSON.parse can't, so 1.50 reads
// as "1.5" here.)
function listField(item, dotted) {
  if (segments(dotted).length === 0) return '';
  const value = listNode(item, dotted);
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return '';
}

// PluginCatalogActivity::parseBrowseResponse for a JSON list, through
// PluginCatalogPaging.h's page window. A server-paged answer (`paging` other
// than 'static') is the page itself: its first page_size rows, untitled ones
// included, make the page, and a row past them means a next page exists, as
// does a full page with 'sized-pages'. A static list is paged here, counting
// only rows with a title, from row (page - 1) * page_size. Rows without a
// title aren't shown.
export function parseBrowseResponse(text, { items: itemsPath = '', fields, pageSize, paging = 'page-number', page = 1 }) {
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {
    return { ok: false };
  }
  const list = listNode(doc, itemsPath);
  const rows = Array.isArray(list)
    ? list.filter(isObject).map((item) => ({
      title: listField(item, fields.title),
      author: listField(item, fields.author),
      id: listField(item, fields.id),
      url: listField(item, fields.url),
    }))
    : [];
  const local = paging === 'static';
  const start = local ? Math.max(0, page - 1) * pageSize : 0;
  const items = [];
  let counted = 0;
  let lookahead = false;
  for (const row of rows) {
    if (local && !row.title) continue;
    const index = counted++;
    if (index < start) continue;
    if (index - start >= pageSize) lookahead = true;
    else if (row.title) items.push(row);
  }
  const hasMore = lookahead || (paging === 'sized-pages' && counted >= start + pageSize);
  return { ok: true, listFound: Array.isArray(list), rows, items, hasMore };
}

// --- File names ----------------------------------------------------------------

const ILLEGAL = new Set(['/', '\\', ':', '*', '?', '"', '<', '>', '|']);

// StringUtils::sanitizeFilenameRange: illegal characters become '_', control
// characters go, leading spaces and dots are skipped, trailing ones trimmed,
// and the result stops at whole characters within maxBytes.
function sanitizeRange(name, maxBytes) {
  let result = '';
  let bytes = 0;
  for (const ch of name.replace(/^[ .]+/, '')) {
    const cp = ch.codePointAt(0);
    if (ILLEGAL.has(ch)) {
      if (bytes + 1 > maxBytes) break;
      result += '_';
      bytes += 1;
    } else if (cp >= 128 || (cp >= 32 && cp < 127)) {
      const size = Buffer.byteLength(ch);
      if (bytes + size > maxBytes) break;
      result += ch;
      bytes += size;
    }
  }
  result = result.replace(/[ .]+$/, '');
  return result || 'book';
}

// StringUtils::sanitizeFilenamePreservingExtension with the default 100 bytes.
export function sanitizeFilename(name, maxBytes = 100) {
  const dot = name.lastIndexOf('.');
  const extension = dot < 0 ? '' : name.slice(dot);
  const conventional = dot > 0 && extension.length >= 2 && extension.length <= 16 &&
    /^\.[A-Za-z0-9]+$/.test(extension);
  if (!conventional || extension.length >= maxBytes) return sanitizeRange(name, maxBytes);
  return sanitizeRange(name.slice(0, dot), maxBytes - extension.length) + extension;
}

// --- The manifest --------------------------------------------------------------

function readRequest(node, defaultMethod) {
  const headers = isObject(at(node, 'headers'))
    ? Object.entries(node.headers).map(([name, value]) => [name, str(value)])
    : [];
  return { url: str(at(node, 'url')), method: str(at(node, 'method'), defaultMethod), body: str(at(node, 'body')), headers };
}

function inPluginDir(pluginDir, path) {
  return !path || path[0] === '/' ? path : pluginDir + '/' + path;
}

// PluginCatalogActivity::loadManifest, with its defaults. Returns the manifest,
// or null with the issues that make the reader reject it.
export function parseManifest(text, pluginDir = '/.crosspoint/plugins/litres') {
  const size = Buffer.byteLength(text);
  if (size === 0 || size > MAX_MANIFEST_SIZE) {
    return {
      manifest: null,
      issues: [{ kind: 'size', where: 'device.json', message: `device.json is ${size} bytes; the reader reads at most ${MAX_MANIFEST_SIZE}` }],
    };
  }
  let doc;
  try {
    doc = JSON.parse(text);
  } catch (err) {
    return { manifest: null, issues: [{ kind: 'json', where: 'device.json', message: 'device.json is not valid JSON: ' + err.message }] };
  }

  const browse = at(doc, 'browse');
  const fields = at(browse, 'fields');
  const download = at(doc, 'download');
  const auth = at(doc, 'auth');
  const pageSize = at(browse, 'page_size');
  const manifest = {
    tokenFile: inPluginDir(pluginDir, str(at(at(doc, 'token'), 'file'))),
    tokenPath: str(at(at(doc, 'token'), 'path'), 'token'),
    configFile: inPluginDir(pluginDir, str(at(at(doc, 'config'), 'file'))),
    browse: {
      format: str(at(browse, 'format'), 'json'),
      request: readRequest(browse, 'GET'),
      items: str(at(browse, 'items')),
      fields: {
        title: str(at(fields, 'title'), 'title'),
        author: str(at(fields, 'author')),
        id: str(at(fields, 'id')),
        url: str(at(fields, 'url')),
      },
      pageSize: Math.min(Math.max(Number.isInteger(pageSize) ? pageSize : 8, 1), MAX_PAGE_SIZE),
      lists: (Array.isArray(at(browse, 'lists')) ? browse.lists : [])
        .map((list) => ({ title: str(at(list, 'title')), url: str(at(list, 'url')), body: str(at(list, 'body')) }))
        .filter((list) => list.title),
      search: { url: str(at(at(browse, 'search'), 'url')), body: str(at(at(browse, 'search'), 'body')) },
    },
    download: {
      request: readRequest(download, 'GET'),
      urlPath: str(at(download, 'url_path')),
      destDir: inPluginDir(pluginDir, str(at(download, 'dest_dir'))),
      filename: str(at(download, 'filename'), '{title}.epub'),
      sidecar: { path: str(at(at(download, 'sidecar'), 'path')), body: str(at(at(download, 'sidecar'), 'body')) },
      bundleFiles: str(at(at(download, 'bundle'), 'files')),
    },
    auth: {
      type: str(at(auth, 'type'), 'device_code'),
      request: readRequest(at(auth, 'request'), 'POST'),
      poll: readRequest(at(auth, 'poll'), 'POST'),
      codePath: str(at(auth, 'code_path'), 'user_code'),
      verifyUrlPath: str(at(auth, 'verify_url_path'), 'verification_uri'),
      deviceCodePath: str(at(auth, 'device_code_path'), 'device_code'),
      intervalPath: str(at(auth, 'interval_path'), 'interval'),
      expiresPath: str(at(auth, 'expires_path'), 'expires_in'),
      tokenPath: str(at(auth, 'token_path'), 'access_token'),
      errorPath: str(at(auth, 'error_path'), 'error'),
    },
  };

  const issues = [];
  if (manifest.download.destDir && !isPluginPath(manifest.download.destDir)) {
    issues.push({ kind: 'path', where: 'download.dest_dir', message: `the reader refuses dest_dir ${manifest.download.destDir}` });
  }
  if (!manifest.browse.request.url) {
    issues.push({ kind: 'missing', where: 'browse.url', message: 'browse.url is required' });
  }
  return { manifest: issues.length ? null : manifest, issues };
}

// UrlUtils::resolveServerPath: a path starting with one '/' joined to the
// scheme, host and port of the request that returned it, or null for
// anything else, which is used as it is.
export function resolveServerPath(path, requestUrl) {
  if (!path || path[0] !== '/' || path[1] === '/') return null;
  const scheme = requestUrl.indexOf('://');
  if (scheme < 0) return null;
  const rest = requestUrl.slice(scheme + 3).search(/[/?#]/);
  return (rest < 0 ? requestUrl : requestUrl.slice(0, scheme + 3 + rest)) + path;
}

// PluginCatalogActivity's httpFailureDetail: "HTTP <status>", and the reason a
// JSON answer gives as a string in "error", or else in "message", cut to 120
// bytes at a character boundary.
export function httpFailureDetail(status, text) {
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {
    doc = null;
  }
  const string = (value) => (typeof value === 'string' ? value : '');
  let reason = isObject(doc) ? string(doc.error) || string(doc.message) : '';
  let bytes = Buffer.from(reason, 'utf8');
  if (bytes.length > 120) {
    let len = 120;
    while (len > 0 && (bytes[len] & 0xc0) === 0x80) len--;
    bytes = bytes.subarray(0, len);
    reason = bytes.toString('utf8');
  }
  return 'HTTP ' + status + (reason ? ': ' + reason : '');
}

// --- The reader ----------------------------------------------------------------

const pick = (override, fallback) => override || fallback;
const intOr = (value, fallback) => (Number.isInteger(value) ? value : fallback);

// A reader running one device.json against a server, normally the fake API.
// Options:
//   manifest    the device.json text
//   sd          the in-memory SD card holding the token and config files
//   pluginDir   where relative manifest paths point
//   origins     {'https://api.litres.ru': fake origin}: rewrites request
//               origins, so a manifest with production URLs reaches the fake
//   allowHosts  hosts besides loopback the reader may reach
// Every step returns what the reader would show or fetch. reader.issues
// collects what the firmware would fail on silently.
export function createReader({ manifest: text, sd = createSdCard(), pluginDir = '/.crosspoint/plugins/litres', origins = {}, allowHosts = [] } = {}) {
  const { manifest, issues: rejected } = parseManifest(text, pluginDir);
  if (!manifest) throw new Error('the reader would reject this device.json: ' + rejected.map((i) => i.message).join('; '));
  if (manifest.browse.format === 'xml') throw new Error('the device.json checker does not model XML browse');
  if (manifest.download.bundleFiles) throw new Error('the device.json checker does not model bundle downloads');
  if (manifest.auth.type === 'password' && manifest.auth.request.url) {
    throw new Error('the device.json checker does not model the password grant');
  }

  const issues = [];
  const report = (kind, where, message) => {
    if (!issues.some((i) => i.kind === kind && i.where === where && i.message === message)) issues.push({ kind, where, message });
  };
  // `list` is the open list's index, or undefined; `searching` while a
  // search is shown. Together they pick the browse request in use, which
  // decides {limit} everywhere.
  const state = { token: '', config: [], page: 1, query: '', deviceCode: '', list: undefined, searching: false };
  function activeBrowse() {
    const b = manifest.browse;
    const override = state.searching ? b.search : b.lists[state.list] || {};
    return { url: pick(override.url, b.request.url), body: pick(override.body, b.request.body) };
  }
  const vars = (extra = {}) => {
    const active = activeBrowse();
    return {
      token: state.token, config: state.config, page: state.page, query: state.query, pageSize: manifest.browse.pageSize,
      paging: pagingOf(active.url, active.body, manifest.browse.request.headers),
      listId: '', ...extra,
    };
  };

  function checkPlaceholders(text, where) {
    for (const placeholder of placeholders(text)) {
      report('placeholder', where, `${placeholder} is left in ${where}; the reader sends it literally`);
    }
  }

  // `where` names the manifest keys the templates came from: a prefix, or
  // {url, body, headers} prefixes when they come from different places.
  // `shared` (the item) applies to the whole request, `urlBody` (the poll's
  // device code) to the URL and body only.
  function renderRequest(spec, where, shared = {}, urlBody = {}) {
    const from = typeof where === 'string' ? { url: where, body: where, headers: where } : where;
    const request = {
      method: spec.method,
      url: escapeUrl(render(spec.url, vars({ ...shared, ...urlBody }))),
      body: render(spec.body, vars({ ...shared, ...urlBody })),
      headers: spec.headers.map(([name, value]) => [name, render(value, vars(shared))]),
    };
    checkPlaceholders(request.url, from.url + '.url');
    checkPlaceholders(request.body, from.body + '.body');
    for (const [name, value] of request.headers) {
      const where = `${from.headers}.headers.${name}`;
      checkPlaceholders(value, where);
      if (name.toLowerCase() === 'user-agent') {
        report('header', where, `the reader sends its own User-Agent: ${FIRMWARE_USER_AGENT} first and servers read that one, so ${where} has no effect`);
      }
    }
    return request;
  }

  // A URL as the test's servers see it, after the `origins` rewrite.
  function served(url) {
    for (const [from, to] of Object.entries(origins)) {
      if (url.startsWith(from)) return to + url.slice(from.length);
    }
    return url;
  }

  // pluginhttp::request / requestToFile: status -1 for a failed request or a
  // body over the cap.
  async function send(request, cap, where) {
    const url = served(request.url);
    try {
      new URL(url);
    } catch {
      return { status: -1, text: '' };
    }
    checkHost(url, allowHosts);
    let res;
    try {
      res = await rawRequest(request.method, url, request.headers, request.body);
    } catch {
      return { status: -1, text: '' };
    }
    if (res.body.length > cap) {
      report('size', where, `the ${where} response is ${res.body.length} bytes; the reader accepts at most ${cap}`);
      return { status: -1, text: '' };
    }
    return { status: res.status, text: res.body.toString('utf8') };
  }

  function parseJson(text, where) {
    try {
      return JSON.parse(text);
    } catch {
      report('json', where, `the ${where} response is not valid JSON`);
      return undefined;
    }
  }

  // pluginhttp: allowedFile + readFileToString with the 2 KB cap.
  function readSmallFile(file, where) {
    if (!isPluginPath(file)) {
      report('path', where, `the reader refuses ${file}`);
      return undefined;
    }
    const data = sd.read(file);
    if (!data || data.length === 0) return undefined;
    if (data.length > MAX_TOKEN_FILE_SIZE) {
      report('size', where, `${file} is ${data.length} bytes; the reader reads at most ${MAX_TOKEN_FILE_SIZE}`);
      return undefined;
    }
    try {
      return JSON.parse(data.toString('utf8'));
    } catch {
      report('json', where, `${file} is not valid JSON`);
      return undefined;
    }
  }

  function loadConfig() {
    state.config = [];
    if (!manifest.configFile) return;
    const doc = readSmallFile(manifest.configFile, 'config.file');
    if (isObject(doc)) state.config = Object.entries(doc).map(([key, value]) => [key, variantToString(value)]);
  }

  // True when signed in, or when the catalog needs no token.
  function loadToken() {
    state.token = '';
    if (!manifest.tokenFile) return true;
    const doc = readSmallFile(manifest.tokenFile, 'token.file');
    if (doc === undefined) return false;
    state.token = variantToString(resolvePath(doc, manifest.tokenPath));
    return state.token !== '';
  }

  // pluginhttp::saveTokenToFile writes a file holding only the token, and
  // none over the size the reader reads back.
  function saveToken(token) {
    const segs = segments(manifest.tokenPath);
    if (!manifest.tokenFile || !isPluginPath(manifest.tokenFile) || segs.length === 0) return false;
    const doc = {};
    let node = doc;
    for (const seg of segs.slice(0, -1)) node = node[seg] = {};
    node[segs[segs.length - 1]] = token;
    const text = JSON.stringify(doc);
    if (Buffer.byteLength(text) > MAX_TOKEN_FILE_SIZE) {
      report('size', 'token.file', `the token file would be ${Buffer.byteLength(text)} bytes; the reader saves at most ${MAX_TOKEN_FILE_SIZE}`);
      return false;
    }
    sd.write(manifest.tokenFile, text);
    return true;
  }

  function checkListPaths(parsed, where) {
    const { items: itemsPath, fields } = manifest.browse;
    if (!parsed.listFound) {
      report('path', 'browse.items', `browse.items "${itemsPath}" doesn't resolve to an array in the ${where} response`);
      return;
    }
    if (parsed.rows.length === 0) return;
    if (!parsed.rows.some((row) => row.title)) {
      report('path', 'browse.fields.title', `"${fields.title}" resolves to nothing in any ${where} item, so the reader drops them all`);
    }
    for (const field of ['author', 'id', 'url']) {
      if (fields[field] && !parsed.rows.some((row) => row[field])) {
        report('path', 'browse.fields.' + field, `"${fields[field]}" resolves to nothing in any ${where} item`);
      }
    }
  }

  // PluginCatalogActivity::Manifest::hasDeviceCode.
  const hasDeviceCode = () => manifest.auth.type === 'device_code' && !!manifest.auth.request.url && !!manifest.auth.poll.url;

  // One page of a list, of the search results, or (with browse lists and no
  // list chosen) the list picker. States: 'lists', 'browsing', 'signing-in',
  // 'signed-out', 'error'.
  async function browse({ list, page = 1, query } = {}) {
    const { browse: b } = manifest;
    const searching = query !== undefined && query !== '';
    if (searching && !b.search.url && !b.search.body) throw new Error('device.json has no browse.search');
    if (list !== undefined && !searching && !b.lists[list]) throw new Error('device.json has no browse list ' + list);
    const picker = b.lists.length > 0 && list === undefined && !searching;

    loadConfig();
    const signedIn = loadToken();
    // The picker has its own sign-in gate (PluginCatalogActivity::startBrowse):
    // with device-code sign-in the reader asks for a code at once, without its
    // sign-in screen. A list or a search shows the sign-in screen.
    if (!signedIn) return { state: picker && hasDeviceCode() ? 'signing-in' : 'signed-out' };
    // A picker of one list opens that list.
    if (picker && b.lists.length === 1) list = 0;
    else if (picker) return { state: 'lists', lists: b.lists.map((l) => l.title) };

    state.page = page;
    state.query = searching ? query : '';
    state.list = searching ? undefined : list;
    state.searching = searching;
    const entry = searching || list === undefined ? undefined : b.lists[list];
    const override = searching ? b.search : entry || {};
    const own = searching ? 'browse.search' : `browse.lists.${list}`;
    const where = searching ? 'browse.search' : 'browse';
    const spec = { ...b.request, ...activeBrowse() };
    const request = renderRequest(spec, {
      url: override.url ? own : 'browse',
      body: override.body ? own : 'browse',
      headers: 'browse',
    });
    const res = await send(request, MAX_BROWSE_RESPONSE, where);
    if (res.status === 401 || res.status === 403) return { state: 'signed-out', status: res.status, request };
    if (res.status < 200 || res.status >= 300) return { state: 'error', status: res.status, request };
    const parsed = parseBrowseResponse(res.text, { ...b, paging: vars().paging, page });
    if (!parsed.ok) {
      report('json', where, `the ${where} response is not valid JSON`);
      return { state: 'error', status: res.status, request };
    }
    checkListPaths(parsed, where);
    return { state: 'browsing', items: parsed.items, hasMore: parsed.hasMore, page, request };
  }

  // The auth request: what the sign-in screen shows.
  async function signIn() {
    const { auth } = manifest;
    if (auth.type !== 'device_code' || !auth.request.url || !auth.poll.url) {
      throw new Error('device.json has no device-code sign-in (auth.request.url and auth.poll.url)');
    }
    loadConfig();
    const request = renderRequest(auth.request, 'auth.request');
    const res = await send(request, MAX_API_RESPONSE, 'auth.request');
    const doc = res.status >= 200 && res.status < 300 ? parseJson(res.text, 'auth.request') : undefined;
    if (doc === undefined) return { error: 'sign-in failed', status: res.status, request };
    const userCode = variantToString(resolvePath(doc, auth.codePath));
    const verifyUrl = variantToString(resolvePath(doc, auth.verifyUrlPath));
    const deviceCode = variantToString(resolvePath(doc, auth.deviceCodePath));
    if (!userCode) report('path', 'auth.code_path', `"${auth.codePath}" resolves to nothing in the auth.request response`);
    if (!deviceCode) report('path', 'auth.device_code_path', `"${auth.deviceCodePath}" resolves to nothing in the auth.request response`);
    if (!verifyUrl) {
      report('path', 'auth.verify_url_path', `"${auth.verifyUrlPath}" resolves to nothing in the auth.request response; the reader shows an empty link and QR code`);
    }
    if (!userCode || !deviceCode) return { error: 'sign-in failed', status: res.status, request };
    state.deviceCode = deviceCode;
    return {
      userCode,
      verifyUrl,
      deviceCode,
      interval: Math.max(intOr(resolvePath(doc, auth.intervalPath), 5), 3),
      expires: Math.max(intOr(resolvePath(doc, auth.expiresPath), 900), 60),
      request,
    };
  }

  // One poll. Returns {token} once signed in (the token file is written),
  // {pending: code} while the reader keeps polling, or {error: code}.
  async function poll() {
    const { auth } = manifest;
    if (!state.deviceCode) throw new Error('poll() needs a successful signIn() first');
    const request = renderRequest(auth.poll, 'auth.poll', {}, { deviceCode: state.deviceCode });
    const res = await send(request, MAX_API_RESPONSE, 'auth.poll');
    if (res.status < 0) return { pending: '', status: res.status, request };
    let doc;
    try {
      doc = JSON.parse(res.text);
    } catch {
      report('json', 'auth.poll', 'the auth.poll response is not valid JSON; the reader ignores it and keeps polling');
      return { pending: '', status: res.status, request };
    }
    const token = variantToString(resolvePath(doc, auth.tokenPath));
    if (token) {
      if (!saveToken(token)) return { error: 'sign-in failed', status: res.status, request };
      state.token = token;
      return { token, status: res.status, request };
    }
    const code = variantToString(resolvePath(doc, auth.errorPath));
    if (!code) {
      report('path', 'auth.poll', `neither token_path "${auth.tokenPath}" nor error_path "${auth.errorPath}" resolves in the auth.poll response; the reader keeps polling until the code expires`);
    }
    if (code === 'expired_token' || code === 'access_denied') return { error: code, status: res.status, request };
    return { pending: code, status: res.status, request };
  }

  // PluginCatalogActivity::downloadDir: a config dest_dir overrides the manifest's.
  function downloadDir() {
    for (const [key, value] of state.config) {
      if (key !== 'dest_dir' || !value) continue;
      let dir = value[0] === '/' ? value : '/' + value;
      while (dir.length > 1 && dir.endsWith('/')) dir = dir.slice(0, -1);
      if (dir === '/') return '';
      if (isPluginPath(dir)) return dir;
      report('path', 'config.dest_dir', `the reader ignores dest_dir "${value}"`);
    }
    return manifest.download.destDir;
  }

  // HttpDownloader::downloadToFile through freeink::fetchResumable: a GET that
  // follows at most five redirects and sends `headers` only while it stays on
  // the starting origin. The file is staged in <dest>.part, which replaces
  // dest only when the answer is 2xx and not empty. Returns {status, bytes}
  // and, on failure, {error}.
  async function fetchToFile(url, headers, dest) {
    const part = dest + '.part';
    sd.remove(part);
    sd.write(part, Buffer.alloc(0));
    // An invalid URL or Location fails like a request that got no answer.
    const parse = (href, base) => {
      try {
        return new URL(href, base);
      } catch {
        return null;
      }
    };
    const failed = { status: -1, headers: [], body: Buffer.alloc(0) };
    let current = parse(served(url));
    const start = current && current.origin;
    let res = failed;
    for (let redirects = 0; current; redirects++) {
      checkHost(current.href, allowHosts);
      try {
        res = await rawRequest('GET', current.href, current.origin === start ? headers : []);
      } catch {
        res = failed;
      }
      if (!REDIRECT_STATUSES.includes(res.status)) break;
      const location = header(res.headers, 'location');
      if (redirects >= MAX_REDIRECTS || !location) break;
      current = parse(location, current);
    }
    const { status, body } = res;
    if (status < 200 || status >= 300 || body.length === 0) {
      sd.remove(part);
      return { error: 'download failed', status, bytes: 0 };
    }
    sd.write(part, body);
    sd.rename(part, dest);
    return { status, bytes: body.length };
  }

  // PluginCatalogActivity::downloadBook: the file URL, through the url_path
  // hop when there is one, then the file itself, saved at dest, then Library's
  // marker for a book file, then the sidecar. Returns what the reader fetched
  // and wrote. A failed download returns `error` and `failure`, the detail
  // the reader shows after "Download failed", or '' for none.
  async function download(item) {
    const d = manifest.download;
    loadConfig();
    loadToken();
    let url;
    let headers;
    let hop;
    if (d.urlPath) {
      const request = renderRequest(d.request, 'download', { item });
      const res = await send(request, MAX_API_RESPONSE, 'download');
      hop = { request, status: res.status };
      if (res.status < 200 || res.status >= 300) {
        return { error: 'download failed', hop, failure: res.status > 0 ? httpFailureDetail(res.status, res.text) : '' };
      }
      const doc = parseJson(res.text, 'download');
      if (doc === undefined) return { error: 'download failed', hop, failure: '' };
      url = variantToString(resolvePath(doc, d.urlPath));
      if (!url) {
        report('path', 'download.url_path', `"${d.urlPath}" resolves to nothing in the download response`);
        return { error: 'download failed', hop, failure: '' };
      }
      // A server path is on the API's own host: it joins the request's origin
      // and gets the download headers. A full URL may be pre-signed, and gets
      // none of them.
      const joined = resolveServerPath(url, request.url);
      url = joined || url;
      headers = joined ? request.headers : [];
    } else {
      const request = renderRequest({ ...d.request, body: '' }, 'download', { item });
      url = request.url;
      headers = request.headers;
    }
    if (!url) return { error: 'download failed', hop, failure: '' };

    const folder = downloadDir();
    // The firmware creates the folder before it checks the file name.
    if (folder && !sd.exists(folder)) sd.mkdir(folder);
    const rendered = render(d.filename, vars({ item }));
    checkPlaceholders(rendered, 'download.filename');
    const filename = sanitizeFilename(rendered);
    if (!filename || filename.includes('..') || filename.includes('/')) {
      report('filename', 'download.filename', `the reader refuses the file name "${filename}"`);
      return { error: 'unsafe file name', filename, hop };
    }
    const dest = folder + '/' + filename;
    if (!isPluginPath(dest)) {
      report('path', 'download.dest_dir', `the reader refuses the destination ${dest}`);
      return { error: 'unsafe destination', dest, hop };
    }

    url = escapeUrl(url);
    const file = await fetchToFile(url, headers, dest);
    if (file.error) {
      // The file GET's error body is discarded, so only an error status shows.
      const failure = file.status > 0 && (file.status < 200 || file.status >= 300) ? 'HTTP ' + file.status : '';
      return { error: file.error, failure, url, headers, dest, filename, hop, status: file.status, bytes: 0 };
    }

    // Once the file is in place, Library's index is marked stale, and then
    // the sidecar is written.
    if (isLibraryBookFile(dest)) markLibraryIndexDirty(sd);
    let sidecar = null;
    if (d.sidecar.path && d.sidecar.body) {
      const md5 = createHash('md5').update(dest).digest('hex');
      const path = render(d.sidecar.path, vars({ item, md5, dest }));
      checkPlaceholders(path, 'download.sidecar.path');
      if (isPluginPath(path)) {
        sidecar = { path, body: render(d.sidecar.body, vars({ item, md5, dest })) };
        checkPlaceholders(sidecar.body, 'download.sidecar.body');
        sd.write(sidecar.path, sidecar.body);
      } else {
        report('path', 'download.sidecar.path', `the reader refuses the sidecar path ${path}`);
      }
    }
    return { url, headers, dest, filename, sidecar, hop, status: file.status, bytes: file.bytes };
  }

  return { manifest, issues, sd, browse, signIn, poll, download };
}
