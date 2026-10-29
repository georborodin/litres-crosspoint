import { limitBelowPageSize, malformedCursor, pageWithCursor, pageWithoutPageSize, paramsInvalid } from '../errors.mjs';
import { onSite } from '../sites.mjs';
import { ARCHIVED, ART_TYPES, AUDIOBOOK, FINISHED, READING, TEXT_BOOK_TYPES, readingState } from '../state.mjs';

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
const MAX_PAGE = 10000;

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

// One page by cursor of the [position, book] pairs the filter keeps.
function byCursor(ctx, matching) {
  const asked = Number.parseInt(ctx.query.get('limit'), 10);
  const limit = Number.isNaN(asked) ? DEFAULT_LIMIT : Math.min(Math.max(asked, 1), MAX_LIMIT);
  const after = ctx.query.get('after');
  const before = ctx.query.get('before');
  if (after !== null && before !== null) throw malformedCursor();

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
    slice,
    next: last !== null && matching.some(([i]) => i > last) ? pageLink(ctx, 'after', last) : null,
    previous: first !== null && matching.some(([i]) => i < first) ? pageLink(ctx, 'before', first) : null,
  };
}

// Production's page-number parameters, in the order it declares them, with
// their bounds. It reads them before the endpoint runs and refuses every bad
// one at once.
const PAGE_NUMBER_PARAMS = [
  ['limit', { gt: 0, le: MAX_LIMIT }],
  ['page', { ge: 1, le: MAX_PAGE }],
  ['page_size', { ge: 1, le: MAX_LIMIT }],
];

// A query value as pydantic reads an integer within `bounds`: the number, or
// the error_descriptions entry production gives for it.
function readInteger(name, text, { gt, ge, le }) {
  const refuse = (msg, type) => ({ error: { loc: ['query', name], msg, type } });
  if (!/^[+-]?\d+$/.test(text)) return refuse('Input should be a valid integer, unable to parse string as an integer', 'int_parsing');
  const value = Number(text);
  if (gt !== undefined && !(value > gt)) return refuse(`Input should be greater than ${gt}`, 'greater_than');
  if (ge !== undefined && value < ge) return refuse(`Input should be greater than or equal to ${ge}`, 'greater_than_equal');
  if (value > le) return refuse(`Input should be less than or equal to ${le}`, 'less_than_equal');
  return { value };
}

// Production's page-number mode, for clients that can't follow next_page
// links, such as CrossPoint's firmware: `page` or `page_size` selects it.
// Returns {page, pageSize, limit}, or null for a cursor request. The rules
// come in production's order: each parameter's own bounds, then a cursor
// sent with them, then the two not sent together, then a limit below the
// page size. `limit` defaults to the page size. `refused` holds the
// error_descriptions entries of parameters production reads after these,
// which join their own in one 422.
function pageNumberRequest(query, refused) {
  if (!query.has('page') && !query.has('page_size')) return null;
  const values = {};
  const errors = [];
  for (const [name, bounds] of PAGE_NUMBER_PARAMS) {
    if (!query.has(name)) continue;
    const { value, error } = readInteger(name, query.get(name), bounds);
    if (error) errors.push(error);
    else values[name] = value;
  }
  if (errors.length) throw paramsInvalid([...errors, ...refused]);
  if (query.get('after') || query.get('before')) throw pageWithCursor();
  if (values.page === undefined || values.page_size === undefined) throw pageWithoutPageSize();
  const limit = values.limit ?? values.page_size;
  if (limit < values.page_size) throw limitBelowPageSize();
  return { page: values.page, pageSize: values.page_size, limit };
}

// Production's page-number links: the request's query with `page` set and
// moved to the end, every other parameter kept in order, repeats included.
function pageNumberLink(ctx, page) {
  const query = new URLSearchParams(ctx.query);
  query.delete('page');
  query.append('page', String(page));
  return '/api' + ctx.path + '?' + query;
}

// Page `page` of `pageSize` books: `limit` of them from the page's first, so
// a limit past the page size shows whether the next page exists without
// moving where it starts.
function byPageNumber(ctx, matching, { page, pageSize, limit }) {
  const start = (page - 1) * pageSize;
  return {
    slice: matching.slice(start, start + limit),
    next: matching.length > page * pageSize ? pageNumberLink(ctx, page + 1) : null,
    previous: page > 1 ? pageNumberLink(ctx, page - 1) : null,
  };
}

// pydantic's words for a value that isn't one of production's art types.
const ART_TYPES_MSG = `Input should be ${ART_TYPES.slice(0, -1).join(', ')} or ${ART_TYPES.at(-1)}`;

// Production's art_types, repeated once per value: the art type numbers, and
// the error_descriptions entry production gives for each value that isn't
// one, by its index among the values.
function readArtTypes(query) {
  const types = [];
  const errors = [];
  query.getAll('art_types').forEach((text, i) => {
    if (ART_TYPES.map(String).includes(text)) types.push(Number(text));
    else errors.push({ loc: ['query', 'art_types', String(i)], msg: ART_TYPES_MSG, type: 'enum' });
  });
  return { types, errors };
}

// One page of a list of the signed-in user's books, as the request's site
// names their persons. `art_types`, when sent, keeps only the books of those
// types among the ones `art_groups` keeps. Production reads it after the
// page-number parameters.
function page(ctx, books) {
  const groups = ctx.query.getAll('art_groups');
  const filters = (groups.length ? groups : ['0']).map((g) => ART_GROUPS[g] || (() => false));
  const { types, errors } = readArtTypes(ctx.query);
  const numbered = pageNumberRequest(ctx.query, errors);
  if (errors.length) throw paramsInvalid(errors);

  // [position in the list, book] for every book the filter keeps.
  const matching = books.map((book, i) => [i, book])
    .filter(([, book]) => filters.some((f) => f(book)) && (!types.length || types.includes(book.art_type)));
  const { slice, next, previous } = numbered ? byPageNumber(ctx, matching, numbered) : byCursor(ctx, matching);
  return {
    data: slice.map(([, book]) => onSite(ctx.site, book)),
    pagination: { next_page: next, previous_page: previous },
  };
}

// The signed-in user's book lists. Every other user owns no books.
export function register(router, { state }) {
  for (const [path, books] of Object.entries(LISTS)) {
    router.add('GET', path, (ctx) => page(ctx, ctx.user === state.user ? books(state) : []), { session: true });
  }
}
