// File links and the files behind them. GET /arts/files/{file id}/link
// answers, for a book the user owns, with a link to the book's file, and
// counts one download of the book for the user, as production does. The link
// needs no session: GET /files/{token} serves the book as an EPUB.
import { randomBytes } from 'node:crypto';

import { epub } from '../epub.mjs';
import { anonymousAccessDenied, downloadLimitExceeded, fileNotFound, userArtNotFound } from '../errors.mjs';
import { raw } from '../router.mjs';

// The links point outside the API base path, as at a content host.
export const FILES_PATH = '/files';

// Options: downloadLimit, as createFakeLitres takes it. Returns the test
// controls, which become fake.files.
export function register(router, { state, sessions, pages, options }) {
  // token -> {user, book, extension}. Links stay valid while the fake runs.
  const links = new Map();
  // `${user id}:${book id}` -> the links issued for that book to that user.
  const downloads = new Map();
  const key = (user, bookId) => user.id + ':' + bookId;
  const count = (user, bookId) => downloads.get(key(user, bookId)) || 0;

  // The checks run in production's order. The session is checked here, since
  // the router's session gate answers 403 where this endpoint answers 401.
  router.add('GET', '/arts/files/:fileId/link', (ctx) => {
    const book = state.library.find((b) => b.release_file_id !== null && String(b.release_file_id) === ctx.params.fileId);
    if (!book) throw fileNotFound(ctx.params.fileId);
    const user = sessions.lookup(ctx.headers['session-id']);
    if (!user) throw anonymousAccessDenied();
    if (user !== state.user) throw userArtNotFound();
    if (options.downloadLimit !== null && count(user, book.id) >= options.downloadLimit) throw downloadLimitExceeded();
    downloads.set(key(user, book.id), count(user, book.id) + 1);
    const token = randomBytes(16).toString('hex');
    links.set(token, { user, book, extension: ctx.query.get('extension') });
    // The Host the request came in on, so a reader on the LAN can reach it.
    return { data: { link: 'http://' + ctx.headers.host + FILES_PATH + '/' + token } };
  });

  // The fake has the EPUB format only, so a link for any other gets 404.
  pages.add('GET', FILES_PATH + '/:token', (ctx) => {
    const issued = links.get(ctx.params.token);
    if (!issued || issued.extension !== 'epub') return raw({ status: 404 });
    return raw({ headers: { 'content-type': 'application/epub+zip' }, body: epub(issued.book) });
  });

  return {
    files: {
      // The links issued for a book to a user, the seeded one by default.
      downloads: (bookId, user = state.user) => count(user, bookId),
      // The bytes the fake serves for a book.
      epub,
    },
  };
}
