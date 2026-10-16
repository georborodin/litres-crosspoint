// What the harness and the device.json checker model, and the firmware commit
// they were checked against. Re-check these when moving the pin; see
// docs/development.md, "Checking device.json".
export const FIRMWARE_REPO = 'crosspoint-reader/crosspoint-reader';
export const FIRMWARE_COMMIT = '83f9cc0583f9792817e6fb3f76277f8d12ac63e8';

// CrossPointWebServer.cpp
export const RELAY_BODY_LIMIT = 32 * 1024;
export const FETCH_MAX_SEGMENT_SIZE = 4 * 1024 * 1024;
export const MAX_PLUGIN_FILE = 256 * 1024;
// PluginHost.js.inc: fetchToSd asks for this much per /api/fetch request.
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

// LibraryBuilder.cpp: the marker that says Library's index is stale, which a
// successful build deletes. LibraryListActivity.cpp: Library rebuilds the
// index on entry while the marker exists. Nothing reads what it holds.
export const LIBRARY_MARKER = '/.crosspoint/library.dirty';

// LibraryBuilder.cpp isLibraryBookFile: a file Library lists, judged by its
// path alone. It ends in a book extension, in any case, and no name along it
// is hidden: longer than one character and starting with a dot.
export function isLibraryBookFile(path) {
  if (path.split('/').some((name) => name.length > 1 && name[0] === '.')) return false;
  return /\.(epub|txt|md|xtc)$/i.test(path);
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
