import assert from 'node:assert/strict';
import test from 'node:test';

import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import {
  ARCHIVED,
  AUDIOBOOK,
  EPUB_BOOK,
  FINISHED,
  NOT_STARTED,
  PDF_BOOK,
  READING,
  TEXT_BOOK,
  TEXT_BOOK_TYPES,
  readingState,
} from '../dev/fake-litres/state.mjs';

// A fake whose library holds the generated PDF book and EPUB book.
async function withFake(fn) {
  const fake = createFakeLitres({ generatedBooks: 8 });
  await fake.listen(0);
  try {
    await fn(fake);
  } finally {
    await fake.close();
  }
}

async function get(url, sid) {
  const res = await fetch(url, { headers: sid ? { 'Session-Id': sid } : {} });
  const text = await res.text();
  return { status: res.status, text, body: text ? JSON.parse(text) : undefined };
}

const fetchList = (fake, path, query, sid = fake.seededSession) => get(fake.baseUrl + '/users/me/arts' + path + query, sid);
// Paging links are relative to /foundation, like production's.
const follow = (fake, link) => get(fake.baseUrl.replace(/\/api$/, '') + link, fake.seededSession);
const ids = (res) => res.body.payload.data.map((b) => b.id);

// The books in a reading state, the most recently read or archived first.
function inState(state, wanted) {
  const at = (book) => readingState(state, book).at;
  return state.library.filter((b) => readingState(state, b).state === wanted).sort((a, b) => at(b).localeCompare(at(a)));
}

// The four lists: the path under /users/me/arts, the reading state that puts
// a book in it, and its books in its order.
const LISTS = [
  { path: '', state: NOT_STARTED, books: (state) => state.library.filter((b) => readingState(state, b).state !== ARCHIVED) },
  { path: '/in-progress', state: READING, books: (state) => inState(state, READING) },
  { path: '/finished', state: FINISHED, books: (state) => inState(state, FINISHED) },
  { path: '/archive', state: ARCHIVED, books: (state) => inState(state, ARCHIVED) },
];

// The reader's two types: Litres' own format and EPUB books.
const READER_TYPES = '?art_types=0&art_types=24';
const isReaderType = (book) => book.art_type === TEXT_BOOK || book.art_type === EPUB_BOOK;

const pdfBook = (fake) => fake.state.library.find((b) => b.art_type === PDF_BOOK);
const epubBook = (fake) => fake.state.library.find((b) => b.art_type === EPUB_BOOK);

const shift = (at, seconds) => new Date(Date.parse(at + 'Z') + seconds * 1000).toISOString().slice(0, 19);

// Puts `book` in `list` as its book at `index`, from 0, through the fake's
// state: in Recent by its place in the library, in the others by its reading
// time.
function place(fake, list, book, index) {
  const { state } = fake;
  if (list.state === NOT_STARTED) {
    state.readingStates.set(book.id, { state: NOT_STARTED, at: null });
    state.library.splice(state.library.indexOf(book), 1);
    const next = list.books(state)[index];
    state.library.splice(next ? state.library.indexOf(next) : state.library.length, 0, book);
  } else {
    const others = list.books(state).filter((b) => b !== book);
    const [next, previous] = [others[index], others[index - 1]];
    const at = next ? shift(readingState(state, next).at, 1) : previous ? shift(readingState(state, previous).at, -1) : '2020-01-01T00:00:00';
    state.readingStates.set(book.id, { state: list.state, at });
  }
  assert.equal(list.books(state).indexOf(book), index);
}

// A list's books of the reader's two types, in its order, by id.
const readerBooks = (fake, list) => list.books(fake.state).filter(isReaderType).map((b) => b.id);

// --- Filtering ----------------------------------------------------------------------

