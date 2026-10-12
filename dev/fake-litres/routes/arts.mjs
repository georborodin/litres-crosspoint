import { malformedCursor } from '../errors.mjs';
import { onSite } from '../sites.mjs';
import { ARCHIVED, AUDIOBOOK, FINISHED, READING, TEXT_BOOK_TYPES, readingState } from '../state.mjs';

// art_groups values: any book, text books (Litres' own format, PDF books and
// EPUB books, as in production), audiobooks. The fake knows no others, so
// they match nothing.
const ART_GROUPS = {
  0: () => true,
  1: (book) => TEXT_BOOK_TYPES.includes(book.art_type),
  2: (book) => book.art_type === AUDIOBOOK,
};

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

// The books in one reading state, the most recently read or archived first.
function inState(state, wanted) {
  const at = (book) => readingState(state, book).at;
  return state.library
    .filter((book) => readingState(state, book).state === wanted)
    .sort((a, b) => (at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : 0));
}

// The seeded user's lists, each with its books in its own order. "My books"
// is the library, most recently acquired first, without the archived books.
const LISTS = {
  '/users/me/arts': (state) => state.library.filter((book) => readingState(state, book).state !== ARCHIVED),
  '/users/me/arts/in-progress': (state) => inState(state, READING),
  '/users/me/arts/finished': (state) => inState(state, FINISHED),
  '/users/me/arts/archive': (state) => inState(state, ARCHIVED),
};

// A cursor is base64 of a position in the list's own order, so it pages the
// same way whatever the filter, like production's keyset cursors.
const encodeCursor = (index) => Buffer.from(String(index)).toString('base64url');

function decodeCursor(cursor) {
  const text = Buffer.from(cursor, 'base64url').toString('utf8');
  if (!/^\d+$/.test(text)) throw malformedCursor();
  return Number(text);
}

// Production's paging links: the request's path relative to /foundation, with
// its query, `after` or `before` set and the other one dropped.
function pageLink(ctx, key, index) {
  const query = new URLSearchParams(ctx.query);
  query.delete(key === 'after' ? 'before' : 'after');
  query.set(key, encodeCursor(index));
  return '/api' + ctx.path + '?' + query;
}

// One page of a list of the signed-in user's books, as the request's site
// names their persons.
function page(ctx, books) {
  const groups = ctx.query.getAll('art_groups');
  const filters = (groups.length ? groups : ['0']).map((g) => ART_GROUPS[g] || (() => false));
  const asked = Number.parseInt(ctx.query.get('limit'), 10);
  const limit = Number.isNaN(asked) ? DEFAULT_LIMIT : Math.min(Math.max(asked, 1), MAX_LIMIT);
  const after = ctx.query.get('after');
  const before = ctx.query.get('before');
  if (after !== null && before !== null) throw malformedCursor();

  // [position in the list, book] for every book the filter keeps.
  const matching = books.map((book, i) => [i, book]).filter(([, book]) => filters.some((f) => f(book)));
  let slice;
  if (before !== null) {
    const end = decodeCursor(before);
    slice = matching.filter(([i]) => i < end).slice(-limit);
  } else {
    const start = after === null ? -1 : decodeCursor(after);
    slice = matching.filter(([i]) => i > start).slice(0, limit);
  }
  const first = slice.length ? slice[0][0] : null;
  const last = slice.length ? slice[slice.length - 1][0] : null;
  return {
    data: slice.map(([, book]) => onSite(ctx.site, book)),
    pagination: {
      next_page: last !== null && matching.some(([i]) => i > last) ? pageLink(ctx, 'after', last) : null,
      previous_page: first !== null && matching.some(([i]) => i < first) ? pageLink(ctx, 'before', first) : null,
    },
  };
}

// The signed-in user's book lists. Every other user owns no books.
export function register(router, { state }) {
  for (const [path, books] of Object.entries(LISTS)) {
    router.add('GET', path, (ctx) => page(ctx, ctx.user === state.user ? books(state) : []), { session: true });
  }
}
