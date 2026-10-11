import { malformedCursor } from '../errors.mjs';
import { AUDIOBOOK, TEXT_BOOK } from '../state.mjs';

// art_groups values: any book, text books, audiobooks. The fake knows no
// others, so they match nothing.
const ART_GROUPS = {
  0: () => true,
  1: (book) => book.art_type === TEXT_BOOK,
  2: (book) => book.art_type === AUDIOBOOK,
};

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

// A cursor is base64 of a position in the library, so it pages the same way
// whatever the filter, like production's keyset cursors.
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

// The signed-in user's books, most recently acquired first.
export function register(router, { state }) {
  router.add('GET', '/users/me/arts', (ctx) => {
    const groups = ctx.query.getAll('art_groups');
    const filters = (groups.length ? groups : ['0']).map((g) => ART_GROUPS[g] || (() => false));
    const asked = Number.parseInt(ctx.query.get('limit'), 10);
    const limit = Number.isNaN(asked) ? DEFAULT_LIMIT : Math.min(Math.max(asked, 1), MAX_LIMIT);
    const after = ctx.query.get('after');
    const before = ctx.query.get('before');
    if (after !== null && before !== null) throw malformedCursor();

    const books = ctx.user === state.user ? state.library : [];
    // [position in the library, book] for every book the filter keeps.
    const matching = books.map((book, i) => [i, book]).filter(([, book]) => filters.some((f) => f(book)));
    let page;
    if (before !== null) {
      const end = decodeCursor(before);
      page = matching.filter(([i]) => i < end).slice(-limit);
    } else {
      const start = after === null ? -1 : decodeCursor(after);
      page = matching.filter(([i]) => i > start).slice(0, limit);
    }
    const first = page.length ? page[0][0] : null;
    const last = page.length ? page[page.length - 1][0] : null;
    return {
      data: page.map(([, book]) => book),
      pagination: {
        next_page: last !== null && matching.some(([i]) => i > last) ? pageLink(ctx, 'after', last) : null,
        previous_page: first !== null && matching.some(([i]) => i < first) ? pageLink(ctx, 'before', first) : null,
      },
    };
  }, { session: true });
}
