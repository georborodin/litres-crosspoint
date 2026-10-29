# Design

## Context

What Litres added on 2026-10-28 to `GET /users/me/arts`, `/users/me/arts/in-progress`, `/users/me/arts/finished` and `/users/me/arts/archive`:

- **The parameter.** `art_types`, optional, repeated once per value: `art_types=0&art_types=24`, never comma-joined. Each value is an art type's number, the same number each list item carries in `art_type`. Without it, every list answers exactly as before.
- **The filter.** A list keeps the types `art_groups` names that are also in `art_types`. Without `art_groups`, that is just `art_types`. So `art_types=0&art_types=24` gives books in Litres' own format and EPUB books, `art_groups=1&art_types=4` gives PDF books, and `art_groups=2&art_types=0` gives nothing.
- **Paging.** The filter applies before the page is cut, by cursor and by page number, so a page holds `limit` matching books whenever that many exist, and page N starts right after page N−1's last. Links keep both values: cursor links keep every parameter, and page links keep every parameter and move `page` to the end, for example `/api/users/me/arts?art_types=0&art_types=24&page_size=16&limit=17&page=2`.
- **Matching nothing.** 200 with `data: []`. Both links are null, except that in page mode page N > 1 links back to page N−1.
- **A refused value.** A value that isn't an art type's number, such as `maybe` or `2`, gets 422 `ParamValidationError` with the generic `detail` and one `error_descriptions` entry: `loc` `["query", "art_types", "0"]`, with the value's index as a string, `msg` "Input should be 0, 1, 4, 10, 11, 12, 16, 17, 18, 19, 22, 23, 24, 25, 26, 27 or 28" and `type` `enum`. Litres reads the page-number parameters before `art_types`: their errors come first in the same 422, and their rules between parameters answer before `art_types` is read.
- **Sign-in first.** Without a valid session, the lists answer 403 `PermissionMissing` as before, even when `art_types` is refused.
- **Before the deploy.** Litres ignores a parameter it doesn't know. A list asked for with `art_types` and no `art_groups` then holds every type the user owns, audiobooks included.

Litres built and tests the filter around the reader's exact requests: the four lists at `?art_types=0&art_types=24&page=1&page_size=16&limit=17`, and their page-2 links.

What each type means for the reader, whose file link asks for `extension=epub`:

| `art_type` | Kind | The reader's download |
|---|---|---|
| 0 | Litres' own format | An EPUB that Litres converts, seen in production since `add-reader-library` |
| 24 | EPUB book | The original EPUB |
| 4 | PDF book | Litres can count the download, then fails: there is no EPUB |
| 18 | Olesiejuk book, in Litres' text group | Fails the same way: Litres keeps no file it could serve as EPUB |

DRM-protected books are refused before any download is counted, whatever their type. A type filter can't tell them apart.

What the firmware does, at the pin and on CrossPoint's `develop`:

- It sends a list's URL as written, filling only its placeholders, so literal repeated keys reach Litres unchanged.
- It can't drop a list item, except one without a title, and it can't build one request from another's answer.
- 2xx is success, 401 and 403 show the sign-in screen, and anything else says the fetch failed.

What the plugin does now:

- `litres/device.json` asks for the four lists at `?art_groups=1&page={page}&page_size=16&limit={limit}`, so PDF books are listed.
- The web UI card asks for `art_groups=1` at 100 a page, and lists a book whose `art_type` isn't in its `EPUB_TYPES`, `[0, 24]`, as "Not available as EPUB".
- The fake filters the lists by `art_groups` only, and counts types 0, 4 and 24 as text books. Its request log keeps one value per query parameter (`Object.fromEntries`), so a repeated parameter shows only its last value.
- The contract check's `readerPage` and the simulator check's "reader lists" step expect `art_groups=1`.

## Goals / Non-Goals

**Goals:**
- No PDF book, nor any other book Litres can't deliver as EPUB, appears in the reader's four lists, and pages stay 16 books long.
- The reader switches only once every one of the plugin's API hosts takes `art_types`, and the contract check notices if one stops.
- The fake, the contract check and the simulator check follow the new requests.

**Non-Goals:**
- DRM-protected books, books Litres doesn't mark as the user's own, and pre-orders. They stay in the lists and still fail to download. A type filter can't express them, and they need a change of their own.
- The web UI card, which keeps `art_groups=1` and explains why it can't send a PDF book.
- Refusing `extension=epub` for a PDF before a download is counted. That would be Litres' decision, for every client.
- The fake's answer to an `art_groups` value it doesn't know, which matches nothing where production refuses it. It is unchanged.

## Decisions

### 1. The reader asks for `art_types=0&art_types=24`, without `art_groups`

All four lists in `device.json` get the same query:

- Recent: `{cfg.api}/users/me/arts?art_types=0&art_types=24&page={page}&page_size=16&limit={limit}`
- Reading now, Finished and Archive: the same on `/users/me/arts/in-progress`, `/users/me/arts/finished` and `/users/me/arts/archive`.

The values are the card's `EPUB_TYPES`. A test holds `device.json`'s values equal to them, so the reader lists exactly the books the card would send. The four URLs grow by 12 bytes each, to about 2.1 KB in all.

Alternatives considered:
- A. Keep `art_groups=1` beside `art_types`. On a host that doesn't take `art_types`, the reader would fall back to today's lists instead of listing every type. But the switch already waits for every host (§2), and a host that later lost the filter would bring PDF books back with nothing to show for it. The reader's request would also differ from the one Litres tests, and the later lists in `add-not-started-list` and `add-reader-search` are planned on the URL without `art_groups`.
- B. List more types, such as every text type but PDF. Type 18 has no EPUB either, and every other type is an audiobook, a podcast, a webtoon or a store's own format.
- C. A flag such as "EPUB only", or an exclude list. Litres chose a list of types.

