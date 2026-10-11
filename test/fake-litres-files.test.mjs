import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

import { crc32 } from '../dev/fake-litres/epub.mjs';
import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import { TEXT_BOOK } from '../dev/fake-litres/state.mjs';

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

// The reader's link request: GET /arts/files/{file id}/link?extension=epub.
const link = (fake, fileId, sid = fake.seededSession, extension = 'epub') =>
  get(`${fake.baseUrl}/arts/files/${fileId}/link${extension ? '?extension=' + extension : ''}`, sid);

const firstBook = (fake) => fake.state.library.find((b) => b.art_type === TEXT_BOOK);

// A file id no seeded book has.
const UNKNOWN_FILE = 2147483647;

// --- File links --------------------------------------------------------------------

test('a signed-in user gets a link to the file of a book they own', async () => {
  await withFake(async (fake) => {
    const res = await link(fake, firstBook(fake).release_file_id);
    assert.equal(res.status, 200);
    assert.equal(res.body.error, null);
    assert.deepEqual(Object.keys(res.body.payload.data), ['link']);
    assert.match(res.body.payload.data.link, new RegExp(`^http://127\\.0\\.0\\.1:${fake.port}/files/[0-9a-f]{32}$`));
    // Each request issues a new link.
    const again = await link(fake, firstBook(fake).release_file_id);
    assert.notEqual(again.body.payload.data.link, res.body.payload.data.link);
  });
});

test('the link points at the address the request came in on', async () => {
  await withFake(async (fake) => {
    // A reader on the LAN reaches the fake by its LAN address, not loopback.
    const body = await new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1',
        port: fake.port,
        path: `/foundation/api/arts/files/${firstBook(fake).release_file_id}/link?extension=epub`,
        headers: { host: '192.168.1.20:8787', 'session-id': fake.seededSession },
      }, (res) => {
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => resolve(JSON.parse(text)));
      });
      req.on('error', reject);
      req.end();
    });
    assert.match(body.payload.data.link, /^http:\/\/192\.168\.1\.20:8787\/files\/[0-9a-f]{32}$/);
  });
});

test('a book without a file has no link: the file id null is unknown too', async () => {
  await withFake(async (fake) => {
    assert.ok(fake.state.library.some((b) => b.release_file_id === null));
    const res = await link(fake, 'null');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.type, 'ResourceNotFoundByID');
  }, { generatedBooks: 5 });
});

test('an unknown file id gets 404 ResourceNotFoundByID, with or without a session', async () => {
  await withFake(async (fake) => {
    for (const sid of [fake.seededSession, '']) {
      const res = await link(fake, UNKNOWN_FILE, sid);
      assert.equal(res.status, 404);
      assert.deepEqual(Object.keys(res.body.error).sort(), ['code', 'detail', 'resource_id', 'resource_type', 'title', 'type']);
      assert.equal(res.body.error.type, 'ResourceNotFoundByID');
      assert.equal(res.body.error.code, 'FILE_NOT_FOUND');
      assert.equal(typeof res.body.error.resource_type, 'string');
      assert.equal(res.body.error.resource_id, UNKNOWN_FILE);
      assert.equal('payload' in res.body, false);
    }
  });
});

test('the file of a book the user does not own gets 401 Unauthorized', async () => {
  await withFake(async (fake) => {
    const other = fake.sessions.issue({ ...fake.state.user, id: 1 });
    const res = await link(fake, firstBook(fake).release_file_id, other);
    assert.equal(res.status, 401);
    assert.deepEqual(Object.keys(res.body.error).sort(), ['code', 'detail', 'title', 'type']);
    assert.equal(res.body.error.type, 'Unauthorized');
    assert.equal(res.body.error.code, 'USER_ART_NOT_FOUND');
  });
});

test('a known file without a valid session gets 401 Unauthorized', async () => {
  await withFake(async (fake) => {
    for (const sid of ['', 'feedfacefeedfacefeedfacefeedface']) {
      const res = await link(fake, firstBook(fake).release_file_id, sid);
      assert.equal(res.status, 401);
      assert.deepEqual(Object.keys(res.body.error).sort(), ['code', 'detail', 'title', 'type']);
      assert.equal(res.body.error.type, 'Unauthorized');
      assert.equal(res.body.error.code, 'ANONYMOUS_ACCESS_DENIED');
    }
  });
});

// --- Files -------------------------------------------------------------------------

// Fetches a link the way the reader does: no session, no other header.
async function download(url) {
  const res = await fetch(url);
  return { status: res.status, type: res.headers.get('content-type'), bytes: Buffer.from(await res.arrayBuffer()) };
}

const issue = async (fake, book, extension) => (await link(fake, book.release_file_id, fake.seededSession, extension)).body.payload.data.link;

// Reads a ZIP back through its central directory: each entry's name,
// compression method, offset, data, and whether its CRC-32 holds.
function unzip(bytes) {
  const end = bytes.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  assert.ok(end >= 0, 'the ZIP has an end of central directory');
  const entries = [];
  let at = bytes.readUInt32LE(end + 16);
  for (let i = 0; i < bytes.readUInt16LE(end + 10); i++) {
    assert.equal(bytes.readUInt32LE(at), 0x02014b50);
    const nameLength = bytes.readUInt16LE(at + 28);
    const offset = bytes.readUInt32LE(at + 42);
    assert.equal(bytes.readUInt32LE(offset), 0x04034b50);
    const start = offset + 30 + bytes.readUInt16LE(offset + 26) + bytes.readUInt16LE(offset + 28);
    const data = bytes.subarray(start, start + bytes.readUInt32LE(at + 20));
    entries.push({
      name: bytes.toString('utf8', at + 46, at + 46 + nameLength),
      method: bytes.readUInt16LE(at + 10),
      offset,
      text: data.toString('utf8'),
      crcHolds: crc32(data) === bytes.readUInt32LE(at + 16),
    });
    at += 46 + nameLength + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  return entries;
}

test('crc32 is the CRC-32 ZIP uses', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
  assert.equal(crc32(Buffer.alloc(0)), 0);
});

