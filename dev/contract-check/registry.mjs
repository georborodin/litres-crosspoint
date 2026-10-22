// Requests the contract check sends to production and to the fake. Each later
// change registers the endpoints it introduces.
//   session      sent with a session id: the developer's to production, the
//                seeded user's to the fake
//   sideEffects  changes something on the account (a file link, a purchase),
//                so it is sent only when named on the command line
//   body         optional request body, sent as is to both servers, or a
//                function that gives one, run for each request sent
//   headers      optional request headers, such as the body's Content-Type
//   resolve      optional: the path comes from each server's own library.
//                `list` is a side-effect-free request sent with the session,
//                `pick` takes what the request needs from its payload (a
//                book, or a next page's cursor), and `path` gives the
//                request's path for it. `what` names it in the output, "book"
//                by default. When production's list holds none, an `optional`
//                request isn't compared; any other fails with "no suitable
//                book". Nothing is sent to either server unless both found
//                one.
//   follow       optional: the response field holding a URL, fetched the way
//                the reader fetches a file. The request passes only when both
//                files are EPUBs.
//   image        optional, with `resolve` instead of `path`: image(book,
//                baseUrl) gives the absolute address of an image, which is
//                fetched the way a browser fetches one, without the session or
//                any other header of the plugin's. The request passes only
//                when both answers are 200 and hold an image.
//   lists        optional: hosts that production's answer must list among
//                the subdomains of its sites. The request passes only when it
//                lists them all, and the output gives only how many it lists.
//
// Sign-out with a session is never registered: it would end the developer's
// own Litres session.
import { randomUUID } from 'node:crypto';

import { PLUGIN_CLIENT_ID } from '../fake-litres/routes/oauth.mjs';

const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };

// A copy of what the plugin tells Litres it is, on every API request
// (litres/plugin.js, IDENTITY), which a test keeps in step with the card.
export const IDENTITY = { 'App-Id': '196', 'Device-Type': 'CROSSPOINT' };

// A page of one of the reader's book lists (litres/device.json, browse.url
// and browse.lists), as the reader asks for it: books in Litres' own format
// and EPUB books, 16 a page, and one more, which tells whether the next page
// exists.
const readerPage = (path, page) => `${path}?art_types=0&art_types=24&page=${page}&page_size=16&limit=17`;

// One of the reader's book lists: its first page with a session and without
// one, and its second page with a session.
const list = (name, path) => [
  { name, method: 'GET', path: readerPage(path, 1), session: true, sideEffects: false },
  { name: name + '.signed-out', method: 'GET', path: readerPage(path, 1), session: false, sideEffects: false },
  { name: name + '.page-2', method: 'GET', path: readerPage(path, 2), session: true, sideEffects: false },
];

// The first page of the reader's Recent list, and its file-link request for
// a book in it.
const RECENT = readerPage('/users/me/arts', 1);
const fileLink = (book) => `/arts/files/${book.release_file_id}/link?extension=epub`;

// The web UI card's library pages (litres/plugin.js): "my books" at the card's
// page size, and the `after` cursor it takes from a page's next_page.
const LIBRARY = '/users/me/arts?art_groups=1&limit=100';
function nextCursor(payload) {
  const link = payload.pagination && payload.pagination.next_page;
  return typeof link === 'string' ? new URL(link, 'https://cursor.invalid').searchParams.get('after') : null;
}

// A copy of the web UI card's cover address (litres/plugin.js, COVER_HOSTS
// and coverAddress), which a test keeps in step with the card. Every site's
// cover paths are served by Litres' cover host, and any other API address
// serves its own. A cover path becomes the 100 px WebP the card shows.
export const COVER_HOSTS = {
  'https://api.litres.ru': 'https://cdn.litres.ru',
  'https://api.litres.com': 'https://cdn.litres.ru',
  'https://api.litres.pl': 'https://cdn.litres.ru',
  'https://api.litres.az': 'https://cdn.litres.ru',
  'https://api.litres.uz': 'https://cdn.litres.ru',
  'https://api.litres-tr.com': 'https://cdn.litres.ru',
};

