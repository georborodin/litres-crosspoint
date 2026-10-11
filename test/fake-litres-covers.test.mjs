// The fake's book covers, at the paths Litres' cover host serves.
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

import { COVER_SIZES } from '../dev/fake-litres/routes/covers.mjs';
import { createFakeLitres } from '../dev/fake-litres/server.mjs';

async function withFake(fn, options) {
  const fake = createFakeLitres(options);
  await fake.listen(0);
  try {
    await fn(fake);
  } finally {
    await fake.close();
  }
}

const origin = (fake) => new URL(fake.baseUrl).origin;

// GET without a session or any other header of the plugin's, as a browser
// fetches an image.
async function image(url) {
  const res = await fetch(url);
  return { status: res.status, type: res.headers.get('content-type'), body: Buffer.from(await res.arrayBuffer()) };
}

const escapeXml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

test('a book\'s cover answers 200 with an SVG of its title and author, without a session, the same each time', async () => {
  await withFake(async (fake) => {
    for (const book of fake.state.library.slice(0, 5)) {
      assert.match(book.cover_url, /^\/pub\/c\/cover\/\d+\.jpg$/);
      const first = await image(origin(fake) + book.cover_url);
      assert.equal(first.status, 200, book.title);
      assert.equal(first.type, 'image/svg+xml');
      const svg = first.body.toString('utf8');
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1000" height="1500"/);
      assert.ok(svg.includes(escapeXml(book.persons[0].full_name)), book.title);
      for (const word of book.title.split(' ')) assert.ok(svg.includes(escapeXml(word)), book.title);
      const again = await image(origin(fake) + book.cover_url);
      assert.deepEqual(again.body, first.body);
    }
    // A book's id gives the same cover in each of the cover host's sizes.
    const book = fake.state.library[0];
    const full = await image(origin(fake) + book.cover_url);
    for (const size of COVER_SIZES) {
      for (const extension of ['jpg', 'webp']) {
        const sized = await image(`${origin(fake)}/pub/c/cover_${size}/${book.id}.${extension}`);
        assert.equal(sized.status, 200, size + '.' + extension);
        assert.equal(sized.type, 'image/svg+xml');
        assert.deepEqual(sized.body, full.body);
      }
    }
    assert.ok(fake.requests.every((r) => r.headers['session-id'] === undefined));
  });
});

test('a cover path the fake doesn\'t serve answers 404', async () => {
  await withFake(async (fake) => {
    const book = fake.state.library[0];
    const ids = new Set(fake.state.library.map((b) => b.id));
    assert.ok(!ids.has(1));
    for (const path of [
      '/pub/c/cover/1.jpg', // no book has this id
      '/pub/c/cover_100/1.webp',
      `/pub/c/cover/${book.id}.png`, // not the path in cover_url
      `/pub/c/cover_100/${book.id}.png`, // not a format the cover host serves
      `/pub/c/cover_99/${book.id}.webp`, // not a size the cover host serves
      `/pub/c/cover_100/${book.id}`,
    ]) {
      assert.equal((await image(origin(fake) + path)).status, 404, path);
    }
  });
});

test('the generated book whose cover the fake doesn\'t serve gets 404 at every size, and the one without a cover has none', async () => {
  await withFake(async (fake) => {
    const { library, unservedCovers } = fake.state;
    assert.equal(unservedCovers.size, 1);
    const unserved = library.find((b) => unservedCovers.has(b.id));
    assert.equal((await image(origin(fake) + unserved.cover_url)).status, 404);
    for (const size of COVER_SIZES) {
      assert.equal((await image(`${origin(fake)}/pub/c/cover_${size}/${unserved.id}.webp`)).status, 404, size);
    }
    // The book next to it has its cover.
    assert.equal((await image(origin(fake) + library[library.indexOf(unserved) + 1].cover_url)).status, 200);
    const noCover = library.find((b) => b.cover_url === null);
    assert.equal((await image(`${origin(fake)}/pub/c/cover_100/${noCover.id}.webp`)).status, 404);
  }, { generatedBooks: 8 });
});

// One request through `host`, as a client on the LAN sends it.
function viaHost(fake, host, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: fake.port, path, headers: { host, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('listed through a LAN address, each book\'s cover address leads to the fake at that address', async () => {
  await withFake(async (fake) => {
    const lan = '192.168.1.20:8787';
    const base = `http://${lan}/foundation/api/`;
    const res = await viaHost(fake, lan, '/foundation/api/users/me/arts?art_groups=1&limit=100', { 'session-id': fake.seededSession });
    const books = JSON.parse(res.body.toString('utf8')).payload.data;
    assert.ok(books.length > 16);
    for (const book of books) {
      const address = new URL(book.cover_url, base);
      assert.equal(address.host, lan, book.title);
      assert.equal((await viaHost(fake, lan, address.pathname)).status, 200, book.title);
    }
  });
});
