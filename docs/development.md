# Development

Everything here runs on any supported Node release, with no packages to install.

```bash
npm test
```

runs every test under `test/`. The tests run offline: they start the fake Litres API
in-process and never contact Litres.

## Fake Litres API

`dev/fake-litres/` is a small stand-in for the parts of the Litres API the plugin uses.
It serves the same paths as production under `/foundation/api`, uses the same response
envelope (`status`, `payload`, `error`) and the same error format, identifies the user
from the `Session-Id` header, and the Litres site from the `Client-Host` header. Everything
it serves is invented test data.

### The seeded library

The seeded user owns 24 text books and 4 audiobooks: public-domain Russian classics with
invented details. Each book has a reading state drawn from the seed: not started, being
read, finished, or archived. A book is in one state at a time, so an archived book is
neither being read nor finished. A book being read or finished has a last-read time, and an
archived one the time it was archived. Six text books are being read, six are finished
and five are archived, and each state also holds an audiobook. That leaves 19 text books
out of the archive, more than the reader's 16 a page, so Recent has a second page.

Each book's record shows its reading state in the fields production uses: `read_percent`
is how far the user has read, 1–99 while they read it, 100 once they finished it, and 0
otherwise; `read_at` is when they last read it, or null; and `is_finished` is true once
they finished it. The most recently finished text book gives less than 100, as a book
marked finished before its end. `purchased_at` is when the book was acquired, and
`interacted_at` when it was archived, or acquired if it isn't.

The four "my books" lists serve them, each in its own order:

| Request | Books |
|---|---|
| `GET /users/me/arts` | all but the archived ones, most recently acquired first |
| `GET /users/me/arts/in-progress` | being read, most recently read first |
| `GET /users/me/arts/finished` | finished, most recently read first |
| `GET /users/me/arts/archive` | archived, most recently archived first |

Each list takes `art_groups` (`1` for text books, `2` for audiobooks), `limit` (10 by
default, at most 100), and the `after` or `before` cursor from its paging links, which are
relative to `/foundation` as in production's. As in production, text books include PDF
books (`art_type` 4) and EPUB books (`art_type` 24) besides Litres' own format (0).
Without a valid session it answers 403 `PermissionMissing`. Any other user owns no books.

Each list also pages by page number, as production does for clients that can't follow
paging links, such as the reader. `page` (from 1, at most 10 000) and `page_size` (1–100)
go together, and select this mode. Page N holds the list's books from position
(N−1)·`page_size`, `limit` of them, where `limit` defaults to `page_size` and can't be less.
So the reader's `page=N&page_size=16&limit=17` gets 17 books whenever the list goes on past
page N, and page N+1 starts at the 17th. `next_page` and `previous_page` are the request
with `page` set to N+1 and N−1 and moved to the end; `next_page` is null on the last page,
and `previous_page` on the first. A page past the end has no books. As in production, a
bad `page`, `page_size` or `limit` gets 422 `ParamValidationError` with an
`error_descriptions` entry for each, and then, with only a `detail`: page parameters with
a cursor, one of `page` and `page_size` without the other, and `limit` below `page_size`.
Unlike production, a cursor request clamps `limit` to 1–100 instead of refusing it.

Each list also takes `art_types`, as production does: art type numbers, one parameter per
value, such as the reader's `art_types=0&art_types=24` for books in Litres' own format and
EPUB books. A list then keeps the books whose `art_type` is one of the values and that
`art_groups` keeps too, so `art_groups=1&art_types=4` gives PDF books and
`art_groups=2&art_types=0` nothing. Without `art_types`, a list answers as before. The
filter applies before either paging mode cuts a page, so pages stay full, and the paging
links keep every value. A value that isn't one of production's art types (0, 1, 4, 10, 11,
12, 16, 17, 18, 19, 22, 23, 24, 25, 26, 27 and 28), such as `maybe` or `2`, gets 422
`ParamValidationError` with an `error_descriptions` entry for each, at
`["query", "art_types", "<index>"]`, the index counting the `art_types` values from 0. As
in production, the page-number parameters are read first: their own errors come before
these in the same 422, and their rules between parameters answer before `art_types` is
read. The fake's books have only types 0, 1, 4 and 24.

Tests and LAN mode can add generated books to the seeded library: `generatedBooks` in
tests, `--generated-books <n>` in LAN mode. They are invented volumes by the seeded
authors, such as "Collected Works, Volume 3" or "Собрание сочинений. Том 2", drawn from
the seed. They come after the seeded books in every list: they were acquired before the
oldest seeded book, the archived ones were archived before every seeded archived book, and
none is being read or finished. So each list starts with the books it holds without them.

The first four are the kinds the plugin's web UI card can't send, then four it can:

| Book | Item fields |
|---|---|
| a PDF book | `art_type: 4` |
| a DRM-protected book | `is_drm: true` |
| a book without a file, like a pre-order | `release_file_id: null` |
| a book not marked as the user's own | `my_art_status: 0` |
| an EPUB book | `art_type: 24` |
| a book without a cover | `cover_url`, `cover_ratio`, `cover_width` and `cover_height` null |
| a book whose cover the fake doesn't serve | its `cover_url` gets 404, in every size |
| a book in a series without numbers | `series[0].art_order: null` |

The four the card can't send are all in "my books", the card's library. The rest are mostly
text books in Litres' own format, with about a tenth audiobooks and a tenth archived.
Archived ones have English titles. With 250 generated books, "my books" holds 231 text
books, three pages of 100, and the archive 22.

### Book files

`GET /arts/files/{file id}/link?extension=epub`, for the `release_file_id` of one of the
seeded user's books, answers with a link to the book's file under `payload.data.link`.
As in production, each link counts one download of the book for the user. Without a valid
session, for a book the user doesn't own, and once the book has used up its downloads, the
request gets 401 `Unauthorized` and no link. An unknown file id gets 404
`ResourceNotFoundByID`, with or without a session. The fake has no download limit unless
a test sets one.

The link is `http://<the request's Host>/files/<token>`, outside `/foundation/api`. It
needs no session, and serves a small EPUB of the book with its title, its author and one
invented sentence. The same book always gives the same bytes. A link requested without
`extension=epub` serves 404, since the fake has no other format.

`GET /arts/{id}` answers with a book's details under `payload.data`: its record from the
lists, plus the keys only the details have, in production's shapes. Among them are an
invented annotation of two `<p>` paragraphs in `html_annotation`, and one to three invented
genres in `genres`. `GET /arts/{id}/files/grouped` lists the book's files in groups, each
file with its `size` in bytes, as production groups them:

| Book | Groups |
|---|---|
| in Litres' own format | `unknown`: conversions, the EPUB among them with `extension` `epub` |
| an EPUB book | `epub_book`: the EPUB, with `extension` null; `introductory_fragment_epub`: its free fragment |
| a PDF book | `pdf_book` and `introductory_fragment_pdf` |
| an audiobook | `standard_quality_mp3` and `introductory_fragment_mp3` |
| without a file | none |

The EPUB's size is that of the file a link serves for the book. Neither request needs a
session or counts a download, and an unknown id gets 404 `ResourceNotFoundByID` on both.

### Covers

Each book's `cover_url` is a path, `/pub/c/cover/{id}.jpg`, as in production, where Litres'
cover host serves it. The fake serves it on its own origin, with no session, and so each
size of it the cover host serves, such as `/pub/c/cover_100/{id}.webp`. Every cover is an
SVG of the book's title and author on a colour drawn from its id, the same each time,
whatever the extension. A book the fake doesn't have, a size the cover host doesn't serve,
and the generated book whose cover the fake doesn't serve get 404.

### Sites

Litres runs several sites, and production takes a request's site from its `Client-Host`
header. The fake knows the six the plugin offers, by the hosts Litres expects in that
header: `www.litres.ru`, `litres.com`, `litres.pl`, `litres.az`, `litres.uz` and
`litres-tr.com`.
A host written with its scheme, such as `https://litres.pl`, counts as the host. A request
without the header, or with a host the fake doesn't know, such as `www.litres.com`, gets
litres.ru's answer, as production does.

For `litres.pl`, the four lists and a book's details give the seeded authors their Polish
names, in `full_name` and `full_rodit`: Lew Tołstoj, Fiodor Dostojewski and so on. Every
other site gets the English names. Generated books reuse the seeded authors, so they
follow. Narrators, titles, covers and everything else are the same on every site.

`GET /domains` lists the six sites without a session, in production's shape: each entry
under `payload.data` has the site's `domain`, its hosts in `subdomains`, and the main one
in `default`.

### In tests

```js
import { createFakeLitres } from '../dev/fake-litres/server.mjs';

const fake = createFakeLitres({ seed: 'my-test' });
const baseUrl = await fake.listen(0);   // a free port; http://127.0.0.1:<port>/foundation/api
// ... call baseUrl + '/users/me' with { 'Session-Id': fake.seededSession } ...
await fake.close();
```

`createFakeLitres` takes these options:

- `seed`: the seeded data and session id.
- `clients`: the OAuth clients, as `{client_id: [grant types]}`. It replaces the default,
  which registers the plugin's client, the `client_id` in the plugin's `config.json`, with
  the device-code grant. `PLUGIN_CLIENT_ID` from `dev/fake-litres/routes/oauth.mjs` holds it.
- `deviceInterval` and `deviceLifetime`: the device-code poll interval and code lifetime
  in seconds, 5 and 900 as in production. A second poll of a code within the interval
  gets 429, so a test that polls in a loop passes a small interval.
- `downloadLimit`: how many links a user gets for each book. A further link request for
  that book gets 401 `Unauthorized`. There is no limit unless you set one.
