# Design

## Context

What production does since 2026-10-22, on `GET /users/me/arts`, `/users/me/arts/in-progress`, `/users/me/arts/finished` and `/users/me/arts/archive`:

- **Two modes.** A request with neither `page` nor `page_size` pages by cursor, exactly as before: `limit` 1–100, 10 by default, and the `after` or `before` cursor. A request with either one pages by page number.
- **Parameters.** `page` is 1 to 10 000 and `page_size` 1 to 100, and they go together. `limit` keeps its bounds, defaults to `page_size`, and can't be less than it. `after` and `before` can't come with them.
- **The window.** Page N holds the list's books from position (N−1)·`page_size`, `limit` of them, and exactly as many as are left when fewer are. With `limit` = `page_size` + 1, a page holds `page_size` + 1 books whenever more books exist past it, and the next page starts at that extra book. Every filter applies before the window is cut, and each book appears once, at its first position in the list's order.
- **Links.** `payload.pagination.next_page` is the request's path and query with `page=N+1`, set only when more books exist past page N. `previous_page` has `page=N-1`, from page 2 on. A page past the end answers 200 with no books and no next page.
- **Errors.** A `page`, `page_size` or `limit` that isn't a whole number in range gets 422 `ParamValidationError`, with the generic `detail` and an `error_descriptions` entry per parameter: `loc` `["query", "<name>"]`, a `msg` and a `type`. Then, in this order, 422 `ParamValidationError` with only a `detail`:
  1. a cursor with page parameters: "Unable to determine pagination type. Use either page pagination params or cursor pagination params, not both";
  2. `page` without `page_size`, or the reverse: "page and page_size must be passed together";
  3. `limit` below `page_size`: "limit must be greater than or equal to page_size".
- **Sign-in first.** Without a session, or with one Litres doesn't know, the lists answer 403 `PermissionMissing` as before, even when the page parameters are invalid.
- **Page shifts.** When a list changes between two requests, for example after a purchase, or a book read on another device moving to the top of Reading now, a book at a page boundary can repeat or be skipped.

What the firmware does, the same at the pin (`26ccbe28`) and on CrossPoint's `develop` of 2026-10-22:

- It fills `{page}` (from 1) and `{limit}` (`page_size` + 1) into the browse URL. It clamps `browse.page_size` to 1–16, and has no `{page_size}` placeholder: an unknown placeholder goes out as literal text.
- It shows `page_size` books, drops items without a title, and offers a "Next Page" row when more than `page_size` titled items came back. Past page 1 a "Previous Page" row comes first. Either row fetches page N±1. It never reads the response's `pagination`.
- 2xx is success, 401 and 403 show the sign-in screen, and anything else says the fetch failed.
- Moving through the rows wraps around: from the first row, Up reaches the last, which is "Next Page" when there is one. After a page loads, the first row is selected, which is "Previous Page" past page 1.

What the plugin does now:

- `litres/device.json` asks for each list at `?art_groups=1&limit=16` with `browse.page_size` 16. Litres answers at most 16 books by cursor, so the firmware's extra row never comes and no list has a next page.
- The web UI card pages by cursor at 100 per page, and keeps doing so.
- The fake pages only by cursor, and clamps `limit` to 1–100 where production refuses it.
- The contract check sends the reader's four list requests with and without a session.

## Goals / Non-Goals

**Goals:**
- Every book in each of the four lists is reachable on the reader, a page at a time, forward and back.
- The fake and the contract check follow production's page-number mode, and the contract check notices if production stops paging by page number.

**Non-Goals:**
- Search on the reader; `add-reader-search` reuses this paging.
- The card's paging, which follows cursors.
- Keeping pages steady while a list changes; Litres can't with page numbers.
- A page size other than 16.
- The fake's cursor-mode `limit` clamp.

## Decisions

### 1. The reader asks for `page={page}&page_size=16&limit={limit}`

All four lists in `device.json` get the same query:

- Recent: `{cfg.api}/users/me/arts?art_groups=1&page={page}&page_size=16&limit={limit}`
- Reading now, Finished and Archive: the same on `/users/me/arts/in-progress`, `/users/me/arts/finished` and `/users/me/arts/archive`.

`page_size=16` is literal text, since the firmware has no placeholder for it, and matches `browse.page_size` 16. The two must stay equal: a larger number in the URL than the firmware uses gets 422 for `limit` below `page_size`, so every list fails, and a smaller one makes pages overlap. A test holds every browse URL's `page_size` equal to `browse.page_size`, and `browse.page_size` at most the firmware's 16.

`{limit}` asks for one book more than the page shows. Litres sends it only when the next page exists, and the next page starts at it, so "Next Page" shows exactly when there is one.

Alternatives considered:
- A. Without `limit`: it defaults to `page_size`, so no page ever holds the extra book and no list shows "Next Page".
- B. A smaller page, such as 8: more pages to step through. 16 keeps the lists' first screens as they are, and is the most the firmware shows.

### 2. All four lists move at once, with no fallback

