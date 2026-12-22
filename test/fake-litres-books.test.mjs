import assert from 'node:assert/strict';
import test from 'node:test';

import { DEFAULT_SEED, createFakeLitres } from '../dev/fake-litres/server.mjs';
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

  // The item fields agree with the state: when a book was last read, the
  // user's mark that they finished it, and when it was acquired and archived.
  for (const book of library) {
    const { state: s, at } = readingState(state, book);
    assert.equal(book.is_archived, s === ARCHIVED, book.title);
    assert.equal(book.is_finished, s === FINISHED, book.title);
    assert.equal(book.read_at, s === READING || s === FINISHED ? at : null, book.title);
    if (s === READING) assert.ok(book.read_percent > 0 && book.read_percent < 100, book.title);
    else if (s === FINISHED) assert.ok(book.read_percent > 0 && book.read_percent <= 100, book.title);
    else assert.equal(book.read_percent, 0, book.title);
    assert.match(book.purchased_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/, book.title);
    assert.equal(book.interacted_at, s === ARCHIVED ? at : book.purchased_at, book.title);
    if (at) assert.ok(book.purchased_at < at, book.title + ' was read or archived after it was acquired');
  }
  // One text book was marked finished before its end: the most recently read.
  const finished = inState(FINISHED).filter((b) => b.art_type === TEXT_BOOK);
  const early = finished.filter((b) => b.read_percent < 100);
  assert.equal(early.length, 1);
  assert.equal(readingState(state, early[0]).at, finished.map((b) => readingState(state, b).at).sort().at(-1));
});

// The reader's four lists for the default seed. Pinned, so a change to the
// seeded data that moves a book in or out of them shows here.
const FIRST_BOOKS = {
  '': ['Demons', 'A Hero of Our Time', 'The Idiot', 'War and Peace', 'Dead Souls', 'Eugene Onegin', 'Woe from Wit',
    'The Queen of Spades', 'Oblomov', 'Anna Karenina', 'The Seagull', 'The Captain\'s Daughter', 'Taras Bulba',
    'Notes from Underground', 'Crime and Punishment', 'The Overcoat'],
  '/in-progress': ['A Hero of Our Time', 'Anna Karenina', 'Woe from Wit', 'Taras Bulba', 'The Golovlyov Family',
    'The Brothers Karamazov'],
  '/finished': ['Dead Souls', 'Oblomov', 'Notes from Underground', 'The Captain\'s Daughter', 'Fathers and Sons', 'The Overcoat'],
  '/archive': ['What Is to Be Done?', 'Ward No. 6', 'A Nest of the Gentry', 'The Cherry Orchard', 'The Death of Ivan Ilyich'],
};

test('the four lists hold the default seed\'s books, in order', async () => {
  await withFake(async (fake) => {
    for (const [path, titles] of Object.entries(FIRST_BOOKS)) {
      const res = await list(fake, path, '?art_groups=1&limit=16');
      assert.deepEqual(res.body.payload.data.map((b) => b.title), titles, path);
    }
  });
});

const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/;

test('each listed book gives its reading state, in agreement with Reading now and Finished', async () => {
  await withFake(async (fake) => {
    const listed = async (path) => (await walk(fake, path, '?limit=100')).flatMap((p) => p.data);
    const reading = new Set((await listed('/in-progress')).map((b) => b.id));
    const finished = new Set((await listed('/finished')).map((b) => b.id));
    const books = [...await listed(''), ...await listed('/archive')];
    assert.equal(books.length, fake.state.library.length);
    assert.ok(reading.size > 0 && finished.size > 0);
    for (const book of books) {
      if (reading.has(book.id)) {
        assert.ok(book.read_percent >= 1 && book.read_percent <= 99, book.title);
        assert.equal(book.is_finished, false, book.title);
        assert.match(book.read_at, TIME, book.title);
      } else if (finished.has(book.id)) {
        assert.equal(book.is_finished, true, book.title);
        assert.match(book.read_at, TIME, book.title);
      } else {
        assert.equal(book.read_percent, 0, book.title);
        assert.equal(book.is_finished, false, book.title);
        assert.equal(book.read_at, null, book.title);
      }
      assert.match(book.purchased_at, TIME, book.title);
      assert.match(book.interacted_at, TIME, book.title);
    }
    assert.ok(books.some((b) => finished.has(b.id) && b.read_percent < 100), 'a book finished before its end');
    // Another fake with the same seed gives every book the same values.
    const again = new Map(createFakeLitres({ generatedBooks: 250 }).state.library.map((b) => [b.id, b]));
    const fields = (b) => [b.read_percent, b.is_finished, b.read_at, b.purchased_at, b.interacted_at];
    for (const book of books) assert.deepEqual(fields(again.get(book.id)), fields(book), book.title);
  }, { generatedBooks: 250 });
});