// The address the card loads a book's cover from, or '' for none: an
// absolute http(s) URL as it is, or a path on the API address's cover host.
export function coverAddress(coverUrl, api) {
  if (typeof coverUrl !== 'string' || !coverUrl) return '';
  let url;
  try {
    if (/^https?:\/\//i.test(coverUrl)) url = new URL(coverUrl);
    else if (coverUrl.startsWith('/') && !coverUrl.startsWith('//')) {
      const origin = new URL(api).origin;
      url = new URL(coverUrl.replace(/^\/pub\/c\/cover\/([^/]+?)\.\w+$/, '/pub/c/cover_100/$1.webp'),
        COVER_HOSTS[origin] || origin);
    }
  } catch {
    return '';
  }
  return url && (url.protocol === 'http:' || url.protocol === 'https:') ? url.href : '';
}

// The first book in a list whose cover the card shows.
const withCover = (payload) => payload.data.find((book) => coverAddress(book && book.cover_url, 'https://api.invalid'));

// A copy of the Litres sites the web UI card offers (litres/plugin.js,
// SITES), which a test keeps in step with the card: each site's host, as
// Litres expects it in Client-Host, and the site's API address on production.
export const SITES = {
  'www.litres.ru': 'https://api.litres.ru/foundation/api',
  'litres.com': 'https://api.litres.com/foundation/api',
  'litres.pl': 'https://api.litres.pl/foundation/api',
  'litres.az': 'https://api.litres.az/foundation/api',
  'litres.uz': 'https://api.litres.uz/foundation/api',
  'litres-tr.com': 'https://api.litres-tr.com/foundation/api',
};
// The site the plugin sends unless the user chooses another: litres.ru.
export const DEFAULT_SITE = 'www.litres.ru';

export const REQUESTS = [
  { name: 'users.me.signed-out', method: 'GET', path: '/users/me', session: false, sideEffects: false },
  { name: 'users.me', method: 'GET', path: '/users/me', session: true, sideEffects: false },
  ...list('users.me.arts', '/users/me/arts'),
  ...list('users.me.arts.in-progress', '/users/me/arts/in-progress'),
  ...list('users.me.arts.finished', '/users/me/arts/finished'),
  // A page number production refuses since it pages the lists by page
  // number. Before, it ignored page and page_size and answered 200, so a
  // different status here means it stopped, and each page on the reader
  // would show the first again.
  {
    name: 'users.me.arts.page-zero',
    method: 'GET',
    path: '/users/me/arts?art_groups=1&limit=1&page=0&page_size=16',
    session: true,
    sideEffects: false,
  },
  // An art type production refuses since it takes art_types. Before, it
  // ignored the parameter and answered 200, so a different status here
  // means a host doesn't take it, and the reader lists every type there,
  // audiobooks included. The reader's lists can't tell: a list of every
  // type has the same shape as a list of two.
  {
    name: 'users.me.arts.unknown-art-type',
    method: 'GET',
    path: '/users/me/arts?art_types=maybe&limit=1',
    session: true,
    sideEffects: false,
  },
  // The card's library: "my books" at 100 per page, and a next page, which
  // takes its cursor from each server's own first page of one book. Neither
  // the card nor the reader asks for the archive.
  { name: 'users.me.arts.library', method: 'GET', path: LIBRARY, session: true, sideEffects: false },
  {
    name: 'users.me.arts.library.next-page',
    method: 'GET',
    resolve: {
      list: '/users/me/arts?art_groups=1&limit=1',
      pick: nextCursor,
      path: (cursor) => LIBRARY + '&after=' + encodeURIComponent(cursor),
      what: 'next page',
      optional: true,
    },
    session: true,
    sideEffects: false,
  },
  // The card's Reading now and Finished lists, which mark the books in the
  // library, at the card's page size.
  {
    name: 'users.me.arts.in-progress.library',
    method: 'GET',
    path: '/users/me/arts/in-progress?art_groups=1&limit=100',
    session: true,
    sideEffects: false,
  },
  {
    name: 'users.me.arts.finished.library',
    method: 'GET',
    path: '/users/me/arts/finished?art_groups=1&limit=100',
    session: true,
    sideEffects: false,
  },
  // The card's details of the first book in each server's Recent list: the
  // book, then its files. Neither issues a file link.
  {
    name: 'arts.details',
    method: 'GET',
    resolve: { list: RECENT, pick: (payload) => payload.data[0], path: (book) => `/arts/${book.id}`, optional: true },
    session: true,
    sideEffects: false,
  },
  {
    name: 'arts.files.grouped',
    method: 'GET',
    resolve: { list: RECENT, pick: (payload) => payload.data[0], path: (book) => `/arts/${book.id}/files/grouped`, optional: true },
    session: true,
    sideEffects: false,
  },
  // The cover the card shows for the first book in each server's Recent list
  // that has one, fetched as the browser does.
  {
    name: 'arts.cover',
    method: 'GET',
    resolve: { list: RECENT, pick: withCover, what: 'book with a cover', optional: true },
    image: (book, baseUrl) => coverAddress(book.cover_url, baseUrl),
    session: false,
    sideEffects: false,
  },
  // The reader's file-link request (litres/device.json, download.url) for a
  // file id beyond any production has, and without a session, so it can't
  // count a download even if the id exists.
  {
    name: 'arts.files.link.unknown-file',
    method: 'GET',
    path: '/arts/files/2147483647/link?extension=epub',
    session: false,
    sideEffects: false,
  },
  // The same for the first book in each server's Recent list. Without a
  // session no download is counted.
  {
    name: 'arts.files.link.signed-out',
    method: 'GET',
    resolve: { list: RECENT, pick: (payload) => payload.data[0], path: fileLink, optional: true },
    session: false,
    sideEffects: false,
  },
  // The reader's download: a link to a book's EPUB, with a session, and the
  // file behind it. Each link counts one of the book's downloads on Litres.
  // The book is the first one the reader can download as EPUB: a text book in
  // Litres' own format (art_type 0) that isn't DRM-protected.
  {
    name: 'arts.files.link',
    method: 'GET',
    resolve: {
      list: RECENT,
      pick: (payload) => payload.data.find((b) => b.art_type === 0 && b.is_drm === false),
      path: fileLink,
    },
    follow: 'payload.data.link',
    session: true,
    sideEffects: true,
  },
  { name: 'auth.logout.signed-out', method: 'POST', path: '/auth/logout', session: false, sideEffects: false },
  // The reader's device-code request (litres/device.json, auth.request) with
  // the plugin's client_id. The code it gets is tied to no account until
  // someone approves it, and expires unused, as when a reader opens signed out.
  {
    name: 'oauth.authorize-device',
    method: 'POST',
    path: '/oauth/authorize-device',
    body: 'client_id=' + PLUGIN_CLIENT_ID,
    headers: FORM,
    session: false,
    sideEffects: false,
  },
  // A client_id neither server registers, so the device-code error shape is
  // checked alongside its answer for the plugin's client.
  {
    name: 'oauth.authorize-device.unknown-client',
    method: 'POST',
    path: '/oauth/authorize-device',
    body: 'client_id=1',
    headers: FORM,
    session: false,
    sideEffects: false,
  },
  // A poll for a client_id neither server registers. The token endpoint
  // refuses an app id it doesn't know with 422 before it looks at the client,
  // so a different status here means nobody can sign in with the plugin on
  // this site. Production lets a device code through once every five seconds,
  // so each request has a new one, and checking the sites in a row never gets
  // 429.
  {
    name: 'oauth.token.unknown-client',
    method: 'POST',
    path: '/oauth/token',
    body: () => `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:device_code')}&device_code=${randomUUID()}&client_id=1`,
    headers: FORM,
    session: false,
    sideEffects: false,
  },
  // Production's list of its sites, which must still hold every site the card
  // offers: Litres answers a host it doesn't have as litres.ru, with no error.
  { name: 'domains', method: 'GET', path: '/domains', lists: Object.keys(SITES), session: false, sideEffects: false },
];

// With no names, every side-effect-free request; otherwise exactly the named
// ones, each once.
export function selectRequests(registry, names = []) {
  if (names.length === 0) return { selected: registry.filter((r) => !r.sideEffects) };
  const unknown = names.filter((name) => !registry.some((r) => r.name === name));
  if (unknown.length) {
    return { error: `Unknown request: ${unknown.join(', ')}. Registered: ${registry.map((r) => r.name).join(', ')}` };
  }
  return { selected: registry.filter((r) => names.includes(r.name)) };
}
