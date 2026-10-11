import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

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

test('an unknown file id gets 404 ResourceNotFoundByID, with or without a session', async () => {
  await withFake(async (fake) => {
    for (const sid of [fake.seededSession, '']) {
      const res = await link(fake, UNKNOWN_FILE, sid);
      assert.equal(res.status, 404);
      assert.deepEqual(Object.keys(res.body.error).sort(), ['code', 'detail', 'title', 'type']);
      assert.equal(res.body.error.type, 'ResourceNotFoundByID');
      assert.equal(res.body.error.code, 'FILE_NOT_FOUND');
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
