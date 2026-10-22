import assert from 'node:assert/strict';
import test from 'node:test';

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

async function get(url, sid) {
  const res = await fetch(url, { headers: sid ? { 'Session-Id': sid } : {} });
  const text = await res.text();
  return { status: res.status, text, body: text ? JSON.parse(text) : undefined };
}

// The four "my books" lists, by their path under /users/me/arts.
const LISTS = ['', '/in-progress', '/finished', '/archive'];
const list = (fake, path, query, sid = fake.seededSession) => get(fake.baseUrl + '/users/me/arts' + path + query, sid);
// Paging links are relative to /foundation, like production's.
const follow = (fake, link) => get(fake.baseUrl.replace(/\/api$/, '') + link, fake.seededSession);
const ids = (res) => res.body.payload.data.map((b) => b.id);

// The reader's request for a page of a list (litres/device.json): 16 books a
// page, and one more, which tells whether the next page exists.
const readerPage = (page) => `?art_groups=1&page=${page}&page_size=16&limit=17`;

// A list's text books in its order, by following next_page from a first page
// of `limit` books by cursor.
async function cursorWalk(fake, path, limit) {
  let res = await list(fake, path, `?art_groups=1&limit=${limit}`);
  const all = ids(res);
  while (res.body.payload.pagination.next_page) {
    res = await follow(fake, res.body.payload.pagination.next_page);
    all.push(...ids(res));
  }
  return all;
}

const VALIDATION = { type: 'ParamValidationError', title: 'Validation error because of request parameters' };
const GENERIC_DETAIL = 'Received a validation error while interpreting request parameters. See error_descriptions for details';

test('each list pages by page number in its own order, each page starting right after the last', async () => {
  await withFake(async (fake) => {
    for (const path of LISTS) {
      const expected = await cursorWalk(fake, path, 2);
      assert.ok(expected.length > 4, path + ': ' + expected.length + ' text books');
      const shown = [];
      for (let page = 1; ; page++) {
        const res = await list(fake, path, `?art_groups=1&page=${page}&page_size=2&limit=3`);
        assert.equal(res.status, 200, path);
        // Three books from the page's first, the third being the next page's first.
        assert.deepEqual(ids(res), expected.slice((page - 1) * 2, (page - 1) * 2 + 3), `${path} page ${page}`);
        const { next_page: next, previous_page: previous } = res.body.payload.pagination;
        assert.equal(previous === null, page === 1, `${path} page ${page}`);
        shown.push(...ids(res).slice(0, 2));
        if (next === null) break;
        assert.match(next, new RegExp(`&page=${page + 1}$`));
      }
      assert.deepEqual(shown, expected, path);
    }
  });
});

test('the reader\'s Recent request gets 17 books, and page 2 starts at the 17th', async () => {
  await withFake(async (fake) => {
    const expected = await cursorWalk(fake, '', 100);
    assert.ok(expected.length > 17 && expected.length <= 32, expected.length + ' text books');

    const first = await list(fake, '', readerPage(1));
    assert.deepEqual(ids(first), expected.slice(0, 17));
    assert.deepEqual(first.body.payload.pagination, {
      next_page: '/api/users/me/arts?art_groups=1&page_size=16&limit=17&page=2',
      previous_page: null,
    });

    const second = await follow(fake, first.body.payload.pagination.next_page);
    assert.deepEqual(ids(second), expected.slice(16));
    assert.deepEqual(second.body.payload.pagination, {
      next_page: null,
      previous_page: '/api/users/me/arts?art_groups=1&page_size=16&limit=17&page=1',
    });
  });
});

test('a list of exactly a page has no next page, and one book more makes a page 2 of one', async () => {
  await withFake(async (fake) => {
    for (const path of LISTS) {
      const count = (await cursorWalk(fake, path, 100)).length;
      const full = await list(fake, path, `?art_groups=1&page=1&page_size=${count}&limit=${count + 1}`);
      assert.equal(ids(full).length, count, path);
      assert.equal(full.body.payload.pagination.next_page, null, path);

      const short = await list(fake, path, `?art_groups=1&page=1&page_size=${count - 1}&limit=${count}`);
      assert.equal(ids(short).length, count, path);
      const second = await follow(fake, short.body.payload.pagination.next_page);
      assert.deepEqual(ids(second), ids(short).slice(-1), path);
      assert.equal(second.body.payload.pagination.next_page, null, path);
    }
  });
});

test('a page past the end answers 200 with no books, no next page, and the page before', async () => {
  await withFake(async (fake) => {
    const res = await list(fake, '', readerPage(3));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.payload, {
      data: [],
      pagination: { next_page: null, previous_page: '/api/users/me/arts?art_groups=1&page_size=16&limit=17&page=2' },
    });
  });
});

