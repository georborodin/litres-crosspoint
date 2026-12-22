// What the harness and the device.json checker model, and the firmware release
// they were checked against: the commit its tag points at. Re-check these when
// moving the pin; see docs/development.md, "Checking device.json".
export const FIRMWARE_REPO = 'crosspoint-reader/crosspoint-reader';
export const FIRMWARE_RELEASE = '2.1.0';
export const FIRMWARE_COMMIT = '67cd59b8ee37008f0d766fd36ee4be4cebf0fb50';

// FirmwareIdentity.h: what {firmware_family}, {plugin_api} and
// {plugin_capabilities} hold, and CROSSPOINT_VERSION for {firmware_version}.
export const FIRMWARE_FAMILY = 'crosspoint';
export const FIRMWARE_VERSION = FIRMWARE_RELEASE;
export const PLUGIN_API = 1;
export const PLUGIN_CAPABILITIES = [
  'catalog.lists', 'catalog.notices', 'catalog.bundle_install', 'catalog.version_tracking', 'catalog.compatibility',
  'catalog.item_details', 'catalog.encoded_item_fields', 'catalog.list_index_mapping', 'catalog.list_requirements',
  'catalog.server_paths',
].join(',');

// CrossPointWebServer.cpp. The relay streams the body and stops at its cap.
export const RELAY_BODY_LIMIT = 64 * 1024;
export const FETCH_MAX_SEGMENT_SIZE = 4 * 1024 * 1024;
export const MAX_PLUGIN_FILE = 256 * 1024;
// js/plugin-host.js: fetchToSd asks for this much per /api/fetch request.
export const FETCH_SEGMENT_SIZE = 2 * 1024 * 1024;
// freeink-sdk ResumableFetch.h
export const MAX_REDIRECTS = 5;
export const REDIRECT_STATUSES = [301, 302, 303, 307, 308];

// PluginCatalogActivity.cpp and PluginHttp.cpp
export const MAX_MANIFEST_SIZE = 8 * 1024;
export const MAX_TOKEN_FILE_SIZE = 2 * 1024;
export const MAX_API_RESPONSE = 48 * 1024;
export const MAX_BROWSE_RESPONSE = 1024 * 1024;
export const MAX_PAGE_SIZE = 16;

// PluginCatalogPaging.h: how a JSON browse request pages, from the variables
// its URL, body and headers use. `headers` is a list of [name, value] pairs.
//   static       no {page} or {offset}: one list, paged on the reader
//   offset       {offset}: rows from a position, {limit} with one row more
//   page-number  {page} without {limit}: the server's page, and a row past
//                page_size shows that a next page exists
//   sized-pages  {page} with {limit}: {limit} is page_size, and a full page
//                offers a next page
export function pagingOf(url, body = '', headers = []) {
  const uses = (key) => url.includes(key) || body.includes(key) || headers.some(([, value]) => value.includes(key));
  if (uses('{offset}')) return 'offset';
  if (!uses('{page}')) return 'static';
  return uses('{limit}') ? 'sized-pages' : 'page-number';
}

// The {limit} value: a page and one row more, except for sized pages.
export function limitFor(paging, pageSize) {
  return paging === 'sized-pages' ? pageSize : pageSize + 1;
}

// HiddenItems.h: names the file manager hides and refuses to delete.
export const HIDDEN_ITEMS = ['System Volume Information', 'XTCache'];

// LibraryBuilder.cpp: the marker that says Library's index is stale, which a
// successful build deletes. LibraryListActivity.cpp: Library rebuilds the
// index on entry while the marker exists. Nothing reads what it holds.
export const LIBRARY_MARKER = '/.crosspoint/library.dirty';

// LibraryBuilder.cpp isLibraryBookFile: a file Library lists, judged by its
// path alone. It ends in a book extension, in any case. No name along it is
// hidden, starting with a dot, or one of the file manager's protected names;
// the first folder isn't one Library skips; and the file isn't one the
// firmware writes itself.
const LIBRARY_SKIPPED_ROOTS = ['fonts', 'dictionaries', 'plugins', 'sleep', 'sleep-overlay'];
const NOT_BOOKS = ['my clippings.txt', 'crash_report.txt'];
export function isLibraryBookFile(path) {
  const names = path.split('/').filter((name) => name !== '' && name !== '.');
  if (names.length === 0) return false;
  if (names.length > 1 && LIBRARY_SKIPPED_ROOTS.includes(names[0].toLowerCase())) return false;
  if (names.some((name) => name[0] === '.' || HIDDEN_ITEMS.includes(name))) return false;
  if (NOT_BOOKS.includes(names[names.length - 1].toLowerCase())) return false;
  return /\.(epub|txt|md|xtc|xtch)$/i.test(path);
}

// LibraryBuilder.cpp markLibraryIndexDirty: an empty marker, created only when
// it is missing. The firmware calls it once a book file is in place on each
// plugin path: a catalog download, /api/fetch, /api/plugin-fs, and an event
// handler's download.
export function markLibraryIndexDirty(sd) {
  if (!sd.exists(LIBRARY_MARKER)) sd.write(LIBRARY_MARKER, Buffer.alloc(0));
}

// ProtectedPaths.h: credential stores no plugin may read or write.
const SENSITIVE_FILES = ['/.crosspoint/wifi.json', '/.crosspoint/opds.json', '/.crosspoint/koreader.json'];

function isShortAlias(name) {
  const tilde = name.indexOf('~');
  if (tilde < 0 || !/[0-9]/.test(name[tilde + 1] || '')) return false;
  const dot = name.indexOf('.');
  const base = dot < 0 ? name.length : dot;
  const ext = dot < 0 ? 0 : name.length - dot - 1;
  return base <= 8 && ext <= 3;
}

export function isSensitivePath(path) {
  let canon = '';
  let depth = 0;
  for (const seg of path.split('/')) {
    if (seg === '') continue;
    if (seg === '..') {
      canon = canon.slice(0, Math.max(0, canon.lastIndexOf('/')));
      if (depth > 0) depth--;
      continue;
    }
    // SdFat skips leading spaces and drops trailing dots and spaces.
    const name = seg.replace(/^ +/, '').replace(/[. ]+$/, '');
    if (depth < 2 && isShortAlias(name)) return true;
    if (name) {
      canon += '/' + name;
      depth++;
    }
  }
  const lower = canon.toLowerCase();
  return SENSITIVE_FILES.some((file) => lower.startsWith(file));
}

// A plugin-supplied path: absolute, no parent refs, not a credential store.
export function isPluginPath(path) {
  return typeof path === 'string' && path.length > 1 && path[0] === '/' && !path.includes('..') &&
    !isSensitivePath(path);
}
