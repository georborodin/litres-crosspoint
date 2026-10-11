import assert from 'node:assert/strict';
import test from 'node:test';

import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import {
  ARCHIVED,
  AUDIOBOOK,
  FINISHED,
  NOT_STARTED,
  READING,
  TEXT_BOOK,
  readingState,
} from '../dev/fake-litres/state.mjs';

async function withFake(fn, options) {
  const fake = createFakeLitres(options);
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

// GET /users/me/arts<path>, one of the four lists.
const list = (fake, path, query, sid = fake.seededSession) => get(fake.baseUrl + '/users/me/arts' + path + query, sid);
const arts = (fake, query, sid) => list(fake, '', query, sid);

// Paging links are relative to /foundation, like production's.
const follow = (fake, link, sid = fake.seededSession) => get(fake.baseUrl.replace(/\/api$/, '') + link, sid);

// The seeded user's books out of the archive, most recently acquired first.
const recent = (state) => state.library.filter((b) => readingState(state, b).state !== ARCHIVED);

// The books in a reading state, the most recently read or archived first.
function inState(state, wanted) {
  const at = (book) => readingState(state, book).at;
  return state.library.filter((b) => readingState(state, b).state === wanted).sort((a, b) => at(b).localeCompare(at(a)));
}

// Follows next_page from a first page to the end. Returns the pages.
async function walk(fake, path, query) {
  let res = await list(fake, path, query);
  assert.equal(res.status, 200);
  assert.equal(res.body.payload.pagination.previous_page, null);
  const pages = [res.body.payload];
  while (res.body.payload.pagination.next_page) {
    const link = res.body.payload.pagination.next_page;
    assert.ok(link.startsWith('/api/users/me/arts' + path + query + '&after='), link);
    res = await follow(fake, link);
    assert.equal(res.status, 200);
    pages.push(res.body.payload);
  }
  return pages;
}

// --- The seeded library -----------------------------------------------------------

test('the same seed gives the same library', async () => {
  const a = createFakeLitres({ seed: 'same' });
  const b = createFakeLitres({ seed: 'same' });
  assert.deepEqual(a.state.library, b.state.library);
  assert.notDeepEqual(createFakeLitres({ seed: 'other' }).state.library.map((x) => x.id), a.state.library.map((x) => x.id));

  await withFake(async (fa) => {
    await withFake(async (fb) => {
      const ra = await arts(fa, '?limit=100');
      const rb = await arts(fb, '?limit=100', fa.seededSession);
      assert.equal(ra.status, 200);
      assert.equal(ra.text, rb.text);
    }, { seed: 'same' });
  }, { seed: 'same' });
});

test('the seeded library holds more than 16 text books and some audiobooks', () => {
  const { library } = createFakeLitres().state;
  const text = library.filter((b) => b.art_type === TEXT_BOOK);
  const audio = library.filter((b) => b.art_type === AUDIOBOOK);
  assert.ok(text.length > 16, text.length + ' text books');
  assert.ok(audio.length >= 1);
  assert.equal(text.length + audio.length, library.length);
  // An unfiltered first page would show an audiobook.
  assert.ok(library.slice(0, 16).some((b) => b.art_type === AUDIOBOOK));
  assert.equal(new Set(library.map((b) => b.id)).size, library.length);
  for (const book of library) {
    assert.ok(book.title, 'every book has a title');
    assert.equal(book.persons[0].role, 'author');
    assert.ok(book.persons[0].full_name);
    assert.equal(typeof book.release_file_id, 'number');
  }
  assert.ok(audio.every((b) => b.persons.some((p) => p.role === 'reader')));
  // Some books belong to a series, numbered within it.
  const inSeries = library.filter((b) => b.series.length);
  assert.ok(inSeries.length > 0);
  assert.deepEqual(inSeries.map((b) => b.series[0].art_order), inSeries.map((_, i) => i + 1));
  assert.ok(inSeries.every((b) => b.series[0].arts_count === inSeries.length));
});

test('the same seed gives the same reading states and times', () => {
  const a = createFakeLitres({ seed: 'same' }).state;
  const b = createFakeLitres({ seed: 'same' }).state;
  assert.deepEqual(a.readingStates, b.readingStates);
  // Another seed gives other books other states.
  const other = createFakeLitres({ seed: 'other' }).state;
  const states = (s) => new Map(s.library.map((book) => [book.title, readingState(s, book).state]));
  assert.notDeepEqual(states(other), states(a));
});

test('the seeded books are read, finished, archived or not started, with an audiobook in each state', () => {
  const { state } = createFakeLitres();
  const { library } = state;
  assert.equal(state.readingStates.size, library.length, 'every seeded book has a reading state');
  const inState = (s) => library.filter((book) => readingState(state, book).state === s);
  for (const s of [NOT_STARTED, READING, FINISHED, ARCHIVED]) {
    assert.ok(inState(s).some((b) => b.art_type === AUDIOBOOK), 'an audiobook is ' + s);
    assert.ok(inState(s).filter((b) => b.art_type === TEXT_BOOK).length >= 3, 'text books are ' + s);
  }
  const notArchived = library.filter((b) => b.art_type === TEXT_BOOK && readingState(state, b).state !== ARCHIVED);
  assert.ok(notArchived.length > 16, notArchived.length + ' text books out of the archive');

  // Read and finished books have a last-read time, archived ones an archive
  // time, all different; books not started have neither.
  const times = library.map((b) => readingState(state, b).at).filter((at) => at !== null);
  assert.equal(times.length, library.length - inState(NOT_STARTED).length);
  assert.ok(times.every((at) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(at)), times.join(' '));
  assert.equal(new Set(times).size, times.length);

  // The item fields agree with the state.
  for (const book of library) {
    const s = readingState(state, book).state;
    assert.equal(book.is_archived, s === ARCHIVED, book.title);
    if (s === READING) assert.ok(book.read_percent > 0 && book.read_percent < 100, book.title);
    else assert.equal(book.read_percent, s === FINISHED ? 100 : 0, book.title);
  }
});

// --- GET /users/me/arts --------------------------------------------------------------

test('art_groups=1 returns only text books, most recently acquired first', async () => {
  await withFake(async (fake) => {
    const res = await arts(fake, '?art_groups=1&limit=100');
    assert.equal(res.status, 200);
    assert.equal(res.body.error, null);
    const expected = recent(fake.state).filter((b) => b.art_type === TEXT_BOOK);
    assert.deepEqual(res.body.payload.data, expected);
    assert.deepEqual(res.body.payload.pagination, { next_page: null, previous_page: null });
  });
});

test('art_groups filters audiobooks, and several groups combine', async () => {
  await withFake(async (fake) => {
    const audio = await arts(fake, '?art_groups=2&limit=100');
    assert.ok(audio.body.payload.data.length > 0);
    assert.ok(audio.body.payload.data.every((b) => b.art_type === AUDIOBOOK));
    const both = await arts(fake, '?art_groups=1&art_groups=2&limit=100');
    assert.deepEqual(both.body.payload.data, recent(fake.state));
    const any = await arts(fake, '?art_groups=0&limit=100');
    assert.deepEqual(any.body.payload.data, recent(fake.state));
  });
});

test('GET /users/me/arts leaves the archived books out', async () => {
  await withFake(async (fake) => {
    const archived = inState(fake.state, ARCHIVED);
    assert.ok(archived.length > 0);
    const res = await arts(fake, '?limit=100');
    assert.equal(res.body.payload.data.length, fake.state.library.length - archived.length);
    assert.ok(res.body.payload.data.every((b) => !b.is_archived && !archived.some((a) => a.id === b.id)));
  });
});

test('without art_groups and limit, the first 10 books of any kind', async () => {
  await withFake(async (fake) => {
    const res = await arts(fake, '');
    assert.deepEqual(res.body.payload.data, recent(fake.state).slice(0, 10));
    assert.match(res.body.payload.pagination.next_page, /^\/api\/users\/me\/arts\?after=[A-Za-z0-9_-]+$/);
  });
});

test('following next_page walks the whole list once, and previous_page goes back', async () => {
  await withFake(async (fake) => {
    const pages = await walk(fake, '', '?art_groups=1&limit=5');
    const ids = pages.flatMap((p) => p.data.map((b) => b.id));
    assert.equal(new Set(ids).size, ids.length, 'no book is repeated');
    assert.deepEqual(ids, recent(fake.state).filter((b) => b.art_type === TEXT_BOOK).map((b) => b.id));
    assert.ok(pages.slice(0, -1).every((p) => p.data.length === 5));

    const back = await follow(fake, pages[1].pagination.previous_page);
    assert.match(pages[1].pagination.previous_page, /&before=/);
    assert.deepEqual(back.body.payload.data, pages[0].data);
  });
});

test('limit is capped at 100', async () => {
  await withFake(async (fake) => {
    const book = fake.state.library[0];
    for (let i = 0; i < 150; i++) fake.state.library.push({ ...book, id: 1000 + i });
    assert.equal((await arts(fake, '?limit=1000')).body.payload.data.length, 100);
    assert.equal((await arts(fake, '?limit=0')).body.payload.data.length, 1);
  });
});

test('a cursor the fake did not issue gets 422', async () => {
  await withFake(async (fake) => {
    for (const query of ['?after=not-a-cursor', '?after=MQ&before=MQ']) {
      const res = await arts(fake, query);
      assert.equal(res.status, 422, query);
      assert.equal(res.body.error.type, 'ParamValidationError');
    }
  });
});

test('another user owns no books, in any list', async () => {
  await withFake(async (fake) => {
    const sid = fake.sessions.issue({ ...fake.state.user, id: 1 });
    for (const path of ['', '/in-progress', '/finished', '/archive']) {
      const res = await list(fake, path, '?art_groups=1&limit=16', sid);
      assert.equal(res.status, 200, path);
      assert.deepEqual(res.body.payload, { data: [], pagination: { next_page: null, previous_page: null } }, path);
    }
  });
});

test('GET /users/me/arts without a valid session gets 403 PermissionMissing', async () => {
  await withFake(async (fake) => {
    for (const sid of ['', 'feedfacefeedfacefeedfacefeedface']) {
      const res = await arts(fake, '?art_groups=1&limit=16', sid);
      assert.equal(res.status, 403);
      assert.equal(res.body.error.type, 'PermissionMissing');
    }
  });
});

// --- Reading now, Finished and Archive ---------------------------------------------------

const LISTS = [
  { path: '/in-progress', state: READING, what: 'the started, unfinished books, the most recently read first' },
  { path: '/finished', state: FINISHED, what: 'the finished books, the most recently read first' },
  { path: '/archive', state: ARCHIVED, what: 'the archived books, the most recently archived first' },
];

for (const { path, state, what } of LISTS) {
  const endpoint = 'GET /users/me/arts' + path;

  test(`${endpoint} returns ${what}`, async () => {
    await withFake(async (fake) => {
      const expected = inState(fake.state, state);
      // The list's own order, not the order of acquisition.
      assert.notDeepEqual(expected, fake.state.library.filter((b) => expected.includes(b)));
      const res = await list(fake, path, '?limit=100');
      assert.equal(res.status, 200);
      assert.equal(res.body.error, null);
      assert.deepEqual(res.body.payload.data, expected);
      assert.deepEqual(res.body.payload.pagination, { next_page: null, previous_page: null });
    });
  });

  test(`${endpoint}?art_groups=1 leaves the list's audiobooks out`, async () => {
    await withFake(async (fake) => {
      const expected = inState(fake.state, state);
      assert.ok(expected.some((b) => b.art_type === AUDIOBOOK));
      const res = await list(fake, path, '?art_groups=1&limit=100');
      assert.deepEqual(res.body.payload.data, expected.filter((b) => b.art_type === TEXT_BOOK));
    });
  });

  test(`following next_page walks ${endpoint} once, and previous_page goes back`, async () => {
    await withFake(async (fake) => {
      const pages = await walk(fake, path, '?art_groups=1&limit=2');
      assert.ok(pages.length >= 3, pages.length + ' pages');
      const ids = pages.flatMap((p) => p.data.map((b) => b.id));
      assert.equal(new Set(ids).size, ids.length, 'no book is repeated');
      assert.deepEqual(ids, inState(fake.state, state).filter((b) => b.art_type === TEXT_BOOK).map((b) => b.id));

      const back = await follow(fake, pages[1].pagination.previous_page);
      assert.match(pages[1].pagination.previous_page, /&before=/);
      assert.deepEqual(back.body.payload.data, pages[0].data);
    });
  });

  test(`${endpoint} without a valid session gets 403 PermissionMissing`, async () => {
    await withFake(async (fake) => {
      for (const sid of ['', 'feedfacefeedfacefeedfacefeedface']) {
        const res = await list(fake, path, '?art_groups=1&limit=16', sid);
        assert.equal(res.status, 403);
        assert.equal(res.body.error.type, 'PermissionMissing');
      }
    });
  });
}