test('without limit, a page holds page_size books', async () => {
  await withFake(async (fake) => {
    const res = await list(fake, '', '?art_groups=1&page=2&page_size=5');
    assert.deepEqual(ids(res), (await cursorWalk(fake, '', 100)).slice(5, 10));
  });
});

test('the links keep every other parameter in order, repeats included, with page last', async () => {
  await withFake(async (fake) => {
    const res = await list(fake, '', '?art_groups=1&page=2&art_groups=2&page_size=2');
    assert.deepEqual(res.body.payload.pagination, {
      next_page: '/api/users/me/arts?art_groups=1&art_groups=2&page_size=2&page=3',
      previous_page: '/api/users/me/arts?art_groups=1&art_groups=2&page_size=2&page=1',
    });
  });
});

test('another user gets an empty first page from every list', async () => {
  await withFake(async (fake) => {
    const sid = fake.sessions.issue({ ...fake.state.user, id: 1 });
    for (const path of LISTS) {
      const res = await list(fake, path, readerPage(1), sid);
      assert.equal(res.status, 200, path);
      assert.deepEqual(res.body.payload, { data: [], pagination: { next_page: null, previous_page: null } }, path);
    }
  });
});

test('without page or page_size, the lists still page by cursor', async () => {
  await withFake(async (fake) => {
    const res = await list(fake, '', '?art_groups=1&limit=16');
    assert.equal(ids(res).length, 16);
    assert.match(res.body.payload.pagination.next_page, /&after=/);
    assert.doesNotMatch(res.body.payload.pagination.next_page, /page=/);
  });
});

test('a page parameter that isn\'t a whole number in range gets 422, describing each one', async () => {
  const description = (name, msg, type) => ({ loc: ['query', name], msg, type });
  const cases = [
    ['page=0&page_size=16', [description('page', 'Input should be greater than or equal to 1', 'greater_than_equal')]],
    ['page=abc&page_size=16', [description('page', 'Input should be a valid integer, unable to parse string as an integer', 'int_parsing')]],
    ['page=10001&page_size=16', [description('page', 'Input should be less than or equal to 10000', 'less_than_equal')]],
    ['page=1&page_size=0', [description('page_size', 'Input should be greater than or equal to 1', 'greater_than_equal')]],
    ['page=1&page_size=101', [description('page_size', 'Input should be less than or equal to 100', 'less_than_equal')]],
    ['page=1&page_size=16&limit=0', [description('limit', 'Input should be greater than 0', 'greater_than')]],
    ['page=1&page_size=16&limit=101', [description('limit', 'Input should be less than or equal to 100', 'less_than_equal')]],
    // Every bad one at once, in the order production declares them.
    ['page=0&page_size=0', [
      description('page', 'Input should be greater than or equal to 1', 'greater_than_equal'),
      description('page_size', 'Input should be greater than or equal to 1', 'greater_than_equal'),
    ]],
  ];
  await withFake(async (fake) => {
    for (const [query, descriptions] of cases) {
      const res = await list(fake, '', '?art_groups=1&' + query);
      assert.equal(res.status, 422, query);
      assert.deepEqual(res.body, { status: 422, error: { ...VALIDATION, detail: GENERIC_DETAIL, error_descriptions: descriptions } }, query);
    }
  });
});

test('page parameters that don\'t go together get 422 with production\'s detail', async () => {
  const MIXED = 'Unable to determine pagination type. Use either page pagination params or cursor pagination params, not both';
  const cases = [
    ['page=1&page_size=16&after=MQ', MIXED],
    ['page=1&page_size=16&before=MQ', MIXED],
    ['page=1', 'page and page_size must be passed together'],
    ['page_size=16', 'page and page_size must be passed together'],
    ['page=1&page_size=16&limit=15', 'limit must be greater than or equal to page_size'],
    // A cursor goes first, then the pairing.
    ['page=1&after=MQ', MIXED],
  ];
  await withFake(async (fake) => {
    for (const [query, detail] of cases) {
      const res = await list(fake, '', '?art_groups=1&' + query);
      assert.equal(res.status, 422, query);
      assert.deepEqual(res.body, { status: 422, error: { ...VALIDATION, detail } }, query);
    }
    // An empty cursor counts as none, as in production.
    const empty = await list(fake, '', '?art_groups=1&page=1&page_size=16&after=');
    assert.equal(empty.status, 200);
    assert.equal(ids(empty).length, 16);
  });
});

test('without a valid session, page parameters, even invalid ones, get 403 PermissionMissing', async () => {
  await withFake(async (fake) => {
    for (const path of LISTS) {
      for (const sid of ['', 'feedfacefeedfacefeedfacefeedface']) {
        for (const query of [readerPage(1), '?art_groups=1&page=0&page_size=16']) {
          const res = await list(fake, path, query, sid);
          assert.equal(res.status, 403, path + query);
          assert.equal(res.body.error.type, 'PermissionMissing', path + query);
        }
      }
    }
  });
});
