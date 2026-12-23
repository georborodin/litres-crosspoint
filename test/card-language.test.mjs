// The web UI card in Russian and English: which one it speaks, that its
// Russian says what its English does, and that no text ships in one language
// only. See docs/development.md, "The card's text".
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { PLUGIN_CLIENT_ID } from '../dev/fake-litres/routes/oauth.mjs';
import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import { NOT_STARTED, PDF_BOOK, READING, TEXT_BOOK, TEXT_BOOK_TYPES, readingState } from '../dev/fake-litres/state.mjs';
import { cardTexts, formsOf, strayTexts, tableFaults } from './harness/card-text.mjs';
import { loadPlugin } from './harness/sandbox.mjs';
import { createSdCard } from './harness/sdcard.mjs';

const PLUGIN = new URL('../litres.crosspoint-plugin/plugin.js', import.meta.url);
const SOURCE = readFileSync(PLUGIN, 'utf8');
const TEXTS = cardTexts(SOURCE);
const CONFIG_FILE = '/.crosspoint/plugins/litres/config.json';
const SESSION_FILE = '/.crosspoint/litres-session.json';
const SITE_FILE = '/.crosspoint/litres-site.json';
const API = '/foundation/api';
// Every element id the card uses.
const IDS = [...new Set([...SOURCE.matchAll(/["'](litres-[a-z-]+)["']/g)].map((m) => m[1]))];
const RUSSIAN = ['ru-RU', 'en-US'];
const ENGLISH = ['en-US'];
const REFUSED = '/api/plugin-fs 500: SD card write failed';

const decode = (html) => html.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
// What markup says: no tags, one space for each run of white space but the
// no-break ones, and a field's placeholder in its place.
const visible = (html) => decode(html.replace(/<input [^>]*placeholder="([^"]*)"[^>]*>/g, ' $1 ').replace(/<[^>]+>/g, ' '))
  .replace(/[ \n]+/g, ' ').replace(/ ([.,])/g, '$1').trim();

// Runs `fn` with the card, rendered in a browser that prefers `languages`,
// against a fake. It is signed in when `sid(fake)` gives a session. `prepare`
// runs before the card renders. `answers` maps the end of an address to what
// the device's relay answers for it, in place of the fake. The device refuses
// writes to the paths in `card.refused`, and reads of those in
// `card.unreadable`. The card's timers run 100 times faster.
async function withCard(languages, fn, {
  sid, site = 'www.litres.ru', prepare, answers = {}, unreadable = [], hash = '', fakeOptions = { generatedBooks: 0 },
} = {}) {
  const fake = createFakeLitres(fakeOptions);
  await fake.listen(0);
  const container = { innerHTML: '', isConnected: true };
  try {
    const sd = createSdCard();
    sd.write(CONFIG_FILE, JSON.stringify({ api: fake.baseUrl, client_id: PLUGIN_CLIENT_ID, site }));
    if (sid) sd.write(SESSION_FILE, JSON.stringify({ sid: sid(fake) }));
    if (prepare) await prepare(fake, sd);
    const plugin = await loadPlugin(PLUGIN, {
      ids: IDS, device: { sd }, hash, languages, globals: { setTimeout: (f, ms, ...args) => setTimeout(f, ms / 100, ...args) },
    });
    const { relay, writeFile } = plugin.api;
    const refused = new Set();
    const cannotRead = new Set(unreadable);
    const device = [];
    plugin.api.relay = async (method, url, ...rest) => {
      const end = Object.keys(answers).find((e) => url.split('?')[0].endsWith(e));
      if (!end) return relay(method, url, ...rest);
      return { headers: [], ...answers[end] };
    };
    plugin.api.writeFile = async (path, data) => {
      device.push('write ' + path);
      if (refused.has(path)) throw new Error(REFUSED);
      return writeFile(path, data);
    };
    const deviceFetch = plugin.context.fetch;
    plugin.context.fetch = async (input, options) => {
      device.push(((options && options.method) || 'GET') + ' ' + input);
      const url = new URL(String(input), 'http://crosspoint.local');
      if (url.pathname === '/download' && cannotRead.has(url.searchParams.get('path'))) return new Response('device error', { status: 500 });
      return deviceFetch(input, options);
    };
    const el = (id) => plugin.document.elements[id];
    const says = (id) => visible(el(id).innerHTML || el(id).textContent);
    await plugin.render(container);
    await fn({ fake, sd, plugin, container, device, refused, unreadable: cannotRead, el, says });
  } finally {
    container.isConnected = false;
    await fake.close();
  }
}

const signedIn = (fake) => fake.seededSession;

async function waitFor(check, what) {
  for (let tries = 0; tries < 1500; tries++) {
    const value = check();
    if (value) return value;
    await sleep(2);
  }
  return assert.fail('timed out waiting for ' + what);
}

// Presses a button on a book's row, as the browser hands it to the list.
function press(card, action, book) {
  assert.ok(card.el('litres-books-list').innerHTML.includes(`data-action="${action}" data-id="${book.id}"`), `no ${action} button`);
  const button = { getAttribute: (name) => ({ 'data-action': action, 'data-id': String(book.id) })[name] };
  return card.el('litres-books-list').onclick({ target: { closest: () => button } });
}

function search(card, text) {
  card.el('litres-books-search').value = text;
  card.el('litres-books-search').oninput();
}

function choose(card, id, value) {
  card.el(id).value = value;
  return card.el(id).onchange();
}

const isText = (book) => TEXT_BOOK_TYPES.includes(book.art_type);
const sendable = (fake) => fake.state.library.find((b) => b.art_type === TEXT_BOOK && !b.is_drm && b.release_file_id !== null &&
  b.my_art_status === 1 && b.series?.length && b.persons.length && readingState(fake.state, b).state === READING);

// --- Which language -------------------------------------------------------------

test('the card speaks the first of the browser\'s languages that is Russian or English, and English without either', async () => {
  // Safari lists only the first: ['kk'] for a user who prefers Kazakh, then Russian.
  const cases = [
    [['ru-RU', 'en-US'], 'ru'], [['en-GB', 'ru-RU'], 'en'], [['kk-KZ', 'ru', 'en'], 'ru'], [['pl-PL'], 'en'],
    [['ru'], 'ru'], [['kk'], 'en'], [['RU'], 'ru'], [['rue', 'enm'], 'en'], [[], 'en'],
  ];
  const requests = [];
  for (const [languages, language] of cases) {
    await withCard(languages, async (card) => {
      assert.equal(card.says('litres-account'), `${TEXTS[language].notSignedIn} ${TEXTS[language].signIn}`, languages.join());
      // The page names no language, so the Russian card names its own.
      assert.equal(card.container.lang, language === 'ru' ? 'ru' : undefined, languages.join());
      // Nobody is asked for a language, on a reader and a site in another one.
      assert.deepEqual(card.fake.requests, []);
      requests.push(card.device.join());
    }, { site: 'litres.com' });
  }
  assert.deepEqual([...new Set(requests)], [[CONFIG_FILE, SITE_FILE, SESSION_FILE]
    .map((path) => 'GET /download?path=' + encodeURIComponent(path)).join()]);
});

// --- Numbers --------------------------------------------------------------------

// Leaves the fake's user `n` text books, all on the Not started shelf, `found`
// of them with "Искомая" in the title.
const ownBooks = (n, found = 0) => (fake) => {
  const books = fake.state.library.filter((b) => isText(b) && readingState(fake.state, b).state === NOT_STARTED).slice(0, n);
  assert.equal(books.length, n, 'the fake has enough books');
  books.forEach((book, i) => { book.title = i < found ? `Искомая ${i}` : `Другая ${i}`; });
  fake.state.library.splice(0, Infinity, ...books);
};

test('in Russian, a count of books takes the form its number asks for', async () => {
  const counts = [[1, '1 книга.'], [3, '3 книги.'], [12, '12 книг.'], [21, '21 книга.'], [141, '141 книга.']];
  for (const [n, says] of counts) {
    await withCard(RUSSIAN, async (card) => {
      await card.el('litres-books-load').onclick();
      assert.equal(card.says('litres-books-count'), says);
      choose(card, 'litres-books-shelf', 'finished');
      assert.equal(card.says('litres-books-count'), 'На этой полке нет книг.');
    }, { sid: signedIn, prepare: ownBooks(n), fakeOptions: { generatedBooks: 400 } });
  }
  await withCard(RUSSIAN, async (card) => {
    await card.el('litres-books-load').onclick();
    assert.equal(card.says('litres-library'), 'Ваши книги В вашей библиотеке на Литрес пока нет текстовых книг. Обновить');
  }, { sid: signedIn, prepare: ownBooks(0) });
});

test('in Russian, a search says how many books it found of how many', async () => {
  for (const [n, found, says] of [[1, 1, 'Найдено: 1 из 1 книги.'], [3, 1, 'Найдено: 1 из 3 книг.'], [12, 3, 'Найдено: 3 из 12 книг.'],
    [21, 2, 'Найдено: 2 из 21 книги.']]) {
    await withCard(RUSSIAN, async (card) => {
      await card.el('litres-books-load').onclick();
      search(card, 'искомая');
      assert.equal(card.says('litres-books-count'), says);
      search(card, 'нет такой');
      assert.equal(card.says('litres-books-count'), 'Ничего не найдено.');
    }, { sid: signedIn, prepare: ownBooks(n, found), fakeOptions: { generatedBooks: 100 } });
  }
});

test('a file\'s size has a comma and КБ or МБ in Russian, and a point and KB or MB in English', async () => {
  const sizes = [[1, 'Файл EPUB: 1\u00a0КБ', 'EPUB file: 1 KB'], [300 * 1024, 'Файл EPUB: 300\u00a0КБ', 'EPUB file: 300 KB'],
    [1572864, 'Файл EPUB: 1,5\u00a0МБ', 'EPUB file: 1.5 MB']];
  for (const [languages, column] of [[RUSSIAN, 1], [ENGLISH, 2]]) {
    for (const row of sizes) {
      await withCard(languages, async (card) => {
        const book = sendable(card.fake);
        await card.el('litres-books-load').onclick();
        const { fetchToSd } = card.plugin.api;
        card.plugin.api.fetchToSd = async (url, dest, headers) => {
          const result = await fetchToSd(url, dest, headers);
          if (url.endsWith('/files/grouped')) {
            card.sd.write(dest, JSON.stringify({ payload: { data: [{ file_type: 'text', files: [{ extension: 'epub', size: row[0] }] }] } }));
          }
          return result;
        };
        await press(card, 'details', book);
        assert.ok(card.el('litres-books-list').innerHTML.includes(`<p>${row[column]}</p>`), row[column]);
      }, { sid: signedIn });
    }
  }
});

test('in Russian, progress keeps its number and percent sign on one line, and a finished book has no percent', async () => {
  await withCard(RUSSIAN, async (card) => {
    const book = sendable(card.fake);
    await card.el('litres-books-load').onclick();
    search(card, book.title);
    assert.match(card.says('litres-books-list'), /Прочитано 43\u00a0%/);
    search(card, '');
    choose(card, 'litres-books-shelf', 'finished');
    assert.match(card.says('litres-books-list'), /Прочитана/);
    assert.doesNotMatch(card.says('litres-books-list'), /Прочитано/);
  }, { sid: signedIn, prepare: (fake) => { sendable(fake).read_percent = 43.7; } });
});

// --- The whole card ---------------------------------------------------------------

// Goes through the card as a user does: signs in, loads the library, searches
// it, opens a book's details, sends the book, asks to send it again, changes
// the site, and signs out. `look(step, text, card)` gets what the card says on
// the way. Resolves to what the fake got, and the SD card's files, with
// nothing in them that differs from run to run.
async function journey(languages, look = () => {}) {
  let result;
  await withCard(languages, async (card) => {
    const { fake, el, says } = card;
    fake.details.annotations.set(sendable(fake).id, '<p>Аннотация книги.</p>');
    const everything = () => visible(card.container.innerHTML) + ' ' +
      ['litres-account', 'litres-library', 'litres-site-msg', 'litres-address', 'litres-settings-msg', 'litres-books-count', 'litres-books-list']
        .map(says).join(' ');
    const see = (step) => look(step, everything(), card);
    see('signed out');
    const signingIn = el('litres-signin').onclick();
    see('asking for a code');
    const { userCode } = await waitFor(() => fake.oauth.pending()[0], 'a sign-in code');
    await waitFor(() => says('litres-account').includes(userCode), 'the code on the card');
    see('the code');
    fake.oauth.approve(userCode);
    await signingIn;
    const sid = JSON.parse(card.sd.readText(SESSION_FILE)).sid;
    see('signed in');
    const loading = el('litres-books-load').onclick();
    see('loading');
    await loading;
    see('the library');
    const book = sendable(fake);
    search(card, book.title);
    see('a search');
    const opening = press(card, 'details', book);
    see('loading details');
    await opening;
    see('details');
    const sending = press(card, 'send', book);
    see('sending');
    await sending;
    see('sent');
    press(card, 'send', book);
    see('asking to send again');
    press(card, 'cancel', book);
    await choose(card, 'litres-site', 'litres.pl');
    see('another site');
    await el('litres-signout').onclick();
    see('signed out again');
    const same = (text) => text.replaceAll(new URL(fake.baseUrl).host, 'HOST').replaceAll(sid, 'SID')
      .replace(/\/files\/[0-9a-f]{32}/g, '/files/LINK');
    result = {
      // Without polls, whose number depends on timing.
      requests: fake.requests.filter((r) => !r.path.endsWith('/oauth/token')).map((r) => same(JSON.stringify([r.method, r.path, r.search, r.headers]))),
      files: Object.fromEntries([...card.sd.files].map(([path, data]) => [path, same(data.toString('latin1'))])),
    };
  }, { hash: '#litres-dev' });
  return result;
}

test('in Russian, every text on the way from signing in to signing out is in Russian, with books as Litres gives them', async () => {
  const seen = {};
  await journey(RUSSIAN, (step, text, card) => {
    seen[step] = text;
    // What stays as it is: what Litres gives, addresses, and a few names.
    const { user, library } = card.fake.state;
    const given = library.flatMap((b) => [b.title, ...b.persons.map((p) => p.full_name), ...(b.series || []).map((s) => s.name)]);
    let rest = text;
    for (const known of [...given, user.profile.first_name, ...card.fake.oauth.pending().map((p) => p.userCode)]
      .filter(Boolean).sort((a, b) => b.length - a.length)) rest = rest.replaceAll(known, ' ');
    const code = /подтвердите код (\S+)\./.exec(rest);
    if (code) rest = rest.replace(code[1], ' ');
    rest = rest.replace(/Жанры: .* Год написания/, ' ');
    rest = rest.replace(/https?:\/\/[^\s,]*/g, ' ').replace(/\blitres(-tr)?\.(ru|com|pl|az|uz)\b/g, ' ').replace(/\b(Litres|EPUB|DRM|API)\b/g, ' ');
    assert.doesNotMatch(rest, /[A-Za-z]{2,}/, step);
    assert.match(rest, /[а-яё]/i, step);
  });
  const says = {
    'signed out': ['Вход на Литрес не выполнен.', 'Войти', 'Сайт Литрес', 'Адрес API', 'Вернуть стандартный'],
    'asking for a code': ['Запрос кода для входа...'],
    'the code': ['Откройте http', 'и подтвердите код', 'После подтверждения карточка сама выполнит вход.', 'Отмена'],
    'signed in': ['Вы вошли как ', 'Выйти', 'Ваши книги', 'Показать мои книги'],
    loading: ['Загрузка книг...'],
    'the library': ['Поиск по названию или автору', 'Полка: Все (', 'Читаю сейчас (', 'Не начатые (', 'Прочитанные (',
      'Сортировка: Недавно полученные Недавно читали Название Автор', 'Подробнее', 'Отправить', 'Обновить'],
    'a search': ['Найдено: '],
    'loading details': ['Загрузка сведений...', 'Скрыть'],
    details: ['Жанры: ', 'Год написания: ', 'Файл EPUB: '],
    sending: ['Отправка на ридер...'],
    sent: ['На ридере.'],
    'asking to send again': ['Уже на ридере. Повторная отправка израсходует ещё одно скачивание.', 'Отправить снова', 'Отмена'],
    'another site': ['Книги, которые уже есть на ридере, сохраняют имена, данные на litres.ru.'],
    'signed out again': ['Вы вышли из аккаунта.', 'Войти'],
  };
  for (const [step, texts] of Object.entries(says)) for (const text of texts) assert.ok(seen[step].includes(text), `${step}: ${text}\n${seen[step]}`);
  assert.doesNotMatch(seen['signed out again'], /на этом ридере/);
});

test('in Russian, a row gives its book\'s title, author and series as Litres does', async () => {
  await withCard(RUSSIAN, async (card) => {
    const book = sendable(card.fake);
    await card.el('litres-books-load').onclick();
    search(card, book.title);
    const row = card.says('litres-books-list');
    assert.ok(row.includes(`${book.title} — ${book.persons[0].full_name}`), row);
    assert.ok(row.includes(`${book.series[0].name}, книга 7`), row);
  }, {
    sid: signedIn,
    prepare: (fake) => {
      const book = sendable(fake);
      Object.assign(book, { title: 'War & Peace', persons: [{ ...book.persons[0], full_name: 'Leo Tolstoy' }] });
      Object.assign(book.series[0], { name: 'Great Novels', art_order: 7 });
    },
  });
});

test('in Russian, a book the card can\'t send says why, and one without a title says that', async () => {
  const reasons = ['Недоступна в EPUB', 'Защищена DRM', 'Файла пока нет', 'Не ваша книга'];
  const changes = [{ art_type: PDF_BOOK }, { is_drm: true }, { release_file_id: null }, { my_art_status: 2 }];
  await withCard(RUSSIAN, async (card) => {
    await card.el('litres-books-load').onclick();
    const rows = card.el('litres-books-list').innerHTML.split('<div data-book="').slice(1).map((row) => visible('<' + row));
    reasons.forEach((reason, i) => assert.equal(rows[i], `Без названия ${reason} Подробнее`));
    assert.match(rows[4], /^Другая 4 .*Отправить Подробнее$/);
  }, {
    sid: signedIn,
    prepare: (fake) => {
      ownBooks(5)(fake);
      changes.forEach((change, i) => Object.assign(fake.state.library[i], { title: '', persons: [], series: [], read_percent: 0 }, change));
    },
  });
});

test('the same steps send the same requests and leave the same files in both languages', async () => {
  const [russian, english] = [await journey(RUSSIAN), await journey(ENGLISH)];
  assert.ok(russian.requests.length > 8);
  assert.deepEqual(russian.requests, english.requests);
  assert.deepEqual(russian.files, english.files);
});

// --- Values ------------------------------------------------------------------------

test('a name, a title and an address with markup, braces and dollar signs show as they are', async () => {
  const odd = '<b>&{n}{site}$&$1</b>';
  for (const [languages, language] of [[RUSSIAN, 'ru'], [ENGLISH, 'en']]) {
    const filled = (key, values) => TEXTS[language][key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
    await withCard(languages, async (card) => {
      assert.ok(card.says('litres-account').startsWith(filled('signedInAs', { name: odd })), card.says('litres-account'));
      await card.el('litres-books-load').onclick();
      search(card, odd);
      const book = sendable(card.fake);
      assert.ok(card.says('litres-books-list').startsWith(`${odd} — ${odd} ${filled('seriesBook', { series: odd, n: 2 })}`), card.says('litres-books-list'));
      const { fetchToSd } = card.plugin.api;
      card.plugin.api.fetchToSd = async (url, dest, headers) => {
        await fetchToSd(url, dest, headers);
        if (url.endsWith('/arts/' + book.id)) card.sd.write(dest, JSON.stringify({ payload: { data: { genres: [{ name: odd }] } } }));
      };
      await press(card, 'details', book);
      assert.ok(card.says('litres-books-list').includes(filled('genres', { genres: odd })), card.says('litres-books-list'));
      assert.doesNotMatch(card.el('litres-account').innerHTML + card.el('litres-books-list').innerHTML, /<b>/);
      card.plugin.api.writeFile = async () => { throw new Error(odd); };
      await choose(card, 'litres-site', 'litres.com');
      assert.equal(card.el('litres-site-msg').textContent, filled('siteNotSaved', { error: odd }));
    }, {
      sid: signedIn,
      prepare: (fake) => {
        fake.state.user.profile.first_name = odd;
        const book = sendable(fake);
        Object.assign(book, { title: odd, persons: [{ ...book.persons[0], full_name: odd }] });
        Object.assign(book.series[0], { name: odd, art_order: 2 });
      },
    });
    // An address, in the notice of a test server and in the link to approve.
    const api = 'http://127.0.0.1:9/{n}$&';
    await withCard(languages, async (card) => {
      assert.ok(card.says('litres-address').startsWith(filled('testServer', { address: api })), card.says('litres-address'));
    }, { prepare: (fake, sd) => sd.write(CONFIG_FILE, JSON.stringify({ api, client_id: '7' })) });
    const data = { device_code: 'x', user_code: '{link}$&', verification_uri_complete: 'https://example.com/{code}$&?a=1&b=2' };
    await withCard(languages, async (card) => {
      const signingIn = card.el('litres-signin').onclick();
      await waitFor(() => /litres-cancel/.test(card.el('litres-account').innerHTML), 'the code');
      assert.ok(card.says('litres-account').replace(/ (?=,)/g, '')
        .startsWith(filled('approveLink', { link: data.verification_uri_complete, code: data.user_code })), card.says('litres-account'));
      card.el('litres-cancel').onclick();
      await signingIn;
    }, { answers: { '/oauth/authorize-device': { status: 200, body: JSON.stringify({ payload: { data } }) } } });
  }
});

test('a user without a name is signed in as "your Litres account"', async () => {
  for (const [languages, says] of [[ENGLISH, 'Signed in as your Litres account. Sign out'], [RUSSIAN, 'Вы вошли в аккаунт Литрес. Выйти']]) {
    await withCard(languages, async (card) => assert.equal(card.says('litres-account'), says),
      { sid: signedIn, answers: { '/users/me': { status: 200, body: '{"payload":{"data":{"id":1}}}' } } });
  }
});

// --- Errors ------------------------------------------------------------------------

const REFUSAL = JSON.stringify({ status: 500, error: { type: 'SecretType', code: 'SECRET_CODE', title: 'Secret title', detail: 'Secret detail' } });

test('in Russian, a refused sign-in and a refused file link keep the HTTP status, and nothing of Litres\' own error', async () => {
  await withCard(RUSSIAN, async (card) => {
    await card.el('litres-signin').onclick();
    assert.equal(card.says('litres-account'), 'Не удалось войти: Литрес отклонил запрос (HTTP 500). Вход на Литрес не выполнен. Войти');
  }, { answers: { '/oauth/authorize-device': { status: 500, body: REFUSAL } } });
  await withCard(RUSSIAN, async (card) => {
    const book = sendable(card.fake);
    await card.el('litres-books-load').onclick();
    search(card, book.title);
    await press(card, 'send', book);
    const row = card.says('litres-books-list');
    assert.ok(row.includes('Не удалось отправить: Литрес отказал в загрузке (HTTP 500).'), row);
    assert.doesNotMatch(row, /secret/i);
  }, { sid: signedIn, answers: { '/link': { status: 500, body: REFUSAL } } });
});

test('in Russian, a site or an address the device refuses to save ends with the device\'s own words', async () => {
  await withCard(RUSSIAN, async (card) => {
    card.refused.add(SITE_FILE);
    await choose(card, 'litres-site', 'litres.com');
    assert.equal(card.el('litres-site-msg').textContent, 'Не удалось сохранить сайт Литрес: ' + REFUSED);
    card.refused.add(CONFIG_FILE);
    card.el('litres-api').value = 'http://127.0.0.1:9/api';
    await card.el('litres-save').onclick();
    assert.equal(card.el('litres-settings-msg').textContent, 'Не удалось сохранить адрес: ' + REFUSED);
  }, { hash: '#litres-dev' });
});

// --- The session -------------------------------------------------------------------

const NOTHING_ENDED = { status: 500, body: REFUSAL };

test('a sign-out Litres doesn\'t confirm says only that this reader is signed out', async () => {
  for (const [languages, says] of [[ENGLISH, 'Signed out on this reader. Not signed in to Litres. Sign in'],
    [RUSSIAN, 'Вы вышли из аккаунта на этом ридере. Вход на Литрес не выполнен. Войти']]) {
    // Litres answers with an error, and Litres can't be reached.
    for (const [answers, unplug] of [[{ '/auth/logout': NOTHING_ENDED }, false], [{}, true]]) {
      await withCard(languages, async (card) => {
        if (unplug) await card.fake.close();
        await card.el('litres-signout').onclick();
        assert.equal(card.says('litres-account'), says);
        assert.equal(card.sd.readText(SESSION_FILE), '{}');
      }, { sid: signedIn, answers });
    }
  }
});

test('a session that can\'t be read, saved or removed gets a short message, in either language', async () => {
  for (const [languages, unread, unsaved, kept] of [
    [ENGLISH, 'Your Litres session could not be found. Try again',
      'Signed in, but the session could not be saved. Not signed in to Litres. Start again',
      'Sign-out failed: the session could not be removed. Try again'],
    [RUSSIAN, 'Сеанс Литрес не найден. Повторить',
      'Вход выполнен, но сохранить сеанс не удалось. Вход на Литрес не выполнен. Начать снова',
      'Не удалось выйти: сеанс не удалён. Повторить'],
  ]) {
    await withCard(languages, async (card) => {
      assert.equal(card.says('litres-account'), unread);
      // Try again reads it.
      card.unreadable.clear();
      await card.el('litres-retry').onclick();
      card.refused.add(SESSION_FILE);
      await card.el('litres-signout').onclick();
      assert.equal(card.says('litres-account'), kept);
      card.refused.clear();
      await card.el('litres-signout').onclick();
      assert.equal(card.sd.readText(SESSION_FILE), '{}');
      // And a session that can't be saved after signing in.
      card.refused.add(SESSION_FILE);
      const signingIn = card.el('litres-signin').onclick();
      card.fake.oauth.approve((await waitFor(() => card.fake.oauth.pending()[0], 'a sign-in code')).userCode);
      await signingIn;
      assert.equal(card.says('litres-account'), unsaved);
    }, { sid: signedIn, unreadable: [SESSION_FILE] });
  }
});

test('no text says how long a session lasts, or that it is on the SD card', () => {
  for (const [language, texts] of Object.entries(TEXTS)) {
    for (const [key, entry] of Object.entries(texts)) {
      for (const text of formsOf(entry)) {
        assert.doesNotMatch(text, /\ba year\b|\bsooner\b|stay active|до года|Раньше|действующ/, `${language} ${key}`);
        if (/session|сеанс/i.test(text)) assert.doesNotMatch(text, /SD card|карт[аеуы] памяти/, `${language} ${key}`);
      }
    }
  }
});

// --- The table ---------------------------------------------------------------------

test('every text is in both languages, and no text is outside the table', () => {
  assert.equal(Object.keys(TEXTS.en).length, 103);
  assert.deepEqual(tableFaults(SOURCE), []);
  assert.deepEqual(strayTexts(SOURCE), []);
});

test('a text in one language, a lost value, a missing form, markup, English left in Russian and an unused key are each caught', () => {
  const faultsOf = (from, to) => {
    assert.equal(SOURCE.split(from).length, 2, `plugin.js has one ${from}`);
    return tableFaults(SOURCE.replace(from, () => to));
  };
  assert.deepEqual(faultsOf("      save: 'Сохранить',\n", ''), ['save: no ru text']);
  assert.deepEqual(faultsOf("      save: 'Save',\n", ''), ['save: no en text']);
  assert.deepEqual(faultsOf('отклонил запрос (HTTP {status})', 'отклонил запрос'), ['signInRefused: other values in ru']);
  assert.deepEqual(faultsOf('Вы вошли как {name}.', 'Вы вошли как {user}.'), ['signedInAs: other values in ru']);
  assert.deepEqual(faultsOf("        many: '{n} книг.',\n", ''), ['count: no ru form "many"']);
  assert.deepEqual(faultsOf("many: '{n} книг.'", "many: 'много книг.'"), ['count: other values in ru']);
  assert.deepEqual(faultsOf("showMore: 'Показать ещё'", "showMore: '<b>Показать ещё</b>'"), ['showMore: markup in ru']);
  assert.deepEqual(faultsOf("showMore: 'Показать ещё'", "showMore: 'Show more'"), ['showMore: not in Russian']);
  assert.deepEqual(faultsOf("el('litres-books-status').textContent = t('loadingRead');", ''), ['loadingRead: not used']);
  assert.deepEqual(faultsOf("t('loadingRead')", "t('loadingRaed')"), ['loadingRead: not used', 'loadingRaed: not in the table']);
});

test('a text written past the table is caught, wherever it is', () => {
  const straysOf = (from, to) => {
    assert.equal(SOURCE.split(from).length, 2, `plugin.js has one ${from}`);
    return strayTexts(SOURCE.replace(from, () => to));
  };
  assert.deepEqual(straysOf("' + t('save') + '", 'Save'), ['Save']);
  assert.deepEqual(straysOf("t('waiting')", "'Waiting to send...'"), ['Waiting to send...']);
  assert.deepEqual(straysOf("t('hideDetails')", "'Hide'"), ['Hide']);
  assert.deepEqual(straysOf("' + t('searchHint') + '", 'Search'), ['Search']);
  assert.deepEqual(straysOf("' + t('showMore') + '", 'Ещё'), ['Ещё']);
});

// --- On a phone ----------------------------------------------------------------------

// CrossPoint's stylesheet makes only a plugin's `text` fields as wide as the card. Another
// kind keeps its own width and pushes the card past a phone's screen.
test('a field to type in is as wide as the card, and no wider', () => {
  const fields = SOURCE.match(/<input [^>]*type="(?!checkbox|radio)[^>]*/g);
  assert.equal(fields.length, 2);
  for (const field of fields) {
    assert.match(field, /style="width:100%;max-width:\d+em"/);
    assert.doesNotMatch(field, / size=/);
  }
});