test('on each list, art_types=0&art_types=24 gives its books of the two types in its order, and no PDF book or audiobook', async () => {
  for (const list of LISTS) {
    await withFake(async (fake) => {
      place(fake, list, pdfBook(fake), 1);
      place(fake, list, epubBook(fake), 3);
      const books = list.books(fake.state);
      assert.ok(books.some((b) => b.art_type === AUDIOBOOK), list.path + ' holds an audiobook');

      const res = await fetchList(fake, list.path, READER_TYPES + '&limit=100');
      assert.equal(res.status, 200, list.path);
      assert.deepEqual(ids(res), readerBooks(fake, list), list.path);
      assert.ok(ids(res).includes(epubBook(fake).id), list.path + ' lists the EPUB book');
      assert.ok(!ids(res).includes(pdfBook(fake).id), list.path + ' leaves the PDF book out');
      assert.ok(res.body.payload.data.every(isReaderType), list.path);
    });
  }
});

test('art_types combines with art_groups, and art_groups alone lists the PDF book as before', async () => {
  for (const list of LISTS) {
    await withFake(async (fake) => {
      place(fake, list, pdfBook(fake), 1);
      place(fake, list, epubBook(fake), 3);
      const text = list.books(fake.state).filter((b) => TEXT_BOOK_TYPES.includes(b.art_type)).map((b) => b.id);

      const both = await fetchList(fake, list.path, '?art_groups=1&art_types=0&art_types=24&limit=100');
      assert.deepEqual(ids(both), readerBooks(fake, list), list.path);
      const pdf = await fetchList(fake, list.path, '?art_groups=1&art_types=4&limit=100');
      assert.deepEqual(ids(pdf), [pdfBook(fake).id], list.path);
      const groups = await fetchList(fake, list.path, '?art_groups=1&limit=100');
      assert.deepEqual(ids(groups), text, list.path);
      assert.ok(ids(groups).includes(pdfBook(fake).id), list.path);
    });
  }
});

test('a filter that matches nothing gets 200 with no books, and on a later page a link back', async () => {
  await withFake(async (fake) => {
    const first = await fetchList(fake, '', '?art_groups=2&art_types=0');
    assert.equal(first.status, 200);
    assert.deepEqual(first.body.payload, { data: [], pagination: { next_page: null, previous_page: null } });

    const later = await fetchList(fake, '', '?art_groups=2&art_types=0&page=2&page_size=16');
    assert.equal(later.status, 200);
    assert.deepEqual(later.body.payload, {
      data: [],
      pagination: { next_page: null, previous_page: '/api/users/me/arts?art_groups=2&art_types=0&page_size=16&page=1' },
    });
  });
});

test('pages by number hold only the two types across the PDF book, and the link keeps both values', async () => {
  for (const list of LISTS) {
    await withFake(async (fake) => {
      place(fake, list, pdfBook(fake), 1);
      const expected = readerBooks(fake, list);
      assert.ok(expected.length >= 5, `${list.path}: ${expected.length} books of the two types`);
      const query = READER_TYPES + '&page_size=2&limit=3';

      const first = await fetchList(fake, list.path, query + '&page=1');
      assert.deepEqual(ids(first), expected.slice(0, 3), list.path);
      assert.equal(first.body.payload.pagination.next_page, `/api/users/me/arts${list.path}${query}&page=2`, list.path);

      const second = await follow(fake, first.body.payload.pagination.next_page);
      assert.deepEqual(ids(second), expected.slice(2, 5), list.path);
      // Page 2 starts with page 1's third book.
      assert.equal(ids(second)[0], ids(first)[2], list.path);
      for (const res of [first, second]) assert.ok(res.body.payload.data.every(isReaderType), list.path);
    });
  }
});

test('pages by cursor step over the PDF book, never to it or to an empty page, and each link keeps both values', async () => {
  for (const list of LISTS) {
    await withFake(async (fake) => {
      place(fake, list, pdfBook(fake), 1);
      let res = await fetchList(fake, list.path, READER_TYPES + '&limit=1');
      const shown = [];
      for (;;) {
        assert.equal(res.status, 200, list.path);
        assert.equal(ids(res).length, 1, list.path);
        assert.ok(isReaderType(res.body.payload.data[0]), list.path);
        shown.push(...ids(res));
        const next = res.body.payload.pagination.next_page;
        if (next === null) break;
        assert.ok(next.startsWith(`/api/users/me/arts${list.path}${READER_TYPES}&limit=1&after=`), next);
        res = await follow(fake, next);
      }
      assert.deepEqual(shown, readerBooks(fake, list), list.path);
    });
  }
});