- `generatedBooks`: how many generated books follow the seeded ones (see "The seeded
  library"). There are none unless you set it.

The object also exposes:

- `seededSession`: the seeded user's session id. The same seed always gives the same id
  and the same data.
- `state`: the seeded data. `state.user` is the seeded user, and `state.library` their
  books, most recently acquired first, as the lists serve them. `readingState(state, book)`
  from `dev/fake-litres/state.mjs` gives a book's `{state, at}`. `state.unservedCovers`
  holds the ids of the books whose cover gets 404.
- `sessions`: `issue(user)` for another session, `revoke(id)` to end one.
- `oauth.approve(userCode, user?)` and `oauth.deny(userCode)`: decide a pending device
  code, as the approval page does. `approve` signs the device in as the seeded user unless
  you pass another user.
- `oauth.pending()`: the codes awaiting approval, as `{userCode, expiresAt}`, newest last.
- `files.downloads(bookId, user?)`: how many links the fake issued for a book, to the
  seeded user unless you pass another. `files.epub(book)`: the bytes it serves for a book,
  for comparing with a downloaded file.
- `details.annotation(book)`: the invented annotation of a book's details.
  `details.annotations`: a `Map` from a book id to the `html_annotation` to serve instead.
- `domains`: the list `GET /domains` serves, which a test may change, such as to leave a
  site out.
- `requests` and `clearRequests()`: the request log, one `{method, path, query, search,
  headers}` entry per request. `query` holds each parameter's last value, and `search` the
  query string as sent, without its `?`, so `new URLSearchParams(entry.search).getAll('art_types')`
  gives every value of a repeated parameter, in order. Header names are lowercase, so read
  `headers['session-id']` or `headers['client-host']`.
- `router.add(method, path, handler, { session })`: a test-only endpoint.

A test that signs in with a device code, approving it the way a user would on Litres:

```js
import assert from 'node:assert/strict';
import test from 'node:test';

import { PLUGIN_CLIENT_ID } from '../dev/fake-litres/routes/oauth.mjs';
import { createFakeLitres } from '../dev/fake-litres/server.mjs';

test('an approved device code signs in as the seeded user', async () => {
  const fake = createFakeLitres({ deviceInterval: 0 });
  const baseUrl = await fake.listen(0);
  try {
    // Both endpoints take form-encoded bodies, as in production.
    const post = (path, fields) => fetch(baseUrl + path, { method: 'POST', body: new URLSearchParams(fields) });
    const code = (await (await post('/oauth/authorize-device', { client_id: PLUGIN_CLIENT_ID })).json()).payload.data;
    fake.oauth.approve(code.user_code);
    const token = await post('/oauth/token', {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: code.device_code,
      client_id: PLUGIN_CLIENT_ID,
    });
    const { sid } = (await token.json()).payload.data;
    assert.equal(fake.sessions.lookup(sid), fake.state.user);
  } finally {
    await fake.close();
  }
});
```

`test/fake-litres-sign-in.test.mjs` runs this example as one of its tests. Until the code
is approved, polls get 403 `AuthorizationPendingError`. A denied code gets 403
`AccessDeniedError`, and an expired one 403 `ExpiredTokenError`.

### On a real reader (LAN mode)

```bash
npm run fake -- --port 8787
```

It listens on every network interface. For each LAN address it prints the API base URL
and the approval page, then the seeded session id:

```
Fake Litres API (seed "litres-sd-plugin")
  API:           http://192.168.1.20:8787/foundation/api
  Approval page: http://192.168.1.20:8787/connect
Seeded session id: 472c72de7712ef198c6e7672ff318f3d
```

Set the plugin's API address to one of the printed base URLs on the plugin's card, with the
web UI's Plugins page opened as `/plugins#litres-dev` (see "API address"). Then open the
plugin on the reader. It shows a code and a QR code. Scan the QR code with a phone on the
same network, or open the printed approval page and type the code, and tap Approve. The reader then signs in as
the seeded user. The link in the QR code uses the address the reader reached the fake
on, so a phone on the same network can open it. File links use that address too, so the
reader downloads books from the same address it reaches the API on.

The reader, the phone and the computer must be on the same network, and the computer's
firewall must allow incoming connections on the port. Plain HTTP is fine: the reader
picks the transport from the URL scheme.

`--seed <text>` changes the seeded data and session id. `--generated-books <n>` adds n
generated books to the seeded library (see "The seeded library"), for a library larger
than one page. The seeded session id is for `curl` and the contract check. To check the
fake from another machine, ask for the user or for one of the lists, as the reader asks
for its first page:

```bash
curl -H 'Session-Id: <seeded session id>' http://<address>:8787/foundation/api/users/me
curl -H 'Session-Id: <seeded session id>' 'http://<address>:8787/foundation/api/users/me/arts/in-progress?art_types=0&art_types=24&page=1&page_size=16&limit=17'
```

To page through a larger library, start the fake with generated books, ask for "my books"
at 100 per page, as the web UI card does, and append the path under
`payload.pagination.next_page`, which is relative to `/foundation`, for the next page. The
reader instead asks for the next page by its number:

```bash
npm run fake -- --port 8787 --generated-books 250
curl -H 'Session-Id: <seeded session id>' 'http://<address>:8787/foundation/api/users/me/arts?art_groups=1&limit=100'
curl -H 'Session-Id: <seeded session id>' 'http://<address>:8787/foundation<the path under payload.pagination.next_page>'
curl -H 'Session-Id: <seeded session id>' 'http://<address>:8787/foundation/api/users/me/arts?art_types=0&art_types=24&page=2&page_size=16&limit=17'
```

To download a book, take a `release_file_id` from a list, ask for its link, and fetch the
link without a session:

```bash
curl -H 'Session-Id: <seeded session id>' 'http://<address>:8787/foundation/api/arts/files/<release_file_id>/link?extension=epub'
curl -o book.epub '<the link under payload.data.link>'
```

To look at a book's cover, details and files, take its `id` from a list. The cover is the
size the web UI card shows, and none of these needs a session:

```bash
curl -o cover.svg 'http://<address>:8787/pub/c/cover_100/<id>.webp'
curl 'http://<address>:8787/foundation/api/arts/<id>'
curl 'http://<address>:8787/foundation/api/arts/<id>/files/grouped'
```

To see the sites the fake knows, and the Recent list as litres.pl gives it, with the
authors' Polish names:

```bash
curl 'http://<address>:8787/foundation/api/domains'
curl -H 'Session-Id: <seeded session id>' -H 'Client-Host: litres.pl' 'http://<address>:8787/foundation/api/users/me/arts?art_types=0&art_types=24&page=1&page_size=16&limit=17'
```

## API address

The plugin sends its Litres requests to the API address in `config.json` in the plugin
folder, on the reader and on the web UI card alike, with the Litres site from the same file
in the `Client-Host` header. Each site the card offers has its own address on production,
and the card counts any other address as a test server:

| Site | `site` in `config.json` | API address |
|---|---|---|
| litres.ru | `www.litres.ru` | `https://api.litres.ru/foundation/api` |
| litres.com | `litres.com` | `https://api.litres.com/foundation/api` |
| litres.pl | `litres.pl` | `https://api.litres.pl/foundation/api` |
| litres.az | `litres.az` | `https://api.litres.az/foundation/api` |
| litres.uz | `litres.uz` | `https://api.litres.uz/foundation/api` |
| litres-tr.com | `litres-tr.com` | `https://api.litres-tr.com/foundation/api` |

Production goes by `Client-Host` today: each of these addresses answers for the site in the
header. Covers come from Litres' cover host for every one of them.

Every request to the API address, from the reader and the card, sign-in and sign-out
included, also carries `App-Id: 196` and `Device-Type: CROSSPOINT`. They tell Litres that
the plugin sent it: a request without `App-Id` counts as Litres' own website. A book's file
and the covers are fetched without them. They aren't settings: `device.json` names both in
each of its requests, `IDENTITY` in `plugin.js` holds them for the card, and `config.json`
can't change them. Write a header's value in `device.json` as a string, `"196"` and not
`196`: the reader sends any other value empty. The tests fail when a request to the API in
`device.json` lacks either header, or when the two files differ.

To change the address, open the web UI's Plugins page as `/plugins#litres-dev`, such as
`http://<the reader's address>/plugins#litres-dev`. The card then shows the API address
field with **Save** and **Restore default**, and adding or removing `#litres-dev` shows or
hides it without reloading the page. **Restore default** goes back to the chosen site's
address. Saving an address signs both sides out when it moves to or from a test server,
since a session from one server means nothing on another. A move between production's
addresses keeps the session.

Without `#litres-dev`, the card shows any other address than production's as "This plugin is
using a test server at <address>, not Litres." with **Restore default**, so nobody stays on
a test server without knowing. Production's addresses show nothing.

Choosing a site on the card keeps a test address, so every site can be tried against the
fake. On one of production's addresses, it moves the address to that site's own.

Updating the plugin installs `config.json` again, with litres.ru and its address, so set a
test address again after each update. The card also keeps the chosen site in
`/.crosspoint/litres-site.json`, outside the plugin folder. As it opens, it writes that site
back into `config.json` whenever the two differ, with the site's address unless the file
holds a test address. So the kept site wins over a site edited into `config.json` by hand:
change the site on the card instead.

## Testing plugin.js

`test/harness/` runs `plugin.js` the way the reader's web UI does, modelled on the
CrossPoint release pinned in `test/harness/firmware.mjs`:

- `loadPlugin(file, options)` runs the file in its own `node:vm` context with
  `CrossPoint.registerPlugin`, the usual browser globals and a fake `document`. As on the
  device, `registerPlugin` counts only while the script runs: a call after an `await` or
  from a timer is ignored.
- `navigator.languages` holds what the test gives as `languages`, such as
  `['ru-RU', 'en-US']`, and `['en-US']` without it. So a test sees the English card unless it
  asks for another.
- The fake document knows only the element ids you list in `ids`. Any other
  `getElementById` fails the test, so list every id the code path touches.
- Its elements take `addEventListener(type, listener, capture)`. `fireEvent(element, type,
  { target, bubbles })` from `sandbox.mjs` hands their listeners an event on its way to
  `target`, such as an image in markup the card rendered. As in the browser, only capture
  listeners get an event that doesn't bubble, such as an image's `error`.
- `api` emulates the device API with real HTTP, normally against the in-process fake:
  - `relay` doesn't follow redirects, returns headers as `[name, value]` pairs with
    lowercase names, and throws an `Error` with `status` 502 when the body exceeds
    64 KB.
  - `fetchToSd` writes to an in-memory SD card in 2 MB segments (using `Range`). It
    follows up to 5 redirects and drops the plugin's headers once a hop leaves the
    starting origin. A server that ignores `Range` gets the file finished from its whole
    answer. On a non-2xx answer it throws an `Error` whose message ends in the HTTP status,
    such as `/api/fetch: http status (HTTP 404)`, with the device's result as `err.result`,
    and leaves nothing at the destination, `.part` included. A file already there stays as
    it was. A `method` or `body` in its options isn't emulated.
  - `writeFile` writes to the same SD card. `name`, `dir` and `pluginFile()` behave as
    on the device. `crypto` isn't emulated.
  - Once `fetchToSd` has completed a book file, or `writeFile` has written one, the SD card
    holds Library's marker, as "Checking device.json" describes.
  - Both network calls refuse hosts other than loopback, so tests stay offline. Pass
    `device: { allowHosts: ['example.org'] }` to allow one.
  - Requests go out the way the firmware writes them: `User-Agent: CrossPoint` first,
    then the plugin's headers in order. A plugin's own `User-Agent` becomes a second
    header, and servers read the first.
- The sandbox's `fetch` answers the device's own endpoints from the SD card:
  `/download?path=…`, `/api/files?path=…`, `POST /delete`, and `/plugin?name=…&file=…`
  when you pass `pluginRoot`. Any other URL fails the test unless you pass a `fetch`
  fallback.
  - `POST /delete` reads `path` from a form-encoded body or from the query, as the
    device's web server does. A plain-text body holds no `path` for it, and gets 400. It
    answers 200 once the file or the empty folder is gone, hidden ones included. It answers
    500 for a credential store, `System Volume Information` or `XTCache`, a missing item or
    a folder that isn't empty, and then leaves the SD card as it was.

A test that renders a plugin and checks what it sent to the fake:

```js
import assert from 'node:assert/strict';
import test from 'node:test';

import { createFakeLitres } from '../dev/fake-litres/server.mjs';
import { loadPlugin } from './harness/sandbox.mjs';
import { createSdCard } from './harness/sdcard.mjs';

test('the plugin shows who is signed in', async () => {
  const fake = createFakeLitres();
  await fake.listen(0);
  try {
    const plugin = await loadPlugin('test/fixtures/plugins/whoami/plugin.js', {
      ids: ['who'],
      device: { sd: createSdCard({ '/.crosspoint/litres.json': JSON.stringify({ api: fake.baseUrl, sid: fake.seededSession }) }) },
    });
    await plugin.render();
    assert.match(plugin.document.elements.who.textContent, new RegExp(fake.state.user.profile.first_name));
    assert.equal(fake.requests[0].headers['session-id'], fake.seededSession);
  } finally {
    await fake.close();
  }
});
```

Here `whoami` is a fixture that reads its config from the SD card, calls `GET /users/me`
through `api.relay`, and writes the name into `#who`.

## The card's text

The card is in Russian or in English, whichever comes first among the browser's preferred
languages, and in English when neither is there. Safari lists only the user's first
language, so there the card is in Russian only when Russian is the first. Every text it
shows is in the `STRINGS` table at the top of `plugin.js`, under the same key in both
languages, and the code reads it with `t('key')`. To add or change a text, do it in both.

- **Whole texts.** An entry is a whole sentence or label, never a piece to join with another,
  because word order and case differ. "Finished" on a shelf and "Finished" on a book's row are
  two keys: in Russian they are «Прочитанные» and «Прочитана».
- **Values.** They go in by name: `t('sendRefused', { status: 403 })` fills `{status}`. Where
  the text goes into HTML, escape the value first, and put any markup around it into the value.
  An entry itself holds no markup.
- **Counts.** An entry that counts something has one form for each category
  `Intl.PluralRules` gives the language: `one` and `other` in English, and `one`, `few`,
  `many` and `other` in Russian. The value `n` picks the form.
- **No-break spaces.** Write them as `\u00a0`, so they can be seen, before «%», «КБ» and «МБ».
- **Errors.** The sentence is in the card's language. An HTTP status stays a number, and the
  device's own error text goes in as it is, in English. Litres' error texts never go in.

`test/card-language.test.mjs` fails, and names the text, when:

- a key is in one language only, is used nowhere, or is used and isn't in the table;
- a translation leaves out a value or adds one, or a count lacks a form;
- an entry holds markup, or a Russian one has no Russian letter;
- `plugin.js` has a text outside the table. That check is a rule of thumb: it looks for words
  next to a tag, two words with a space between them, a capitalised word alone, and words in
  a `placeholder`, `title` or `aria-label`. When it reports something that isn't the card's
  text, add it to `NOT_TEXT` in `test/harness/card-text.mjs`.

The same tests go through the card in Russian, from signing in to signing out, and fail on
any English word that isn't a name, an address or a book's own. The specifications in
`openspec/specs/` name the card's texts in English.

## Checking device.json

The reader interprets `device.json` itself, and a mistake in it shows up only as an
empty list or a generic error on the device, with details on the serial log alone.
`test/harness/device-json.mjs` interprets a manifest the way the firmware does, runs its
requests against the fake API, and collects what the reader would get wrong in
`reader.issues`.

It is modelled on [crosspoint-reader](https://github.com/crosspoint-reader/crosspoint-reader)
release 2.1.0, at commit `67cd59b8ee37008f0d766fd36ee4be4cebf0fb50`, recorded as
`FIRMWARE_RELEASE` and `FIRMWARE_COMMIT` in `test/harness/firmware.mjs`. The plugin
supports CrossPoint 2.0.0 and later, and what 2.1.0 changed for plugins is in
`openspec/changes/archive/2026-12-22-move-to-crosspoint-2-1/design.md`.

What it models:

- Template variables, in the firmware's order: `{token}`, `{cfg.KEY}` (only keys present
  in the config file), `{firmware_family}`, `{firmware_version}`, `{plugin_capabilities}`
  and `{plugin_api}` (with 2.1.0's values), `{page}` (from 1), `{limit}`, `{offset}`,
  `{list_id}` and `{list_id_enc}`, `{query}` (percent-encoded), `{query_raw}`, the item
  fields `{id}`, `{title}`, `{author}` and `{url}` and their percent-encoded `_enc` forms,
  then `{device_code}` in the poll URL and body, and `{md5}` and `{dest}` in the sidecar.
  Every request's URL then goes out with its spaces, control characters and bytes outside
  ASCII percent-encoded (`escapeUrl`).
- Paging, chosen by the variables a browse request's URL, body and headers use
  (`pagingOf` in `test/harness/firmware.mjs`):

  | The request uses | `{limit}` | The page | A next page when |
  |---|---|---|---|
  | `{offset}` | `page_size` + 1 | the server's, from `{offset}` = (page − 1) × `page_size` | a row past `page_size` |
  | `{page}`, no `{limit}` | `page_size` + 1 | the server's | a row past `page_size` |
  | `{page}` and `{limit}` | `page_size` | the server's | the page is full |
  | neither | `page_size` + 1 | cut on the reader from the whole list | a row past the page |

  On a server's page, rows without a title count toward the page and aren't shown. The
  reader's lists use `{page}` with `limit=17` written out, so a next page shows only while
  more books follow. With `{limit}`, CrossPoint 2.0.0 and later would offer one after every
  full page, and a list of 16 books would end in an empty page.
- Dotted JSON paths, where numeric segments index arrays, and JSON lists: `page_size`
  clamped to 1–16 (default 8), and items without a title dropped.
- Size limits: `device.json` 8 KB, token and config files 2 KB, read or written, sign-in
  and `url_path` responses 48 KB, browse responses 1 MB.
- Device-code sign-in, and the list picker's own sign-in gate: signed out, a catalog
  with browse lists and device-code sign-in asks for a code at once, while a list or a
  search shows the sign-in screen. A catalog with one list opens it without the picker.
- The browse lists, search and paging.
- Single-file downloads: the optional `url_path` hop, then the file itself. The file
  request follows at most 5 redirects, and needs a 2xx answer with a body. It carries the
  manifest's headers only to the starting origin, and after `url_path` only when the
  answer is a server path (`/files/1`), which is joined to the download request's origin;
  a full URL gets none. The file lands at its sanitized name in the in-memory SD card,
  replacing a copy already there only on success. Library's marker, for a book file, and
  then the sidecar are written after it. A failed download returns `failure`, what the
  reader shows after "Download failed": `HTTP <status>`, and for a refused `url_path`
  request the `error` or `message` string of a JSON answer.
- Library's marker, which the firmware creates whenever a plugin has put a book file on the
  card: `/.crosspoint/library.dirty` (`LIBRARY_MARKER` in `test/harness/firmware.mjs`),
  empty, unless it is there already. A book file ends in `.epub`, `.txt`, `.md`, `.xtc` or
  `.xtch`, in any case. No name along its path starts with `.` or is `System Volume
  Information` or `XTCache`, its first folder isn't `fonts`, `dictionaries`, `plugins`,
  `sleep` or `sleep-overlay`, in any case, and it isn't `My Clippings.txt` or
  `crash_report.txt` (`isLibraryBookFile`).

It doesn't model XML browse, bundle downloads, the password grant or events, and refuses
a manifest that uses the first three. Of what lists can do beyond a title, a `url` and a
`body`, such as `browse.lists_url`, notices, `requires` and compatibility filtering, and
of item details, it models nothing.

`reader.issues` lists placeholders left after rendering (the reader would send them
literally), files and responses over their limits, JSON paths that resolve to nothing,
file names or paths the reader would refuse, and `User-Agent` headers, which the reader
sends after its own.

```js
import { readFileSync } from 'node:fs';

import { createReader } from './harness/device-json.mjs';

const reader = createReader({
  manifest: readFileSync('litres.crosspoint-plugin/device.json', 'utf8'),
  sd,                                                        // holds the token and config files
  origins: { 'https://api.litres.ru': new URL(fake.baseUrl).origin },  // send production URLs to the fake
});
await reader.browse();               // signed out: {state: 'signing-in'}, the code at once
await reader.signIn();               // {userCode, verifyUrl, deviceCode, interval, expires}
await reader.poll();                 // {pending: 'AuthorizationPendingError'}, then {token}
await reader.browse();               // signed in: {state: 'lists', lists}, with no request sent
const page = await reader.browse({ list: 0, page: 1 });    // {state: 'browsing', items, hasMore}
await reader.download(page.items[0]);  // {url, dest, status, bytes, ...}; the file is now at dest on sd
assert.deepEqual(reader.issues, []);
```

With `browse.search` in the manifest, `reader.browse({ query: 'Onegin' })` searches.
`test/device-json.test.mjs` runs a fixture manifest (`test/fixtures/device-json/`)
through every step, search included.

### Re-checking against newer firmware

The firmware watch, `.github/workflows/firmware-watch.yml`, looks at CrossPoint's releases
once a day. For each release, pre-releases included, that is newer than every release the
pinned commit contains and has commits the pin lacks, it opens an issue titled
`Check the plugin against CrossPoint <version>`, labelled `firmware-release`. The issue
lists which of the files below changed, and gives the diff commands below filled in with
the pin and the release's commit. The watch reads the pin from `FIRMWARE_COMMIT`, and the
files from these diff commands, so a file added here is one it looks for too.

The pin moves by hand, from one CrossPoint release to a newer one, in a pull request that
references the watch's issue. Users run releases, so the pin is always the commit a release
tag points at, never a `develop` commit. To skip a release, close its issue: the watch
never opens a second one for it.

To see what the watch would open, without opening anything, run it with the GitHub CLI,
`gh`, signed in:

```bash
npm run firmware-watch
```

To run the workflow itself, open the repository's **Actions** tab on GitHub, choose
**Firmware watch**, then **Run workflow**. Once the repository is public, GitHub turns
scheduled workflows off after 60 days without activity in the repository, and emails
before it does. To turn the watch back on, choose **Enable workflow** on the same page.

To compare the pinned release with a newer one:

```bash
git clone --recurse-submodules https://github.com/crosspoint-reader/crosspoint-reader.git /tmp/crosspoint
cd /tmp/crosspoint
gh release list -R crosspoint-reader/crosspoint-reader   # the newest release, say 2.2.0
git rev-parse '2.2.0^{commit}'                            # the commit to pin, not a tag object
git diff 67cd59b 2.2.0 -- \
  src/activities/plugins/PluginCatalogActivity.cpp \
  src/activities/plugins/PluginCatalogPaging.h \
  src/util/PluginHttp.cpp \
  src/util/StringUtils.cpp \
  src/util/UrlUtils.cpp \
  src/util/FirmwareIdentity.h \
  src/network/ProtectedPaths.h \
  src/network/CrossPointWebServer.cpp \
  src/network/HttpDownloader.cpp \
  src/network/html/js/plugin-host.js \
  src/network/html/PluginsPage.html \
  lib/LibraryIndex/LibraryBuilder.cpp \
  src/activities/library/LibraryListActivity.cpp \
  docs/sd-plugins.md \
  docs/webserver-endpoints.md \
  freeink-sdk
```

The two docs say in prose what changed for plugins; read their diff first. Then check the
parts the plugin relies on: how a list pages (`PluginCatalogPaging.h`), the template
variables and the download in `PluginCatalogActivity.cpp`, the endpoints the card calls in
`CrossPointWebServer.cpp`, and the card's host, `js/plugin-host.js`, which the Plugins page
loads.

The two Library files decide when Library lists a book the plugin put on the card. The
firmware marks Library's index stale by creating `/.crosspoint/library.dirty`
(`LIBRARY_MARKER` in `test/harness/firmware.mjs`) once a book file is in place, and the
plugin writes no marker of its own. In the diff, check that `LibraryBuilder.cpp` still
uses that path, deletes the marker after a successful build, and tells book files apart as
`isLibraryBookFile()` in `test/harness/firmware.mjs` does, and that
`LibraryListActivity.cpp` still rebuilds the index on entry while the marker exists. Check,
too, that the firmware still calls `markLibraryIndexDirty()` for a book file where the
harness does: after a download in `PluginCatalogActivity.cpp`, and after a transfer in
`handleFetch` and a write in `handlePluginFsUpload` in `CrossPointWebServer.cpp`.

A change to `freeink-sdk` shows up as a new submodule commit. Diff these files between the
old and the new submodule commits:

```bash
git -C freeink-sdk diff <old> <new> -- \
  libs/network/CatalogList/src/JsonListParser.cpp \
  libs/network/SecureNet/include/ResumableFetch.h \
  libs/network/SecureNet/include/SecureHttpClient.h
```

Carry any behaviour change over to `test/harness/`. Update `FIRMWARE_RELEASE`,
`FIRMWARE_COMMIT`, the commits named in this section and in "Running in the simulator",
and the table in `docs/updating-dev-dependencies.md`, and run `npm test`. A test fails if
those places and `FIRMWARE_COMMIT` name different commits. If the plugin needs something
only the new release has, the oldest firmware the README names moves too.

Check, too, whether plugin requests verify TLS certificates. At the pinned release they
don't: plugin requests (`PluginHttp.cpp`), downloads (`HttpDownloader.cpp`) and the web
server's fetch (`CrossPointWebServer.cpp`) all call `setInsecure()`. If a newer firmware
verifies them, its certificate bundle needs the roots of all six sites' API hosts:
GlobalSign R46 for `api.litres.ru`, and GlobalSign R6 for the other five.

Then rebuild the simulator for the new pin with `npm run simulator:setup`, and run
`npm run simulator:check`. Newer firmware may call functions the pinned simulator doesn't
provide yet, and then the build fails. If it does:

1. Move `SIMULATOR_COMMIT` in `dev/simulator/lib.mjs` to a simulator commit that builds
   the new firmware.
2. Update the simulator commit named in "Running in the simulator" and in
   `docs/updating-dev-dependencies.md`.

The setup also stops, naming the cause, if `dev/simulator/software-renderer.patch` no
longer applies, or if the simulator's sample build settings no longer have the lines that
`simulatorEnvironment()` in `dev/simulator/lib.mjs` rewrites. Adjust whichever one the
setup names.

## Running in the simulator

[crosspoint-simulator](https://github.com/crosspoint-reader/crosspoint-simulator) compiles
the reader's firmware for your computer and shows the reader's screen in a window. The
setup builds it from the CrossPoint release the `device.json` checker models, so the plugin
runs on the same firmware code it meets on a reader: its `device.json` screens on the
simulated reader, and its card on the simulated reader's web UI. None of this is part of
`npm test`.

### Setup

You need git, curl, a C++ compiler, [uv](https://docs.astral.sh/uv/) and SDL2
(`brew install sdl2` on macOS). It has been tested on macOS only. Linux should work, since
the setup picks the simulator's Linux build settings there.

```bash
npm run simulator:setup
```

fetches the pinned sources and builds the simulator in `~/.cache/litres-crosspoint/simulator`,
or in `$LITRES_SIM_DIR` if you set it. The first run takes a few minutes. Later runs reuse
what is already there, and only rebuild what changed. The setup uses:

- the firmware at `67cd59b8ee37008f0d766fd36ee4be4cebf0fb50` (`FIRMWARE_COMMIT`), the
  CrossPoint 2.1.0 release, with its `freeink-sdk` submodule;
- the simulator at `841f1db957b4210a9807fb6f4d8fdaef4fd499e5` (`SIMULATOR_COMMIT` in
  `dev/simulator/lib.mjs`), crosspoint-simulator's `main` on 2026-12-21. Like the device,
  it runs each web request's handler on the firmware's main loop, inside `handleClient()`,
  since [crosspoint-simulator#48](https://github.com/crosspoint-reader/crosspoint-simulator/pull/48);
- PlatformIO 6.2.0 on Python 3.13, run through `uvx`, with its packages in the cache.

It leaves the firmware's tracked files as they are:

- `platformio.local.ini` in the firmware checkout holds the simulator's sample build
  settings for your OS, pointed at the simulator in the cache.
- `dev/simulator/software-renderer.patch`, the one fix the pinned simulator needs, lets it
  fall back to SDL's software renderer, so it can run without a window
  (`SDL_VIDEODRIVER=dummy`) and still save screenshots.

The setup owns its checkouts in the cache: moving a pin discards any edits made there.

If you set up the simulator before the project was renamed to litres-crosspoint, its cache
is in `~/.cache/litres-sd-plugin/simulator`, where the commands no longer look. Move it:

```bash
mkdir -p ~/.cache/litres-crosspoint && mv ~/.cache/litres-sd-plugin/simulator ~/.cache/litres-crosspoint/simulator
```

Then run `npm run simulator:setup` once. It keeps the simulated SD cards with their
sessions, but builds the simulator again from scratch, since PlatformIO starts a build over
when the project's paths change, and a cache from before CrossPoint 2.1.0 holds older pins
anyway. To keep the old cache where it is, set
`LITRES_SIM_DIR=$HOME/.cache/litres-sd-plugin/simulator` instead; the setup moves its
checkouts to the new pins there too.

### Running it by hand

```bash
npm run simulator
```

opens the simulator in a window. Its SD card holds the plugin's current files from
`litres.crosspoint-plugin/`, pointed at a fake API on `127.0.0.1:8787` that the command
starts. The simulated reader's settings have **Settings → Connectivity → Plugins** on, which
a fresh reader has off, and Plugin Hub's install entry hidden, so **Litres** is the first
plugin listed. Each run sets both again and keeps the reader's other settings. `--port`
picks another port, and `--generated-books <n>` adds n generated books to the fake's
library (see "The seeded library"), so the library on the card spans several pages. In the
window:

| Key | Action |
|---|---|
| Arrow keys | Move |
| Return | Select |
| Escape | Back |

To open the plugin, press Down, Down and Return on the home screen to open **Plugins**,
then Return to open **Litres**. The simulated reader may first ask for a Wi-Fi network;
Return picks the simulated one. Signed out, the plugin shows a code at once, and the
terminal prints it with its approval link. Press Enter in the terminal to approve it, or
open the link and approve on the fake's page. `npm run simulator -- --approve` approves
every code without asking.

Signed in, the plugin shows the three lists. Return opens one and Escape goes back to the
lists. Return on a book downloads it.

For the web UI, open **File Transfer** on the home screen (Down three times, then
Return), then **Create Hotspot** (Down, Down, Return). Then open
`http://127.0.0.1:8080/plugins` in your browser, the web UI's Plugins page, which holds
the Litres card, and **Show my books** loads the library on it.
`http://127.0.0.1:8080/plugins#litres-dev` also shows the card's API address (see "API
address"). Set `CROSSPOINT_SIM_HTTP_PORT` to move the web UI off port 8080; its WebSocket
then uses the port after it.

The fake's SD card is `sd/fake/fs_` in the cache. Books downloaded on the reader and books
sent from the card both land in `sd/fake/fs_/Litres`. A sign-in survives restarts, because the command hands the stored
session to each new fake. Each run reinstalls the plugin's files, so an edit under
`litres.crosspoint-plugin/` shows up the next time you start the simulator.

The site chosen on the card survives restarts too, the way it survives a plugin update.
Each run installs `config.json` with litres.ru, and leaves the site the card keeps in
`sd/fake/fs_/.crosspoint/litres-site.json`. So the reader uses litres.ru until the card is
opened again, and the card then puts the chosen site back and says so.

### Against production

```bash
npm run simulator -- --production
```

signs in with the plugin's own OAuth client, the one in its `config.json`. To try a test
client Litres gave you instead, pass `--client-id <id>` or set `LITRES_CLIENT_ID`.
That id goes only into the production SD card's `config.json` in the cache, never into
the repository. Sign in as above, approving the code on Litres from your phone. Opening
the lists and loading the library on the card cost nothing, but each book you select on
the reader or send from the card uses one of its downloads on Litres. Books land in
`sd/production/fs_/Litres`. Choosing a site on the card moves the address to that site's
API address, as on a real reader, which `/plugins#litres-dev` shows.

The production card keeps its own session, apart from the fake's. It is a live session
for your Litres account. When you're done, sign out on the plugin's card in the
simulator's web UI: your Litres account can't end the session.

The simulator sends its HTTP requests through your computer's `curl`, so they use your
proxy settings like any other `curl` call.

### The scripted check

```bash
npm run simulator:check
```

runs the simulator without a window (`SDL_VIDEODRIVER=dummy`) against a fake API it starts.
It presses the keys itself and drives the plugin's card in headless Chrome, which it opens
on the Plugins page at `/plugins#litres-dev`, so the card shows its API address. It loads
the page once, and a card that doesn't show the fake's address within 20 seconds fails the
step. The browser prefers English, whatever the computer's languages, but in one step,
which opens the card in Russian. The check takes about two and a half minutes, and goes
through sign-in on both sides, the three lists and Recent's second page, a download, the
library on the card, with its covers, shelves and details, a send from it, and choosing a
Litres site. It also opens CrossPoint's Library before the download, after it and after the
send, to see that Library lists the books the plugin puts on the card. Its SD card starts
with plugins on in the reader's settings and no site kept, and its fake has 150 generated
books, so the card's "my books" spans two pages, and Recent on the reader nine:

| Step | Passes when |
|---|---|
| reader sign-in | opening the plugin signed out requests a code with no key press for Sign in. Once the check approves it, the reader stores a session the fake issued and shows the lists without a request, and opening Recent requests it with the new session |
| reader lists | opening Recent, its Next Page and then Previous Page requests Recent's pages 1, 2 and 1, and opening Reading now and then Finished, with Back to the lists in between, requests each one's page 1. Up from the lists' first row wraps around to their last, which opens Finished again: a list after it, such as an Archive list, fails the step. Each request asks for books in Litres' own format and EPUB books alone, `art_types=0&art_types=24` with no `art_groups`, and by page number for 16 books a page and one more (`page_size=16&limit=17`), with the session and `Client-Host: www.litres.ru`, and no file link is requested. A list asked for other types fails the step, naming the list |
| Library before downloads | with another book at the SD card's root, outside `/Litres`: the most recently archived, which neither the reader nor the card lists, and the check never downloads or sends. Opening Library from the home screen builds Library's index: `fs_/.crosspoint/library.idx` lists that book, and there is no Library marker, `fs_/.crosspoint/library.dirty` |
| reader download | selecting the first book in Recent requests exactly one file link, with the session. The file request carries no `Session-Id`, and the book's file in `fs_/Litres` holds the bytes the fake served. The firmware has created the Library marker, and Library's index doesn't list the book yet |
| Library after the download | opening Library again rebuilds its index, which lists the downloaded book and the other one, and the marker is gone |
| web UI sign-out | the card shows the reader's sign-in, and Sign out ends the session on the fake and empties the session file |
| reader after the web UI sign-out | opening the plugin requests a new code and no list. The check doesn't approve that code |
| web UI sign-in | the card shows the code the fake issued, and once the check approves it, stores the new session. The check approves the card's code, the newest, not the one the reader left |
| web UI library | Show my books requests "my books", Reading now and Finished at 100 per page with the session, follows every next page, and requests nothing from the archive. The card's count equals the fake's text books in "my books", a search for the last of them finds it, and a search for the most recently archived book matches nothing. The book from "reader download" is marked as on the reader, the four kinds the card can't send offer no Send, no file link is requested, and the SD card holds no page file afterwards. Each row shown has its cover from the fake, loaded, but for the book without one and the book whose cover the fake doesn't serve, which ends hidden. No cover request carries a `Session-Id` or a `Referer`. The four shelves, All, Reading now, Not started and Finished, each show the fake's count of their books, and sorting by Title puts the first title first. Details on a book the card can send requests the book and its files once each with the session and no file link, shows the size of the fake's EPUB, and leaves no details file |
| web UI in Russian | in a browser that prefers Russian, the card says in Russian who is signed in and names its language for the browser. Loading the library counts the fake's text books with the right form of «книга», and the four shelves have their Russian names and the fake's counts |
| web UI send | Send on a book that isn't on the reader requests one file link, with the session. The file request carries no `Session-Id`, the book's file in `fs_/Litres` holds the bytes the fake served, and its row is marked. There was no Library marker before the send, the firmware has created one after it, and Library's index doesn't list the book yet. Then Send on the book from "reader download" asks first, and Cancel requests no link |
| Library after the send | opening Library rebuilds its index, which lists the sent book, and the marker is gone |
| web UI site | choosing litres.pl on the card writes it into `config.json`, which keeps the fake's address, and into `/.crosspoint/litres-site.json`, keeps the session and sends nothing. Loading the library again then sends every request with `Client-Host: litres.pl`, and each row shown names its author as litres.pl does |
| reader opens to the lists | opening the plugin requests no code, and opening Recent requests it with the card's session and `Client-Host: litres.pl` |
| plugin identity | over every request of the run, each API request, from the reader, the card and the check itself, carried `App-Id: 196` and `Device-Type: CROSSPOINT`, and no file or cover request carried either. The run must have sent an API request, fetched a file and loaded a cover. A failure names the paths |

The check looks at the fake's request log, the session file, the card's rows, the saved
files and Library's index, not at pixels. A book's file name comes from its author and title
through the `device.json` checker's `sanitizeFilename`, so the check and the checker agree on
names. The card's rows are found through its own search box, as a user would. Library's
index lists a book when it holds the book's file name, which it stores as plain bytes.
Library also rebuilds its index when the index is missing or unreadable, or after a change of
its metadata setting, which the check doesn't touch. So before each Library visit after the
first, the index is in place without the new book, and the Library marker is what makes
Library list it. The plugin writes no marker of its own, so these steps fail when the
firmware doesn't create it. A failed Library step quotes what its log says of the rebuild.

Each run saves the simulator's screenshots (BMP) and logs, and the card's screenshots
(PNG), in a new folder under `checks/` in the cache, and prints its path. The screenshots
include the lists, a list, its second page, the finished download, Library before the
download, after it and after the send, and on the card the library, a search, the covers,
the Reading now shelf, a book's details, the library in Russian, a sent book, the question
before sending a book again, litres.pl chosen, and the library for litres.pl. The run's SD
card is the `sd` folder next to them, with the downloaded and the sent book in
`sd/fs_/Litres`, the other book at its root, and Library's index in `sd/fs_/.crosspoint`.
The check exits with status 0 only when every step passes. Otherwise it names the first
step that failed.

- `--reader-only` runs the reader steps alone, without a browser: reader sign-in, reader
  lists, Library before downloads, reader download, Library after the download, and the
  reader opening to the lists, all with `Client-Host: www.litres.ru`. Plugin identity then
  looks at the reader's requests alone, with no cover among them.
- `--plugin <dir>` checks another copy of the plugin's files instead of the repository's.
- `$CHROME` points at the browser when it isn't in the usual place.
- The check's web UI uses port 18080, so an interactive simulator on 8080 can keep running.
  Set `CROSSPOINT_SIM_HTTP_PORT` to use another port.

The key presses are timed, not tied to what is on screen. On a slow machine a step can fail
because a key came too early; its screenshots and log show where it stopped.

The check's simulator sends every request but those to the fake to a closed proxy, so the
check never reaches Litres.

### What the simulator doesn't show

- Its HTTP requests go through your computer's `curl`. Unlike the reader, `curl` follows
  redirects on API requests too, not only on a book's file, and adds a form content type
  to a body sent without one. No response headers
  come back, so the card never sees `Retry-After`. The `device.json` checker models the
  reader's own behaviour in these cases.
- It keeps one request header per name, so it doesn't reproduce the reader's duplicate
  `User-Agent`.
- Wi-Fi is simulated, and the e-ink display has no refresh timing or ghosting.
- Against the fake, the QR code's link points at `127.0.0.1`, which a phone can't open.
  Approve in the terminal or in a browser on the computer instead.

## Contract check

The fake is only useful while it answers like production. The contract check sends the
requests the plugin relies on to production and to an in-process fake, and compares
the **shapes** of the two responses: the HTTP status, every key path, and the type of
value at each path. It never compares, prints or stores values.

It is manual and local-only. It isn't part of `npm test`, and it refuses to run when
the `CI` environment variable is set.

### Your session file

Requests that need a signed-in user use your own Litres session id, read from
`~/.config/litres-crosspoint/sid`. Copy the id from a signed-in litres.ru browser
session (the `Session-Id` header its API requests carry, visible in the browser's
developer tools), then store it without echoing it or leaving it in your shell
history:

```bash
mkdir -p ~/.config/litres-crosspoint
(umask 077; read -rs sid && printf '%s' "$sid" > ~/.config/litres-crosspoint/sid)
chmod 600 ~/.config/litres-crosspoint/sid
```

If you stored it before the project was renamed to litres-crosspoint, it is in
`~/.config/litres-sd-plugins/sid`, where the check no longer looks. Move it:

```bash
mkdir -p ~/.config/litres-crosspoint && mv ~/.config/litres-sd-plugins/sid ~/.config/litres-crosspoint/sid
```

`--sid-file <path>` or `LITRES_SID_FILE` picks another file. The check refuses a file
inside the repository (by its path or where a symlink resolves) and a file its group or
other users can read or write. It reads the file only when a selected request needs a
session.

### Running it

```bash
npm run contract-check
```

Behind an HTTP proxy, add `NODE_USE_ENV_PROXY=1`: Node's `fetch` ignores `HTTPS_PROXY`
otherwise.

It sends every registered request except `arts.files.link`, once to production and once
to the fake:

| Request | Sends |
|---|---|
| `users.me.signed-out` | `GET /users/me` without `Session-Id` |
| `users.me` | `GET /users/me` with your session (the fake gets its seeded session) |
| `users.me.arts` | `GET /users/me/arts?art_types=0&art_types=24&page=1&page_size=16&limit=17`, the first page of the reader's Recent list, with your session |
| `users.me.arts.signed-out` | the same without `Session-Id` |
| `users.me.arts.page-2` | the same with `page=2`, with your session |
| `users.me.arts.in-progress` | `GET /users/me/arts/in-progress?art_types=0&art_types=24&page=1&page_size=16&limit=17`, the first page of the reader's Reading now list, with your session |
| `users.me.arts.in-progress.signed-out` | the same without `Session-Id` |
| `users.me.arts.in-progress.page-2` | the same with `page=2`, with your session |
| `users.me.arts.finished` | `GET /users/me/arts/finished?art_types=0&art_types=24&page=1&page_size=16&limit=17`, the first page of the reader's Finished list, with your session |
| `users.me.arts.finished.signed-out` | the same without `Session-Id` |
| `users.me.arts.finished.page-2` | the same with `page=2`, with your session |
| `users.me.arts.page-zero` | `GET /users/me/arts?art_groups=1&limit=1&page=0&page_size=16`, a page number Litres refuses, with your session |
| `users.me.arts.unknown-art-type` | `GET /users/me/arts?art_types=maybe&limit=1`, an art type Litres refuses, with your session |
| `users.me.arts.library` | `GET /users/me/arts?art_groups=1&limit=100`, a page of the web UI card's library, with your session |
| `users.me.arts.library.next-page` | the card's "my books" page from the `after` cursor of each server's own first page, with your session |
| `users.me.arts.in-progress.library` | `GET /users/me/arts/in-progress?art_groups=1&limit=100`, a page of the card's Reading now list, with your session |
| `users.me.arts.finished.library` | `GET /users/me/arts/finished?art_groups=1&limit=100`, a page of the card's Finished list, with your session |
| `arts.details` | `GET /arts/{id}`, the card's details of the first book in each server's Recent list, with your session |
| `arts.files.grouped` | `GET /arts/{id}/files/grouped`, the same book's files, with your session |
| `arts.cover` | the cover the card shows for the first book in each server's Recent list that has one, fetched as a browser does, without `Session-Id` |
| `arts.files.link.unknown-file` | `GET /arts/files/2147483647/link?extension=epub`, the reader's file-link request for a file id neither server has, without `Session-Id` |
| `arts.files.link.signed-out` | the reader's file-link request for the first book in each server's Recent list, without `Session-Id` |
| `arts.files.link` | the reader's file-link request for one of your books, with your session, then the file; only when you name it (see below) |
| `auth.logout.signed-out` | `POST /auth/logout` without `Session-Id` |
| `oauth.authorize-device` | `POST /oauth/authorize-device` with the plugin's `client_id` from its `config.json`, the reader's device-code request; the code it gets expires unused |
| `oauth.authorize-device.unknown-client` | `POST /oauth/authorize-device` with `client_id=1`, a client neither server registers |
| `oauth.token.unknown-client` | `POST /oauth/token`, a poll with the same `client_id=1` and a new made-up device code, which fails on a site that doesn't know the plugin's app id (see below) |
| `domains` | `GET /domains` without `Session-Id`, the list of Litres' sites, which must hold each site the plugin offers |

Every API request carries the plugin's `App-Id` and `Device-Type` (see "API address"), so
production answers the check as it answers the plugin, and Litres counts the check's
requests as the plugin's. The check's own `User-Agent`, `litres-crosspoint contract-check`,
tells them from real use.

Sign-out is never sent with your session, because it would end that session. A whole
sign-in, and sign-out with the session it got, are checked only with `--sign-in` (see
"Signing in with the plugin's client").

`arts.files.link.signed-out` needs a real file id, so the check first lists your Recent
books with your session and takes the first one; the fake does the same with its own
books. The link request itself goes without a session, so no download is counted. When
your Recent list is empty, the request is reported as not compared, and doesn't fail the
run.

The reader's requests are the ones the plugin's `device.json` sends for pages 1 and 2, and a
test keeps them so. They ask for books in Litres' own format and EPUB books,
`art_types=0&art_types=24`. A list's page 2 holds the books after the first 16. When one of
your lists holds 16 books of those types or fewer, its page 2 is empty in production, and the
fake's books there are counted as not compared. The fake's Reading now and Finished hold
fewer than 16, so when yours hold more, it's production's books on page 2 that are counted.
Neither the reader nor the card asks for Litres' archive list, so the check doesn't either.

`users.me.arts.page-zero` asks for page 0, which Litres refuses with 422 since it pages
the lists by page number, and so does the fake. When production answers it with 200
instead, Litres ignores page numbers again, and on the reader every page of a list shows
its first books. Until Litres pages by page number again, point the reader's three lists in
the plugin's `device.json` back at `?art_types=0&art_types=24&limit=16`, which shows each
list's first 16 books with no next page.

`users.me.arts.unknown-art-type` asks for an art type that doesn't exist, `maybe`. A host
that takes `art_types`, the filter the reader's lists use to leave PDF books out, refuses
it with 422, and so does the fake. When production answers it with 200 instead, that host
ignores `art_types`, and the reader there lists every type of book, audiobooks and PDF
books included, none of which it can download. The reader's own list requests can't show
it, because a list of every type has the same shape as a list of two. Until production
takes `art_types` again, put `art_groups=1` back in place of `art_types=0&art_types=24` in
the three list URLs in the plugin's `device.json`, which lists text books again, PDF books
among them. The reader has one URL per list for every site, so each of the six API hosts has to
take `art_types`. Check each in turn (see "A Litres site"):

```bash
NODE_USE_ENV_PROXY=1 npm run contract-check -- --site www.litres.ru users.me.arts.unknown-art-type
NODE_USE_ENV_PROXY=1 npm run contract-check -- --site litres.com users.me.arts.unknown-art-type
NODE_USE_ENV_PROXY=1 npm run contract-check -- --site litres.pl users.me.arts.unknown-art-type
NODE_USE_ENV_PROXY=1 npm run contract-check -- --site litres.az users.me.arts.unknown-art-type
NODE_USE_ENV_PROXY=1 npm run contract-check -- --site litres.uz users.me.arts.unknown-art-type
NODE_USE_ENV_PROXY=1 npm run contract-check -- --site litres-tr.com users.me.arts.unknown-art-type
```

`users.me.arts.library.next-page` needs a cursor, so the check first asks each server for
"my books" one text book at a time (`limit=1`), and takes the `after` cursor from that
page's next page, as the card does. When your "my books" holds one text book or none,
there is no next page, and the request is reported as not compared without failing the
run.

`arts.details` and `arts.files.grouped` take the first book in your Recent list, as
`arts.files.link.signed-out` does, and neither issues a file link. `arts.cover` takes the
first Recent book with a cover, and fetches it at the address the card builds: on Litres'
cover host for production, and on the fake's own origin for the fake. It sends no session
or other header of the plugin's, and matches when both answers are 200 and hold an image.
When your Recent list is empty, or no book in it has a cover, these requests are reported
as not compared.

`oauth.token.unknown-client` shows whether a site knows the plugin's app id, `App-Id: 196`.
Litres' token endpoint refuses an id it doesn't know with 422 before it looks at the
client. An id it knows gets 401, because `client_id=1` isn't registered, and the fake
answers 401 too. When production answers 422 instead, nobody can sign in with the plugin on
that site, on the reader or on the card, until Litres knows the id there. Readers already
signed in keep working. Each request makes up its own device code, since Litres lets a code
through once every five seconds, so you can check the sites right after one another. It
needs no session file:

```bash
NODE_USE_ENV_PROXY=1 npm run contract-check -- --site www.litres.ru oauth.token.unknown-client
NODE_USE_ENV_PROXY=1 npm run contract-check -- --site litres.com oauth.token.unknown-client
NODE_USE_ENV_PROXY=1 npm run contract-check -- --site litres.pl oauth.token.unknown-client
NODE_USE_ENV_PROXY=1 npm run contract-check -- --site litres.az oauth.token.unknown-client
NODE_USE_ENV_PROXY=1 npm run contract-check -- --site litres.uz oauth.token.unknown-client
NODE_USE_ENV_PROXY=1 npm run contract-check -- --site litres-tr.com oauth.token.unknown-client
```

`domains` asks each server for its list of Litres' sites, and compares the shapes like the
others. It also counts how many of the six sites the plugin offers production lists among
their hosts, and fails when one is missing: Litres answers a host it doesn't have as
litres.ru, with no error, so a site it retired would otherwise go unnoticed. The output
gives only the count, never a host from the list.

The output is one row per request with both statuses and a verdict, then the key paths
that differ. Say production changed the type of one field, your Reading now holds more than
16 books, and your Finished list is empty:

```
Contract check: https://api.litres.ru/foundation/api against the fake API (key paths and types only; no values)
users.me.signed-out                    production 403  fake 403  match (5 key paths compared)
users.me                               production 200  fake 200  FAIL (95 key paths compared)
    types differ: payload.data.account.real (production string, fake number)
users.me.arts                          production 200  fake 200  match (143 key paths compared)
users.me.arts.signed-out               production 403  fake 403  match (5 key paths compared)
users.me.arts.page-2                   production 200  fake 200  match (143 key paths compared)
users.me.arts.in-progress              production 200  fake 200  match (143 key paths compared)
users.me.arts.in-progress.signed-out   production 403  fake 403  match (5 key paths compared)
users.me.arts.in-progress.page-2       production 200  fake 200  match (8 key paths compared)
    not compared: 135 key paths below lists the fake returned empty
users.me.arts.finished                 production 200  fake 200  match (8 key paths compared)
    not compared: 135 key paths below lists production returned empty
users.me.arts.finished.signed-out      production 403  fake 403  match (5 key paths compared)
users.me.arts.finished.page-2          production 200  fake 200  match (8 key paths compared)
users.me.arts.page-zero                production 422  fake 422  match (12 key paths compared)
users.me.arts.unknown-art-type         production 422  fake 422  match (12 key paths compared)
users.me.arts.library                  production 200  fake 200  match (143 key paths compared)
users.me.arts.library.next-page        production 200  fake 200  match (143 key paths compared)
users.me.arts.in-progress.library      production 200  fake 200  match (143 key paths compared)
users.me.arts.finished.library         production 200  fake 200  match (8 key paths compared)
    not compared: 135 key paths below lists production returned empty
arts.details                           production 200  fake 200  match (236 key paths compared)
arts.files.grouped                     production 200  fake 200  match (20 key paths compared)
arts.cover                             production 200  fake 200  match
    image: production 200, an image; fake 200, an image
arts.files.link.unknown-file           production 404  fake 404  match (7 key paths compared)
arts.files.link.signed-out             production 401  fake 401  match (7 key paths compared)
auth.logout.signed-out                 production 403  fake 403  match (5 key paths compared)
oauth.authorize-device                 production 200  fake 200  match (11 key paths compared)
oauth.authorize-device.unknown-client  production 401  fake 401  match (5 key paths compared)
oauth.token.unknown-client             production 401  fake 401  match (5 key paths compared)
domains                                production 200  fake 200  match (10 key paths compared)
    6 of 6 of the plugin's sites listed
27 requests: 26 match, 1 fail
```

A request fails when the statuses differ, when the fake has a key path production
lacks, or when a path holds a type in the fake that production never has. A null on
either side is compatible with any value, and so is everything below it. Paths only
production has are listed for information, since the plugin can't depend on what the
fake doesn't serve. Array elements are merged into one `path[]` shape, and object keys
that look like ids collapse to `*`.

Below a list production returned empty, such as an empty Finished list or a book in no
series, production gives no element to compare with. The fake's key paths there are
counted on one "not compared" line and don't fail the request. The same goes the other way
for production's key paths below a list the fake returned empty, such as page 2 of a
longer Reading now than the fake's. Litres' lists share one item shape, so a list that is
empty in your account is covered by the others.

The check exits with status 0 only when no request fails. The output contains only
request names, statuses, key paths, types and counts, and whether a cover was an image. It
never shows response values, response headers, your session id, book or file ids, cursors,
cover addresses, signed URLs or the hosts production lists. The one exception is the line
with the code to approve in a run with `--sign-in` (see "Signing in with the plugin's
client").

### Checking a download

`arts.files.link` has a side effect on your account: Litres counts every file link it
issues as one of the book's downloads, as when the reader downloads it. So it runs only
when you name it, and then exactly once:

```bash
NODE_USE_ENV_PROXY=1 npm run contract-check -- arts.files.link
```

It costs one download of the book it picks: the first book in your Recent list that the
reader can download as EPUB, a text book in Litres' own format that isn't DRM-protected.
If there is none, it fails with "no suitable book" before requesting any link. The fake
picks from its own books the same way.

It then fetches each file the way the reader does: without your session, following at
most five redirects, and reading only the start of the file. The report adds the file's
status, the number of redirects it followed, and whether it is an EPUB:

```
arts.files.link  production 200  fake 200  match (6 key paths compared)  (has side effects; sent once because you named it)
    file at payload.data.link: production 200 after 0 redirects, an EPUB; fake 200 after 0 redirects, an EPUB
```

The request passes only when the link responses match and both files are EPUBs.

### Signing in with the plugin's client

`--sign-in` checks the sign-in itself. Before the other requests, the check signs in to
production with the plugin's `client_id`, as the reader does, and to the fake alongside:

```bash
NODE_USE_ENV_PROXY=1 npm run contract-check -- --sign-in
```

It asks production for a device code and prints one line for you:

```
Approve the sign-in at https://lit.to/connect?code=K7PRZ2 (code K7PRZ2) within 15 minutes.
```

Open the link on your phone, or open `https://lit.to/connect` and type the code, and
approve it on Litres. The check polls production at the interval it gives, waiting
longer whenever a 429 says so, as the reader does. Then:

| Step | Compares |
|---|---|
| `oauth.token.pending` | production's first "authorization pending" answer with the fake's; not compared when you approved before the first poll |
| `oauth.token` | production's answer with the session with the fake's. A line under it, such as `refresh_token: production null, fake null`, gives the type each server sent, which tells whether the plugin's client has refresh tokens on without showing one |
| the registered requests | as in a run without `--sign-in`, with the session the sign-in got instead of your session file's |
| `auth.logout` | sign-out with that session, on both servers |
| `users.me.ended-session` | `GET /users/me` with the ended session, which both servers must refuse |

The run reads no session file, and it always ends by signing its session out, even when a
request fails, so it leaves no session behind on your account. If you deny the code, or it
expires, `oauth.token` fails with that reason, the check sends no request that needs a
session, and it exits with status 1. Signing in costs no download. The code and the link
are the only values the check prints; it never prints the device code, a token or a
session id.

`--sign-in` works with `--site` and `--target` like any run. Against the fake in LAN mode,
approve the code on the fake's own page, the link the check prints:

```bash
npm run fake -- --port 8787          # in another terminal
npm run contract-check -- --sign-in --target http://127.0.0.1:8787/foundation/api
```

### A Litres site

Every request goes to both servers with `Client-Host`, as the plugin sends it:
`www.litres.ru` unless you name another of the plugin's sites with `--site`. A named site
also moves production's side to that site's API address (see "API address"), so a run
checks that address, and your session on that site:

```bash
NODE_USE_ENV_PROXY=1 npm run contract-check -- --site litres.com
```

`--target` still picks the server. A host the plugin doesn't offer, such as `litres.de`,
ends the run before the check reads your session file or contacts a server. Files and
covers are fetched without `Client-Host`, `App-Id` or `Device-Type`, as the reader and the
browser fetch them.

### Another server

`--target <base URL>` checks another server instead of production, such as the fake in
LAN mode. Use a session file holding that server's session, since the session is sent
to the target:

```bash
npm run fake -- --port 8787          # in another terminal; note its session id
(umask 077; read -rs sid && printf '%s' "$sid" > /tmp/fake-sid)
npm run contract-check -- --target http://127.0.0.1:8787/foundation/api --sid-file /tmp/fake-sid
```

With `--site`, the requests carry that site instead, and the fake answers for it:

```bash
npm run contract-check -- --site litres.pl --target http://127.0.0.1:8787/foundation/api --sid-file /tmp/fake-sid
```

## Plugin versions

`version` in `litres.crosspoint-plugin/manifest.json` is what a reader sees when Plugin Hub
offers an update, so it says what the update asks of them. Every change that ships to readers raises
one part of it, the highest that applies:

- **MAJOR** when a reader has to act after updating, or loses something the previous
  version kept: signing in again, choosing the Litres site again, books landing in another
  folder or under another file name, or the plugin needing firmware the previous version
  didn't. A change to the file name downloaded books get takes 1.4.2 to 2.0.0, since a
  book downloaded again lands next to its old copy.
- **MINOR** when it adds something a reader can do: a list, search, a setting, a Litres
  site. A new list takes 1.4.2 to 1.5.0, even if the change also fixes something.
- **PATCH** for everything else: fixes and wording, with the same features and the same
  files on the card. A fix for a download error takes 1.4.2 to 1.4.3.

Choosing the Litres site again is the line for settings: an update on the reader already
resets the others, and only the site comes back.

Until the first public release, the version stays below 1.0.0, and a change that would
raise MAJOR raises MINOR instead: the file name change above takes 0.11.0 to 0.12.0. The
first public release ships as 1.0.0.

A version has digits only: three numbers without leading zeros, such as `0.11.0`, with no
`v`, no `-rc.1` and no fourth part. The firmware never offers an update to any other form,
so there are no pre-release versions. Try an unreleased build from its branch instead, in
the simulator or on a reader.

The pull request check accepts only the next version after the base branch's: one part
raised by one, and the parts after it set to 0. From 0.11.0, that's 0.11.1, 0.12.0 or
1.0.0. A pull request that changes only the READMEs in the plugin's folder keeps the version.
`DETAILS.md` counts as a change: Plugin Hub shows one for each version, and never updates it.
A base branch without the plugin's manifest accepts any version: only the change that named
the folder `litres.crosspoint-plugin/` had such a base.

## The user guide

Users read `README.md` in the plugin's folder, or `README.ru.md`, the same guide in Russian. A
change to one goes into the other. `test/readme.test.mjs` fails when they have different
headings, lists, files, links or names from the card, but it can't tell whether a sentence
was translated.

The Russian guide names the reader's menus as CrossPoint's Russian interface does, in
`lib/I18n/translations/russian.yaml` of the firmware, and the card's buttons, shelves and
messages as the Russian card does. The test looks each name up in the card's own table (see
[The card's text](#the-cards-text)), and also fails when the card's English text is left in the
Russian guide. The plugin's lists, Plugin Hub and CrossPoint's web UI are in English, so the
guide gives those names in English, with a translation in brackets.

`DETAILS.md` is what Plugin Hub shows before an install, in both languages. The Hub shows only
headings, one-line list items, paragraphs and bold text, and refuses more than 16 KB.

## Continuous integration

`.github/workflows/ci.yml` runs the checks on GitHub Actions for every pull request, on the
result of merging it into its base branch, for every push to `main`, and when another
workflow in this repository calls it. It needs no secrets and never contacts Litres. Its
jobs:

- **test**: `npm test`, on the Node release the runner ships, which its log shows first.
  The project names no Node version, so the tests follow the runner when GitHub moves it
  on. They run offline, as they do locally, behind a proxy at `127.0.0.1:9` that isn't
  there: the fake answers on loopback, and a request to anywhere else fails.
- **openspec**: installs the pinned OpenSpec CLI, and runs the OpenSpec check below.
- **plugin-version**: on pull requests only, the plugin version check below, against the
  base branch as it is now. Pushes to `main` and calls skip it, since the pull request
  checked the change already.
- **tracked-paths**: the tracked-paths check below.
- **checks**: passes when every other job passed or was skipped, and fails when any failed
  or was cancelled. It's the one job a ruleset needs to require.

A new push to a pull request cancels the run for its previous commit, and every job stops
after 10 minutes. While the repository is private, the checks show on each pull request
without being required: requiring them needs a public repository, or GitHub Pro.

Two checks stay local. The contract check needs your Litres session, and refuses to run
when `CI` is set. The simulator check needs a native build, SDL2 and Chrome, and its key
presses are timed.

### Running the checks locally

```bash
git fetch origin
npm run ci
```

runs the three repository checks the workflow runs, and reports each one:

- **plugin-version**: a change to any file under `litres.crosspoint-plugin/` other than its
  `README.md` and `README.ru.md` needs the next version in its `manifest.json`, as "Plugin
  versions" describes.
  The check compares your branch's commits with `origin/main`: it counts the files your branch
  changed since it left `main`, and compares your version with `main`'s. Uncommitted edits
  don't count. `--base <ref>` compares with another branch or commit instead, such as
  the branch a stacked pull request targets:
  `npm run ci -- plugin-version --base origin/<that branch>`.
- **tracked-paths**: every tracked file sits under one of the project's top-level entries:
  `.claude`, `.github`, `dev`, `docs`, `litres.crosspoint-plugin`, `openspec`, `test`,
  `LICENSE`, `README.md` and `package.json`. To add an entry, add it to `TOP_LEVEL` in
  `dev/ci/tracked-paths.mjs` in the same pull request.
- **openspec**: `openspec validate` on the main specs and on each change in
  `openspec/changes/` that has delta specs, in strict mode, and on the archived changes.
  Backlog proposals, without delta specs, are skipped. Two things pass that the CLI
  rejects, and the check prints each one:
  - a requirement longer than 500 characters that `LONG_REQUIREMENTS` in
    `dev/ci/openspec.mjs` names. Any other fails: shorten it, moving detail into its
    scenarios, or name it there in the same pull request;
  - an archived change's open tasks, when all of them sit under a heading such as
    `## 7. For the developer`, for what only the developer can do, such as a check on a
    real reader. Any other open task fails.

`npm run ci -- <check> ...` runs only the checks named, such as
`npm run ci -- plugin-version tracked-paths`. Every check runs even after one fails, and
the command exits with 1 if any did.

The OpenSpec check needs the OpenSpec CLI that the workflow installs, 1.14.1, as `openspec`
on your PATH. Another version judges the specs differently, so the check stops and gives
the command for this one:

```bash
npm install --global --ignore-scripts @fission-ai/openspec@1.14.1
```

### The firmware watch

A second workflow, `.github/workflows/firmware-watch.yml`, opens an issue for each
CrossPoint release past the pinned firmware. It runs daily and by hand, never for a pull
request, and its token can only read the repository and write issues. See "Re-checking
against newer firmware".

## Releasing

A release is a version of the plugin that users install from CrossPoint's
[Plugin Hub](https://github.com/crosspoint-reader/crosspoint-plugin-hub). Nobody has to add
Litres to the Hub: every few hours a workflow there looks for plugins on GitHub, following
the Hub's [contract](https://github.com/crosspoint-reader/crosspoint-plugin-hub/blob/main/PLUGIN_HUB_CONTRACT.md),
and lists each one whose repository:

- is public and has the topic `crosspoint-plugin`;
- has a latest GitHub release that is neither a draft nor a pre-release, tagged with the
  version in the plugin's manifest, such as `v1.0.0`;
- has exactly one top-level folder named `<name>.crosspoint-plugin` at that tag, whose
  `manifest.json` has the same `name`.

Users get the files the manifest's `files` lists, from the release's tag, never work in
progress on `main`. `test/package.test.mjs` holds the repository to the folder, the name and
the list of files. On the reader the plugin's folder is `litres`, after the name.

### The release gate

Release a version only once each of these has passed at the commit that sets it, and
record each outcome in the change that releases it:

| Check | Who runs it | What it costs |
|---|---|---|
| `checks` in the CI workflow, green on the commit once it is on `main` (see "Continuous integration") | GitHub | nothing |
| `npm test`, offline (below) | anyone | nothing |
| `npm run simulator:check` | anyone with the simulator set up | nothing: it talks only to a fake |
| `NODE_USE_ENV_PROXY=1 npm run contract-check -- --sign-in`, approved on your phone, with every request matching | the developer | no download; it signs its session out at the end |
| `NODE_USE_ENV_PROXY=1 npm run contract-check -- --site <host>` for each of the six sites, with your session file, every request matching | the developer | nothing |
| a sign-in on a real reader (below) | the developer | one download of one book |

To run the tests offline, point every proxy at a closed port, so any request that leaves
the machine fails:

```bash
NODE_USE_ENV_PROXY=1 HTTP_PROXY=http://127.0.0.1:9 HTTPS_PROXY=http://127.0.0.1:9 \
  NO_PROXY=127.0.0.1,localhost npm test
```

**On a real reader.** Plugin Hub can't install a version before it is released, so copy the
files of `litres.crosspoint-plugin/` into `/.crosspoint/plugins/litres/` on the reader's SD
card yourself, with a card reader or through the web UI's Files page, replacing any older
copies. Then, with the shipped `config.json`:

1. Open Litres on the reader. Scan the QR code with your phone, note where `lit.to/connect`
   leads, and approve the code on Litres.
2. The reader shows the three lists. Download one book from Recent.
3. Open the Litres card on the web UI's Plugins page: it says who is signed in.
4. Look at your Litres account's list of devices: is the reader there, and under what name?
5. Press **Sign out** on the card, and look at the devices again.
6. Open Litres on the reader: it must ask you to sign in again.

The Hub's [publishing guide](https://github.com/crosspoint-reader/crosspoint-plugin-hub/blob/main/docs/BUILD_AND_PUBLISH_EXTENSIONS.md)
asks for a test with buttons and one by touch. If you have a reader with a touch screen, open
the lists and download the book on it by touch.

If the devices list shows something other than what the README's "Signing out" says, fix
both READMEs before releasing.

### Publishing

Once the gate has passed, and the commit that sets the version is on `main`:

1. Once only: make the repository public, then give it the Hub's topic:

   ```bash
   gh repo edit georborodin/litres-crosspoint --add-topic crosspoint-plugin
   ```

   Going public shows the whole history: every commit with its author's email address, the
   issues and pull requests, and the notes in `openspec/`. Look at them first. Look also
   whether the Hub's [catalog](https://raw.githubusercontent.com/crosspoint-reader/crosspoint-plugin-hub/main/catalog.json)
   has another plugin named `litres`: it lists neither of two plugins with one name.
2. Make a ZIP of the plugin's folder at the commit the gate passed at, for people who copy it
   to the SD card by hand. Then publish the release on that commit with the ZIP attached,
   tagged with the version in the plugin's manifest, and with notes that say what's new for
   people who use the plugin:

   ```bash
   git archive --format=zip --prefix=litres.crosspoint-plugin/ \
     -o /tmp/litres-1.0.0.crosspoint-plugin.zip <commit>:litres.crosspoint-plugin
   gh release create v1.0.0 /tmp/litres-1.0.0.crosspoint-plugin.zip --target <commit> \
     --title 'Litres 1.0.0' --notes 'The first public release.'
   ```

   Plugin Hub doesn't use the ZIP: it installs the files from the tag. "Installing by hand" in
   the user guide sends people to the latest release for it, so attach one to every release.
3. Wait until the Hub's catalog has the version. Its workflow is scheduled every four hours
   but often runs later, so give it half a day. If the plugin doesn't show up, the log of
   the latest [Refresh Plugin Catalog](https://github.com/crosspoint-reader/crosspoint-plugin-hub/actions/workflows/refresh-catalog.yml)
   run says why it was skipped.
4. On a real reader, install Litres from Plugin Hub. Check that the installed files equal
   the tag's, and sign in once.

Never move a published tag or change what it holds: a reader that has the version isn't
offered it again. Publish a fix as the next version.

### A later release

Raise the version in the plugin's `manifest.json`, as "Plugin versions" describes, run the
release gate, then steps 2 to 4 of publishing. Plugin Hub offers the update to everyone who
has an older version.

An update from Plugin Hub's card in the web UI keeps the reader's `config.json`, while one on
the reader replaces it. So a new default in `config.json`, such as another `client_id`,
doesn't reach everyone by itself: have `plugin.js` write it to the installed file, as it does
with the Litres site.