### 2. All four lists switch at once, once every host takes `art_types`

`device.json` has one URL per list for every site, through `{cfg.api}`, so the switch can't go host by host. Before a host takes `art_types`, it would list every type there, audiobooks included, with no error. Selecting an audiobook would fail like a PDF. So the change lands only after the contract check's refused value (§4) gets 422 from production on each of the six API hosts in the card's `SITES`.

If a host stops taking `art_types` later, the fix is to restore `art_groups=1` in the four URLs until it takes it again. A reader with an older plugin keeps sending `art_groups=1`, which Litres answers as before.

### 3. The fake filters by `art_types` as production does

In `dev/fake-litres/routes/arts.mjs`, the four lists' shared `page()`:

- reads every `art_types` value and keeps a book only when its `art_type` is one of them, as well as matching `art_groups`, before either paging mode cuts the page;
- refuses a value that isn't one of production's art type numbers, which the fake lists next to its four `art_type` constants in `state.mjs`. Each refused value gets an entry in production's form, in the order sent;
- checks in production's order. After the session check, the page-number parameters' own errors and the `art_types` entries go into one 422, page-number entries first. Without page-number errors, the page-number rules between parameters answer next, and then the `art_types` entries alone.

The links need no change: both paging modes already copy the request's query, repeats included. A filter that matches nothing already gets an empty page with the links production gives.

The fake's data stays as it is. Its generated library already holds a PDF book and an EPUB book, and tests move the PDF into each list through the fake's state, as tests already move generated books. Adding a PDF book to the seeded library would shift every later seeded draw, and the card's tests with it.

The request log keeps `query` as it is, so no existing test changes. Each record gains `search`, the query string as sent, from which `new URLSearchParams(record.search).getAll('art_types')` gives every value in order.

Alternatives considered:
- A. Mirror only the success path. The contract check's refused value compares the 422's shape, so the fake needs it.
- B. Turn repeated parameters in `query` into arrays. A value would then be a string or an array, for every consumer of the log.

### 4. The contract check sends the reader's requests and a refused value

In `dev/contract-check/registry.mjs`:

- `readerPage` gives `?art_types=0&art_types=24&page=N&page_size=16&limit=17`. The reader's four lists, with and without a session, and their page 2 keep their names. The requests that take the first book of Recent take it from the reader's page 1, as before.
- `users.me.arts.unknown-art-type` sends `/users/me/arts?art_types=maybe&limit=1` with a session. Both servers answer 422 once production takes `art_types`. Before that, production answers 200, so the status mismatch fails the run. This is the gate of §2. The developer runs it with each of the six sites.
- The card's requests keep `art_groups=1`.

The reader's list requests can't serve as the gate. Before the deploy production answers them 200 with every type, and a list of every type has the same shape as a list of two.

Alternatives considered:
- A. Check that no item in production's lists has an `art_type` other than 0 or 24. It proves something only when the developer's list holds a PDF book within the page, and the check compares shapes and prints no values.

### 5. The simulator check reads both values

In `dev/simulator/check.mjs`, "reader lists" compares, for each list request, `art_types`' values from the log's `search` and the absence of `art_groups`, beside the page, page size, limit and session it already checks. A request asked for without the two types fails the step, naming the list. "reader download" fetches the first Recent book from the fake with the reader's new query, so it expects the book the reader shows first.

### 6. The README

- "What it does" says the reader shows books in Litres' own format and EPUB books, and that audiobooks and PDF books aren't listed.
- "Your books" says the same of the four lists, and that the web UI card lists PDF books, marked "Not available as EPUB".
- "Your whole library in the web UI" says the card lists PDF books too.
- "Known gaps" drops the PDF bullet and keeps the missing search and DRM-protected books.

The manifest moves to 0.10.0, the next minor version.

## Risks / Trade-offs

- [A host doesn't take `art_types` yet when the change is ready] → The change waits. Every host has to answer the refused value with 422 before it lands (§2).
- [A host stops taking `art_types` after the release] → The reader lists every type there, audiobooks included. Selecting a book of another type fails, and can use up one of its downloads. The contract check's `users.me.arts.unknown-art-type` fails on that host. Restore `art_groups=1` until it's fixed.
- [A book in Litres' own format has no EPUB conversion] → Still listed, and its download fails, as today. Litres has always delivered one in the cases seen, but nobody has checked every book.
- [A list holds mostly PDF books] → Litres reads further to fill a page. It is bounded by the user's own list, as `art_groups=1` is today, and it's Litres' to watch.
- [Edits the same files as `add-not-started-list`, `add-reader-search` and `fix-simulator-request-race`] → They land one after the other, and the second rebases. `litres/manifest.json` takes the next minor version after whichever lands first. A list or search added later carries the same `art_types`.

## Migration Plan

- Build and test everything against the fake. Nothing needs production until the gate.
- The developer runs `users.me.arts.unknown-art-type` with each of the six sites. Every one must get 422 from production. Then the full contract check for the default site and for litres.com, and the reader against production on the simulator.
- Ships with the plugin's next version. Nothing on the SD card changes, and the session is kept.
- Rollback: restore the four URLs to `?art_groups=1&page={page}&page_size=16&limit={limit}`. Litres answers them as before.

## Open Questions

- When production takes `art_types` on all six API hosts. Litres added it on 2026-10-28, and the gate in §2 answers this.