test('an art type nobody owns gets 200 with no books', async () => {
  await withFake(async (fake) => {
    for (const list of LISTS) {
      const res = await fetchList(fake, list.path, '?art_types=25');
      assert.equal(res.status, 200, list.path);
      assert.deepEqual(res.body.payload, { data: [], pagination: { next_page: null, previous_page: null } }, list.path);
    }
  });
});

test('another user gets an empty list of the two types', async () => {
  await withFake(async (fake) => {
    const sid = fake.sessions.issue({ ...fake.state.user, id: 1 });
    for (const list of LISTS) {
      for (const query of [READER_TYPES + '&limit=100', READER_TYPES + '&page=1&page_size=16&limit=17']) {
        const res = await fetchList(fake, list.path, query, sid);
        assert.equal(res.status, 200, list.path + query);
        assert.deepEqual(res.body.payload, { data: [], pagination: { next_page: null, previous_page: null } }, list.path + query);
      }
    }
  });
});

// --- Refused values -----------------------------------------------------------------

const VALIDATION = { type: 'ParamValidationError', title: 'Validation error because of request parameters' };
const GENERIC_DETAIL = 'Received a validation error while interpreting request parameters. See error_descriptions for details';
const ART_TYPE_MSG = 'Input should be 0, 1, 4, 10, 11, 12, 16, 17, 18, 19, 22, 23, 24, 25, 26, 27 or 28';
const refusedType = (index) => ({ loc: ['query', 'art_types', String(index)], msg: ART_TYPE_MSG, type: 'enum' });
const refused = (descriptions) => ({ status: 422, error: { ...VALIDATION, detail: GENERIC_DETAIL, error_descriptions: descriptions } });

test('on each list, a value that isn\'t an art type gets 422 with production\'s entry for it', async () => {
  await withFake(async (fake) => {
    for (const { path } of LISTS) {
      for (const query of ['?art_types=maybe', '?art_types=2', '?art_types=maybe&limit=1']) {
        const res = await fetchList(fake, path, query);
        assert.equal(res.status, 422, path + query);
        assert.deepEqual(res.body, refused([refusedType(0)]), path + query);
      }
    }
  });
});

test('each refused value gets its own entry, by its index among the values', async () => {
  await withFake(async (fake) => {
    const second = await fetchList(fake, '', '?art_types=0&art_types=maybe');
    assert.deepEqual(second.body, refused([refusedType(1)]));
    const both = await fetchList(fake, '', '?art_types=maybe&art_types=x');
    assert.deepEqual(both.body, refused([refusedType(0), refusedType(1)]));
  });
});

test('a refused page number comes first in the same 422, and a pairing rule answers alone', async () => {
  await withFake(async (fake) => {
    const page = await fetchList(fake, '', '?page=0&page_size=16&art_types=maybe');
    assert.equal(page.status, 422);
    assert.deepEqual(page.body, refused([
      { loc: ['query', 'page'], msg: 'Input should be greater than or equal to 1', type: 'greater_than_equal' },
      refusedType(0),
    ]));

    const pairing = await fetchList(fake, '', '?page=1&art_types=maybe');
    assert.equal(pairing.status, 422);
    assert.deepEqual(pairing.body, { status: 422, error: { ...VALIDATION, detail: 'page and page_size must be passed together' } });
  });
});

test('without a valid session, a refused value gets 403 PermissionMissing', async () => {
  await withFake(async (fake) => {
    for (const { path } of LISTS) {
      for (const sid of ['', 'feedfacefeedfacefeedfacefeedface']) {
        const res = await fetchList(fake, path, '?art_types=maybe', sid);
        assert.equal(res.status, 403, path);
        assert.equal(res.body.error.type, 'PermissionMissing', path);
      }
    }
  });
});