test('an archived book is in no other list: not in my books, Reading now or Finished', async () => {
  await withFake(async (fake) => {
    const ids = async (path) => (await walk(fake, path, '?limit=100')).flatMap((p) => p.data.map((b) => b.id));
    const archive = await ids('/archive');
    assert.ok(archive.length > 20, archive.length + ' archived books');
    for (const path of ['', '/in-progress', '/finished']) {
      const listed = new Set(await ids(path));
      assert.ok(listed.size > 0, path);
      assert.deepEqual(archive.filter((id) => listed.has(id)), [], path);
    }
  }, { generatedBooks: 250 });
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

// --- The generated library ------------------------------------------------------

// The books art_groups=1 lists: Litres' own format, PDF books and EPUB books.
const isText = (book) => TEXT_BOOK_TYPES.includes(book.art_type);
const SEEDED = createFakeLitres().state.library.length;

test('the same seed and count give the same generated books in the same order', () => {
  const a = createFakeLitres({ seed: 'same', generatedBooks: 60 }).state;
  const b = createFakeLitres({ seed: 'same', generatedBooks: 60 }).state;
  assert.equal(a.library.length, SEEDED + 60);
  assert.deepEqual(a.library, b.library);
  assert.deepEqual(a.readingStates, b.readingStates);
  const other = createFakeLitres({ seed: 'other', generatedBooks: 60 }).state;
  assert.notDeepEqual(other.library.slice(SEEDED).map((x) => x.id), a.library.slice(SEEDED).map((x) => x.id));
});

test('without generated books the library is the seeded one alone', () => {
  for (const seed of [DEFAULT_SEED, 'other']) {
    const seeded = createFakeLitres({ seed }).state;
    assert.equal(seeded.library.length, 28);
    assert.deepEqual(createFakeLitres({ seed, generatedBooks: 0 }).state.library, seeded.library);
    // With them, the seeded books and their reading states stay as they are.
    const generated = createFakeLitres({ seed, generatedBooks: 250 }).state;
    assert.deepEqual(generated.library.slice(0, SEEDED), seeded.library);
    for (const book of seeded.library) assert.deepEqual(readingState(generated, book), readingState(seeded, book));
  }
});

test('the generated books hold each kind the card can\'t send, EPUB books, audiobooks and archived books', () => {
  const { state } = createFakeLitres({ generatedBooks: 250 });
  const generated = state.library.slice(SEEDED);
  const archived = (book) => readingState(state, book).state === ARCHIVED;
  // An own text book in Litres' own format the card can send, as most are.
  const sendable = (book) => book.art_type === TEXT_BOOK && book.is_drm === false && book.release_file_id !== null &&
    book.my_art_status === 1;

  // First one of each kind the card can't send, then an EPUB book. Each
  // differs from a sendable book in its one field.
  const [pdf, drm, noFile, notOwn, epubBook] = generated;
  assert.ok(sendable({ ...pdf, art_type: TEXT_BOOK }) && pdf.art_type === PDF_BOOK);
  assert.ok(sendable({ ...drm, is_drm: false }) && drm.is_drm === true);
  assert.ok(sendable({ ...noFile, release_file_id: 1 }) && noFile.release_file_id === null);
  assert.ok(sendable({ ...notOwn, my_art_status: 1 }) && notOwn.my_art_status === 0);
  // All four are in "my books", the web UI card's library, not in the archive.
  for (const book of [pdf, drm, noFile, notOwn]) assert.ok(!archived(book) && !book.is_archived, book.title);
  assert.ok(sendable({ ...epubBook, art_type: TEXT_BOOK }) && epubBook.art_type === EPUB_BOOK);

  // Then three the card can send: a book without a cover, a book whose cover
  // the fake doesn't serve, and a book in a series without numbers.
  const [noCover, unserved, unnumbered] = generated.slice(5, 8);
  for (const book of [noCover, unserved, unnumbered]) assert.ok(sendable(book) && !archived(book), book.title);
  assert.deepEqual([noCover.cover_url, noCover.cover_ratio, noCover.cover_width, noCover.cover_height], [null, null, null, null]);
  assert.match(unserved.cover_url, /^\/pub\/c\/cover\/\d+\.jpg$/);
  assert.deepEqual([...state.unservedCovers], [unserved.id]);
  assert.deepEqual(unnumbered.series.map((s) => [s.name, s.art_order]), [['Pocket Classics', null]]);
  assert.deepEqual(Object.keys(unnumbered.series[0]).sort(), Object.keys(state.library.find((b) => b.series.length).series[0]).sort());
  assert.ok(generated.filter((b) => b.cover_url === null).length === 1);
  assert.ok(generated.filter((b) => b.series.length).length === 1);
  // Exactly four text books the card can't send, all among the first.
  const unsendable = state.library.filter((b) => TEXT_BOOK_TYPES.includes(b.art_type) &&
    !((b.art_type === TEXT_BOOK || b.art_type === EPUB_BOOK) && !b.is_drm && b.release_file_id !== null && b.my_art_status === 1));
  assert.deepEqual(unsendable, [pdf, drm, noFile, notOwn]);

  const rest = generated.slice(5);
  assert.ok(rest.filter((b) => sendable(b) && !archived(b)).length > 150);
  const audio = rest.filter((b) => b.art_type === AUDIOBOOK).length;
  const inArchive = rest.filter(archived).length;
  assert.ok(audio >= 10 && audio <= 45, audio + ' audiobooks');
  assert.ok(inArchive >= 10 && inArchive <= 45, inArchive + ' archived');
  // None is being read or finished, and the item fields agree.
  for (const book of generated) {
    assert.ok([NOT_STARTED, ARCHIVED].includes(readingState(state, book).state), book.title);
    assert.equal(book.is_archived, archived(book), book.title);
    assert.equal(book.read_percent, 0, book.title);
    assert.equal(book.is_finished, false, book.title);
    assert.equal(book.read_at, null, book.title);
    assert.equal(book.interacted_at, archived(book) ? readingState(state, book).at : book.purchased_at, book.title);
  }
});

test('the generated books are invented volumes by the seeded authors, shaped like the seeded books', () => {
  const { state } = createFakeLitres({ generatedBooks: 250 });
  const seeded = state.library.slice(0, SEEDED);
  const generated = state.library.slice(SEEDED);
  const authors = new Set(seeded.map((b) => b.persons[0].full_name));
  const latin = (text) => /^[\x20-\x7e]+$/.test(text);
  assert.ok(generated.every((b) => authors.has(b.persons[0].full_name) && b.persons[0].role === 'author'));
  assert.ok(generated.every((b) => /(Volume|Том) \d+$/.test(b.title)), 'every title is a numbered volume');
  assert.ok(generated.some((b) => latin(b.title)) && generated.some((b) => /[а-яё]/i.test(b.title)));
  // Archived ones stay in English.
  assert.ok(generated.filter((b) => b.is_archived).every((b) => latin(b.title)));
  // Some file names run past the reader's 100 bytes.
  assert.ok(generated.some((b) => Buffer.byteLength(`${b.persons[0].full_name} - ${b.title}.epub`) > 100));
  // No two books share an id, a file id, or an author and title.
  const all = state.library;
  assert.equal(new Set(all.map((b) => b.id)).size, all.length);
  assert.equal(new Set(all.filter((b) => b.release_file_id !== null).map((b) => b.release_file_id)).size, all.length - 1);
  assert.equal(new Set(all.map((b) => b.persons[0].full_name + ' - ' + b.title)).size, all.length);
  // The same keys as a seeded book of the same kind, so the contract check
  // sees one item shape.
  const keys = (book) => Object.keys(book).join(',');
  for (const book of generated) {
    const like = seeded.find((b) => (b.art_type === AUDIOBOOK) === (book.art_type === AUDIOBOOK));
    assert.equal(keys(book), keys(like), book.title);
    assert.equal(book.persons.length, like.persons.length, book.title);
  }
});

test('each list starts with the books it holds without the generated ones, in the same order', async () => {
  await withFake(async (plain) => {
    await withFake(async (big) => {
      for (const path of ['', '/in-progress', '/finished', '/archive']) {
        for (const query of ['?art_groups=1&limit=100', '?limit=100']) {
          const ids = async (fake) => (await walk(fake, path, query)).flatMap((p) => p.data.map((b) => b.id));
          const without = await ids(plain);
          const withGenerated = await ids(big);
          assert.deepEqual(withGenerated.slice(0, without.length), without, path + query);
          // Nothing generated is being read or finished.
          if (path === '/in-progress' || path === '/finished') assert.deepEqual(withGenerated, without, path + query);
          else assert.ok(withGenerated.length > without.length, path + query);
        }
      }
    }, { generatedBooks: 250 });
  });
});

test('with 250 generated books, my books spans pages of 100 that hold every text book once', async () => {
  await withFake(async (fake) => {
    const pages = await walk(fake, '', '?art_groups=1&limit=100');
    assert.ok(pages.length > 1, pages.length + ' pages');
    assert.ok(pages.slice(0, -1).every((p) => p.data.length === 100));
    const ids = pages.flatMap((p) => p.data.map((b) => b.id));
    assert.equal(new Set(ids).size, ids.length, 'no book is repeated');
    assert.deepEqual(ids, recent(fake.state).filter(isText).map((b) => b.id));
  }, { generatedBooks: 250 });
});

test('the four kinds the card can\'t send are in my books, and the archive holds none of them', async () => {
  await withFake(async (fake) => {
    const books = async (path) => (await walk(fake, path, '?art_groups=1&limit=100')).flatMap((p) => p.data);
    const cantSend = (b) => !((b.art_type === TEXT_BOOK || b.art_type === EPUB_BOOK) && !b.is_drm && b.release_file_id !== null &&
      b.my_art_status === 1);
    const kinds = (list) => [
      list.some((b) => b.art_type === PDF_BOOK),
      list.some((b) => b.is_drm === true),
      list.some((b) => b.release_file_id === null),
      list.some((b) => b.my_art_status === 0),
    ];
    assert.deepEqual(kinds(await books('')), [true, true, true, true]);
    const archive = await books('/archive');
    assert.ok(archive.length > 0);
    assert.deepEqual(archive.filter(cantSend), []);
  }, { generatedBooks: 250 });
});

test('art_groups=1 lists PDF and EPUB books with the text books, and no audiobook', async () => {
  await withFake(async (fake) => {
    for (const path of ['', '/archive']) {
      const books = (await walk(fake, path, '?art_groups=1&limit=100')).flatMap((p) => p.data);
      assert.ok(books.length > 0 && books.every(isText), path);
    }
    const mine = (await walk(fake, '', '?art_groups=1&limit=100')).flatMap((p) => p.data);
    assert.ok(mine.some((b) => b.art_type === PDF_BOOK), 'a PDF book');
    assert.ok(mine.some((b) => b.art_type === EPUB_BOOK), 'an EPUB book');
    const audio = (await walk(fake, '', '?art_groups=2&limit=100')).flatMap((p) => p.data);
    assert.ok(audio.length > 0 && audio.every((b) => b.art_type === AUDIOBOOK));
  }, { generatedBooks: 250 });
});

// --- Authors' names by site ------------------------------------------------------

// The seeded authors' names on litres.pl.
const POLISH_NAMES = {
  'Leo Tolstoy': 'Lew Tołstoj',
  'Fyodor Dostoevsky': 'Fiodor Dostojewski',
  'Alexander Pushkin': 'Aleksander Puszkin',
  'Nikolai Gogol': 'Mikołaj Gogol',
  'Mikhail Lermontov': 'Michaił Lermontow',
  'Ivan Turgenev': 'Iwan Turgieniew',
  'Ivan Goncharov': 'Iwan Gonczarow',
  'Alexander Griboyedov': 'Aleksander Gribojedow',
  'Anton Chekhov': 'Anton Czechow',
  'Nikolai Chernyshevsky': 'Mikołaj Czernyszewski',
  'Mikhail Saltykov-Shchedrin': 'Michaił Sałtykow-Szczedrin',
};

// A page of one of the four lists, as the site in Client-Host gives it.
async function listOn(fake, site, path, query) {
  const res = await fetch(fake.baseUrl + '/users/me/arts' + path + query, {
    headers: { 'Session-Id': fake.seededSession, 'Client-Host': site },
  });
  assert.equal(res.status, 200);
  return (await res.json()).payload;
}

// A record without its persons' names, for comparing everything else.
const unnamed = (book) => ({
  ...book,
  persons: book.persons.map((person) => ({ ...person, full_name: null, full_rodit: null })),
});

test('every seeded author has a Polish name, and no Polish name is one of the English ones', () => {
  const { library } = createFakeLitres().state;
  const authors = new Set(library.map((b) => b.persons[0].full_name));
  assert.deepEqual([...authors].sort(), Object.keys(POLISH_NAMES).sort());
  for (const name of Object.values(POLISH_NAMES)) assert.ok(!authors.has(name), name);
});

test('for litres.pl, each list gives every author their Polish name, and every title and the rest as for litres.ru', async () => {
  await withFake(async (fake) => {
    for (const path of ['', '/in-progress', '/finished', '/archive']) {
      for (const query of ['?art_groups=1&limit=100', '?limit=100']) {
        const ru = await listOn(fake, 'www.litres.ru', path, query);
        const pl = await listOn(fake, 'litres.pl', path, query);
        assert.ok(pl.data.length > 0, path + query);
        assert.deepEqual(pl.data.map((b) => b.title), ru.data.map((b) => b.title), path + query);
        assert.deepEqual(pl.pagination, ru.pagination, path + query);
        pl.data.forEach((book, i) => {
          const [author] = book.persons;
          const english = ru.data[i].persons[0].full_name;
          assert.equal(author.full_name, POLISH_NAMES[english], book.title);
          assert.equal(author.full_rodit, POLISH_NAMES[english], book.title);
          assert.deepEqual(unnamed(book), unnamed(ru.data[i]), book.title);
          // Narrators keep their names.
          assert.deepEqual(book.persons.slice(1), ru.data[i].persons.slice(1), book.title);
        });
      }
    }
    // The audiobooks among them have a narrator.
    const audio = (await listOn(fake, 'litres.pl', '', '?art_groups=2&limit=100')).data;
    assert.ok(audio.length > 0 && audio.every((b) => b.persons[1].role === 'reader'));
  });
});

test('for litres.pl, the generated books have their authors\' Polish names too', async () => {
  await withFake(async (fake) => {
    const seeded = new Set(createFakeLitres().state.library.map((b) => b.id));
    const books = [
      ...(await listOn(fake, 'litres.pl', '', '?limit=100')).data,
      ...(await listOn(fake, 'litres.pl', '/archive', '?limit=100')).data,
    ];
    const generated = books.filter((b) => !seeded.has(b.id));
    assert.equal(generated.length, 40);
    for (const book of generated) {
      const record = fake.state.library.find((b) => b.id === book.id);
      assert.equal(book.persons[0].full_name, POLISH_NAMES[record.persons[0].full_name], book.title);
      assert.equal(book.title, record.title);
    }
  }, { generatedBooks: 40 });
});

test('a book\'s cover is the same image whatever the site', async () => {
  await withFake(async (fake) => {
    const origin = new URL(fake.baseUrl).origin;
    const image = async (path, site) => Buffer.from(await (await fetch(origin + path, { headers: site ? { 'Client-Host': site } : {} })).arrayBuffer());
    for (const book of fake.state.library.slice(0, 3)) {
      const plain = await image(book.cover_url);
      assert.ok(plain.length > 0);
      for (const site of ['www.litres.ru', 'litres.pl', 'litres.com']) {
        assert.deepEqual(await image(book.cover_url, site), plain, book.title + ' on ' + site);
        assert.deepEqual(await image(`/pub/c/cover_100/${book.id}.webp`, site), plain, book.title + ' on ' + site);
      }
    }
  });
});