test('a link requested with extension=epub serves the book as an EPUB, without a session', async () => {
  await withFake(async (fake) => {
    const book = firstBook(fake);
    const file = await download(await issue(fake, book, 'epub'));
    assert.equal(file.status, 200);
    assert.equal(file.type, 'application/epub+zip');

    // An EPUB reader's first check: a stored `mimetype` entry first, with no
    // extra field, holding the media type.
    assert.equal(file.bytes.toString('latin1', 30, 58), 'mimetypeapplication/epub+zip');
    const entries = unzip(file.bytes);
    assert.deepEqual(entries.map((e) => e.name),
      ['mimetype', 'META-INF/container.xml', 'OEBPS/content.opf', 'OEBPS/nav.xhtml', 'OEBPS/text.xhtml']);
    assert.equal(entries[0].offset, 0);
    assert.equal(entries[0].text, 'application/epub+zip');
    assert.ok(entries.every((e) => e.method === 0 && e.crcHolds));

    // The container points at the package document, which names the book.
    const opfPath = /full-path="([^"]+)"/.exec(entries[1].text)[1];
    const opf = entries.find((e) => e.name === opfPath);
    assert.ok(opf, 'the container points at ' + opfPath);
    assert.ok(opf.text.includes(`<dc:title>${book.title}</dc:title>`), opf.text);
    assert.ok(opf.text.includes(`<dc:creator>${book.persons[0].full_name}</dc:creator>`), opf.text);
    assert.ok(opf.text.includes(`<dc:identifier id="book-id">urn:uuid:${book.uuid}</dc:identifier>`));
    assert.ok(entries.find((e) => e.name === 'OEBPS/text.xhtml').text.includes(`<h1>${book.title}</h1>`));
  });
});

test('the same book always gives the same bytes', async () => {
  await withFake(async (fake) => {
    const [book, other] = fake.state.library.filter((b) => b.art_type === TEXT_BOOK);
    const first = await download(await issue(fake, book, 'epub'));
    const second = await download(await issue(fake, book, 'epub'));
    assert.deepEqual(second.bytes, first.bytes);
    assert.notDeepEqual((await download(await issue(fake, other, 'epub'))).bytes, first.bytes);
    await withFake(async (twin) => {
      assert.deepEqual((await download(await issue(twin, firstBook(twin), 'epub'))).bytes, first.bytes);
    });
  });
});

test('a link for another format, or one the fake never issued, gets 404', async () => {
  await withFake(async (fake) => {
    const book = firstBook(fake);
    for (const extension of ['fb2', '']) {
      const file = await download(await issue(fake, book, extension));
      assert.equal(file.status, 404, extension || 'no extension');
      assert.equal(file.bytes.length, 0);
    }
    const unknown = await download(new URL('/files/' + '0'.repeat(32), fake.baseUrl).href);
    assert.equal(unknown.status, 404);
  });
});

test('fake.files.epub(book) gives the bytes the fake serves for the book', async () => {
  await withFake(async (fake) => {
    const book = firstBook(fake);
    const file = await download(await issue(fake, book, 'epub'));
    assert.deepEqual(file.bytes, fake.files.epub(book));
  });
});

// --- Download limit ----------------------------------------------------------------

test('each link counts one download of the book for the user', async () => {
  await withFake(async (fake) => {
    const [book, other] = fake.state.library.filter((b) => b.art_type === TEXT_BOOK);
    assert.equal(fake.files.downloads(book.id), 0);
    await issue(fake, book, 'epub');
    await issue(fake, book, 'epub');
    assert.equal(fake.files.downloads(book.id), 2);
    assert.equal(fake.files.downloads(book.id, fake.state.user), 2);
    assert.equal(fake.files.downloads(other.id), 0);
    assert.equal(fake.files.downloads(book.id, { ...fake.state.user, id: 1 }), 0);
    // Refused requests count nothing.
    await link(fake, book.release_file_id, '');
    await link(fake, book.release_file_id, fake.sessions.issue({ ...fake.state.user, id: 1 }));
    assert.equal(fake.files.downloads(book.id), 2);
  });
});

test('once a book has used up its downloads, its link gets 401 Unauthorized and no link is issued', async () => {
  await withFake(async (fake) => {
    const [book, other] = fake.state.library.filter((b) => b.art_type === TEXT_BOOK);
    assert.equal((await link(fake, book.release_file_id)).status, 200);
    const refused = await link(fake, book.release_file_id);
    assert.equal(refused.status, 401);
    assert.deepEqual(Object.keys(refused.body.error).sort(), ['code', 'detail', 'title', 'type']);
    assert.equal(refused.body.error.type, 'Unauthorized');
    assert.equal(refused.body.error.code, 'DOWNLOAD_LIMIT_EXCEEDED');
    assert.equal('payload' in refused.body, false);
    assert.equal(fake.files.downloads(book.id), 1);
    // The limit is per book.
    assert.equal((await link(fake, other.release_file_id)).status, 200);
  }, { downloadLimit: 1 });
});

test('without a limit, every link request gets a link', async () => {
  await withFake(async (fake) => {
    const book = firstBook(fake);
    const links = new Set();
    for (let i = 0; i < 30; i++) {
      const res = await link(fake, book.release_file_id);
      assert.equal(res.status, 200);
      links.add(res.body.payload.data.link);
    }
    assert.equal(links.size, 30);
    assert.equal(fake.files.downloads(book.id), 30);
  });
});