Production pages every list by page number, so all four switch together. `device.json` can't fall back: it has no logic. If production stopped paging by page number, it would ignore `page` and `page_size`, answer every page with the list's first 17 books, and the reader would offer "Next Page" onto the same books again. The contract check's refused page number (§4) catches that, and the fix would be to restore the old URLs.

A reader with an older plugin keeps sending `?art_groups=1&limit=16`, which production answers as before.

### 3. The fake pages by page number as production does

`dev/fake-litres/routes/arts.mjs` gets production's page mode next to its cursors, on all four lists:

- the same mode selection, bounds, defaults and window, with each list's books in its own order after the `art_groups` filter;
- links built as production builds them: the request's query with `page` moved to the end, every other parameter kept in order, repeated ones included;
- production's errors: type and range errors with `error_descriptions` entries in the order production declares the parameters (`limit`, `page`, `page_size`), with pydantic's `msg` and `type`, then the three cross-parameter rules with production's `detail`, in production's order. `after` or `before` sent empty counts as not sent, as in production.

The fake's lists hold each book once, so production's one-book-once rule needs nothing. Cursor mode is left as it is, including its `limit` clamp: a page-number request with `limit` 0 or 101 gets production's 422, while a cursor request still gets the clamped page. Neither the plugin nor the contract check sends such a cursor request.

Alternatives considered:
- A. Mirror only the success path. The contract check's refused page number compares the error's shape, so the fake needs the error too, and tests of the reader's mistakes are easier against real errors.

### 4. The contract check sends the reader's pages and a refused page number

In `dev/contract-check/registry.mjs`:

- Each of the reader's lists is sent as the reader sends page 1, `?art_groups=1&page=1&page_size=16&limit=17`, with and without a session, under the existing names, which replaces the `limit=16` requests the reader no longer sends.
- Each list's page 2 is sent with a session, as `users.me.arts.page-2` and its siblings. When a production list holds 16 books or fewer, page 2 is empty there, and the item paths are listed as not compared, as for any empty production list. The fake's Reading now, Finished and Archive hold fewer than 16 text books, so their page 2 is always empty in the fake. When the developer's lists are longer, production's item paths there would each be listed for information, some 135 lines a list; instead, the check counts production's paths below a list the fake returned empty on one line, as it does the other way. They never failed a request, so only the output changes.
- `users.me.arts.page-zero` sends `?art_groups=1&limit=1&page=0&page_size=16` with a session. Both servers answer 422 with `error_descriptions`. Production answered 200 before it paged by page number, since it ignored both parameters, so a status mismatch here means production stopped.
- The requests that take the first book in Recent take it from the reader's page 1.

A test renders `device.json`'s four URLs, the way the harness renders them for pages 1 and 2, and holds them equal to the registry's paths, so the check keeps sending what the reader sends.

Alternatives considered:
- A. Keep the `limit=16` requests as well. The reader doesn't send them any more, and the card's cursor requests at 100 still cover cursor mode.
- B. A value-level probe, such as page 2's first book differing from page 1's. The check compares shapes only and prints no values; the status probe needs neither.

### 5. The simulator check goes to Recent's page 2 and back

In "reader lists", Recent is opened, then Up selects "Next Page" and Enter loads page 2. Enter then selects "Previous Page", the first row, and loads page 1 again. Back returns to the lists, and the other three open as before. The step passes only when the fake saw Recent's pages 1, 2 and 1, then each other list's page 1, each with `page_size=16`, `limit=17`, the session and `Client-Host: www.litres.ru`. The check's fake has 150 generated books, so Recent spans nine pages. A screenshot of page 2 is saved.

### 6. The README

- "What it does" says 16 books a page instead of 16 books each.
- "Your books" says how to page, with "Next Page" after the books and "Previous Page" before them, and that a book can repeat or be skipped at a page boundary when the list changes while you page, with reopening the list as the way to start over.
- "Your whole library in the web UI" no longer says the reader's lists hold 16 books.
- "Known gaps" keeps the missing search, and drops the 16-book lists.

## Risks / Trade-offs

- [A list changes while the user pages] → A book can repeat or be skipped at a boundary. The README says so, and reopening the list starts from page 1.
- [Production stops paging by page number] → Every page repeats the first, with a "Next Page" row. The contract check's `users.me.arts.page-zero` fails on status; restore the old URLs until it's back.
- [The literal `page_size` drifts from `browse.page_size`] → A test holds them equal.
- [Litres reads every book before a page to cut it] → Its cost grows with the page number, bounded by the user's own list. Litres' to watch; the reader's pages are small.
- [Edits the same files as `prepare-release` and `move-library-refresh-upstream`] → They land one after the other, and the second rebases. `litres/manifest.json` takes the next minor version after whichever lands first.

## Migration Plan

- Ships with the plugin's next version. Nothing on the SD card changes, and the session is kept.
- Rollback: restore the four URLs to `?art_groups=1&limit=16`. Production still answers them as before.
