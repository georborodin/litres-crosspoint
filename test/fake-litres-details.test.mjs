// A book's details and files on the fake: GET /arts/{id} and
// GET /arts/{id}/files/grouped.
import assert from 'node:assert/strict';
import test from 'node:test';

import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import { AUDIOBOOK, EPUB_BOOK, PDF_BOOK, TEXT_BOOK } from '../dev/fake-litres/state.mjs';

async function withFake(fn, options = { generatedBooks: 8 }) {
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
  return { status: res.status, body: text ? JSON.parse(text) : undefined };
}

const detailsOf = (fake, id, sid = fake.seededSession) => get(`${fake.baseUrl}/arts/${id}`, sid);
const filesOf = (fake, id, sid = fake.seededSession) => get(`${fake.baseUrl}/arts/${id}/files/grouped`, sid);

// The EPUB a send saves, as the card finds it in the files list.
function epubFile(book, groups) {
  const files = groups.filter((g) => !g.file_type.startsWith('introductory_fragment'));
  if (book.art_type === TEXT_BOOK) return files.flatMap((g) => g.files).find((f) => f.extension === 'epub');
  if (book.art_type === EPUB_BOOK) return files.find((g) => g.file_type === 'epub_book')?.files[0];
  return undefined;
}

test('a book\'s details hold its record, an invented annotation in paragraphs and its genres', async () => {
  await withFake(async (fake) => {
    for (const book of fake.state.library) {
      const res = await detailsOf(fake, book.id);
      assert.equal(res.status, 200, book.title);
      assert.equal(res.body.error, null);
      const data = res.body.payload.data;
      for (const key of ['id', 'title', 'art_type', 'cover_url', 'series', 'date_written_at', 'release_file_id', 'read_percent']) {
        assert.deepEqual(data[key], book[key], book.title + ': ' + key);
      }
      assert.match(data.html_annotation, /^<p>.+<\/p><p>.+<\/p>$/);
      assert.equal(data.html_annotation, fake.details.annotation(book));
      assert.ok(data.genres.length >= 1 && data.genres.length <= 3, book.title);
      assert.ok(data.genres.every((g) => typeof g.name === 'string' && g.name), book.title);
      assert.deepEqual(data.genres.map((g) => g.is_main), data.genres.map((_, i) => i === 0));
      assert.equal(new Set(data.genres.map((g) => g.id)).size, data.genres.length);
    }
    // The annotation names the book, its markup escaped.
    const captain = fake.state.library.find((b) => b.title.includes('\''));
    assert.ok(fake.details.annotation(captain).includes(captain.title.replace(/'/g, '&#39;')));
  });
});

test('a book\'s details link an invented other edition, which its list record leaves out', async () => {
  await withFake(async (fake) => {
    const ids = new Set(fake.state.library.map((b) => b.id));
    for (const book of fake.state.library) {
      const { linked_arts: linked, is_available_with_litres_subscription_plans: plans } = (await detailsOf(fake, book.id)).body.payload.data;
      assert.equal(linked.length, 1, book.title);
      const [edition] = linked;
      assert.equal(edition.linked_art_group, 're_releases');
      assert.ok(!ids.has(edition.id), book.title);
      assert.equal(edition.title, book.title);
      assert.equal(edition.art_type, book.art_type);
      assert.deepEqual(Object.keys(edition.prices), Object.keys(book.prices));
      assert.deepEqual(edition.persons, book.persons);
      assert.ok(plans.length > 0 && plans.every((plan) => typeof plan === 'number'));
      assert.deepEqual(book.linked_arts, []);
    }
  });
});

test('the same seed gives every book the same details, and another seed other genres', async () => {
  const genres = async (options) => {
    const all = [];
    await withFake(async (fake) => {
      for (const book of fake.state.library) all.push((await detailsOf(fake, book.id)).body.payload.data);
    }, options);
    return all;
  };
  const a = await genres({ seed: 'same' });
  assert.deepEqual(await genres({ seed: 'same' }), a);
  const names = (list) => list.map((d) => d.title + ': ' + d.genres.map((g) => g.name).join(', '));
  assert.notDeepEqual(names(await genres({ seed: 'other' })).sort(), names(a).sort());
});

test('a test can serve an annotation of its own', async () => {
  await withFake(async (fake) => {
    const book = fake.state.library[0];
    fake.details.annotations.set(book.id, '<p>One</p><img src=x>');
    assert.equal((await detailsOf(fake, book.id)).body.payload.data.html_annotation, '<p>One</p><img src=x>');
  });
});

test('the files of an own-format book and of an EPUB book list an EPUB the size of the one a link serves', async () => {
  await withFake(async (fake) => {
    const { library } = fake.state;
    const own = library.find((b) => b.art_type === TEXT_BOOK && b.release_file_id !== null);
    const epubBook = library.find((b) => b.art_type === EPUB_BOOK);
    for (const book of [own, epubBook]) {
      const res = await filesOf(fake, book.id);
      assert.equal(res.status, 200, book.title);
      const found = epubFile(book, res.body.payload.data);
      assert.ok(found, book.title);
      assert.equal(found.size, fake.files.epub(book).length, book.title);
      assert.equal(found.id, book.release_file_id, book.title);
    }
    // Litres' own format: one group of conversions. An EPUB book: the book
    // and its fragment, which is an EPUB too but never counts.
    assert.deepEqual((await filesOf(fake, own.id)).body.payload.data.map((g) => g.file_type), ['unknown']);
    const groups = (await filesOf(fake, epubBook.id)).body.payload.data;
    assert.deepEqual(groups.map((g) => g.file_type), ['epub_book', 'introductory_fragment_epub']);
    assert.ok(groups.every((g) => g.files.every((f) => f.extension === null && f.mime === 'application/epub+zip')));
    assert.notEqual(groups[1].files[0].size, fake.files.epub(epubBook).length);
  });
});

test('a PDF book, an audiobook and a book without a file list no EPUB', async () => {
  await withFake(async (fake) => {
    const { library } = fake.state;
    const pdf = library.find((b) => b.art_type === PDF_BOOK);
    const audio = library.find((b) => b.art_type === AUDIOBOOK);
    const noFile = library.find((b) => b.release_file_id === null);
    assert.deepEqual((await filesOf(fake, pdf.id)).body.payload.data.map((g) => g.file_type), ['pdf_book', 'introductory_fragment_pdf']);
    assert.deepEqual((await filesOf(fake, audio.id)).body.payload.data.map((g) => g.file_type), ['standard_quality_mp3', 'introductory_fragment_mp3']);
    assert.deepEqual((await filesOf(fake, noFile.id)).body.payload.data, []);
    for (const book of [pdf, audio, noFile]) {
      const files = (await filesOf(fake, book.id)).body.payload.data.flatMap((g) => g.files);
      assert.ok(files.every((f) => f.extension !== 'epub' && f.mime !== 'application/epub+zip'), book.title);
    }
  });
});

test('an unknown id gets 404 ResourceNotFoundByID on both, with or without a session', async () => {
  await withFake(async (fake) => {
    for (const sid of [fake.seededSession, '']) {
      for (const res of [await detailsOf(fake, 2147483647, sid), await filesOf(fake, 2147483647, sid)]) {
        assert.equal(res.status, 404);
        assert.equal(res.body.error.type, 'ResourceNotFoundByID');
        assert.equal(res.body.error.resource_type, 'art');
        assert.equal(res.body.error.resource_id, 2147483647);
        assert.ok(!('payload' in res.body));
      }
    }
  });
});

test('details and files answer without a session too, and count no download', async () => {
  await withFake(async (fake) => {
    const book = fake.state.library.find((b) => b.art_type === TEXT_BOOK);
    const withSession = [(await detailsOf(fake, book.id)).body, (await filesOf(fake, book.id)).body];
    assert.deepEqual([(await detailsOf(fake, book.id, '')).body, (await filesOf(fake, book.id, '')).body], withSession);
    for (const b of fake.state.library) assert.equal(fake.files.downloads(b.id), 0);
    assert.deepEqual(fake.requests.filter((r) => r.path.includes('/link') || r.path.startsWith('/files/')), []);
  });
});

// --- Authors' names by site ------------------------------------------------------

// A book's details as the site in Client-Host gives them.
async function detailsOn(fake, id, site) {
  const res = await fetch(`${fake.baseUrl}/arts/${id}`, { headers: { 'Client-Host': site } });
  assert.equal(res.status, 200);
  return (await res.json()).payload.data;
}

// The first person of each book in "my books" and the archive, by book id, as
// the site in Client-Host lists them.
async function listedAuthors(fake, site) {
  const authors = new Map();
  for (const path of ['/users/me/arts', '/users/me/arts/archive']) {
    const res = await fetch(`${fake.baseUrl}${path}?limit=100`, { headers: { 'Session-Id': fake.seededSession, 'Client-Host': site } });
    for (const book of (await res.json()).payload.data) authors.set(book.id, book.persons[0]);
  }
  return authors;
}

const withoutNames = (persons) => persons.map((person) => ({ ...person, full_name: null, full_rodit: null }));

test('for litres.pl, a book\'s details name its persons as the litres.pl lists do, and the rest is as for litres.ru', async () => {
  await withFake(async (fake) => {
    const polish = await listedAuthors(fake, 'litres.pl');
    assert.equal(polish.size, fake.state.library.length);
    for (const book of fake.state.library) {
      const ru = await detailsOn(fake, book.id, 'www.litres.ru');
      const pl = await detailsOn(fake, book.id, 'litres.pl');
      const [author] = pl.persons;
      assert.equal(author.full_name, polish.get(book.id).full_name, book.title);
      assert.equal(author.full_rodit, polish.get(book.id).full_rodit, book.title);
      assert.notEqual(author.full_name, ru.persons[0].full_name, book.title);
      assert.equal(pl.title, ru.title);
      // Narrators keep their names, and the linked edition names the same people.
      assert.deepEqual(pl.persons.slice(1), ru.persons.slice(1), book.title);
      assert.deepEqual(pl.linked_arts[0].persons.map((p) => p.full_name), pl.persons.map((p) => p.full_name), book.title);
      assert.deepEqual(withoutNames(pl.persons), withoutNames(ru.persons), book.title);
      assert.deepEqual(withoutNames(pl.linked_arts[0].persons), withoutNames(ru.linked_arts[0].persons), book.title);
      const rest = (data) => ({ ...data, persons: null, linked_arts: data.linked_arts.map((art) => ({ ...art, persons: null })) });
      assert.deepEqual(rest(pl), rest(ru), book.title);
    }
  });
});

test('details without Client-Host, or for another site, name the persons as litres.ru does', async () => {
  await withFake(async (fake) => {
    const book = fake.state.library.find((b) => b.art_type === TEXT_BOOK);
    const ru = await detailsOn(fake, book.id, 'www.litres.ru');
    assert.deepEqual((await detailsOf(fake, book.id)).body.payload.data, ru);
    for (const site of ['litres.com', 'www.litres.com']) assert.deepEqual(await detailsOn(fake, book.id, site), ru, site);
    assert.equal(ru.persons[0].full_name, book.persons[0].full_name);
  });
});
