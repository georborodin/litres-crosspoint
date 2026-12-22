# Design

## Context

What the plugin does with the archive, on `main` since `exclude-pdf-books` (#32) and `move-to-crosspoint-2-1` (#34):

- `litres/device.json` offers four lists. The fourth, Archive, asks for `{cfg.api}/users/me/arts/archive?art_types=0&art_types=24&page={page}&page_size=16&limit=17`.
- The web UI card in `litres/plugin.js` loads "my books" and then the archive, both at `art_groups=1&limit=100`, from `LISTS`, whose entries carry `archived: false` and `archived: true`. `toBook(item, archived, api)` keeps that flag on each book. Then Reading now and Finished, from `READING_LISTS`, mark the books already in the library by id, and skip any other.
- `shelfOf()` puts an archived book on Archive whatever its reading state, and otherwise a finished one on Finished, one being read on Reading now and the rest on Not started. `SHELVES` offers All, Reading now, Not started, Finished and Archive. `rowHtml()` adds "(archived)" after the author. Recently acquired is the library's order: "my books", then the archive.
- The README describes four lists, the Archive shelf, "(archived)", a library with archived books included, Not started as the books "outside the archive", and Recently acquired as "then the archive".

What Litres does, as the plugin relies on it:

- "My books", `GET /users/me/arts`, leaves archived books out, and `GET /users/me/arts/archive` holds them, most recently archived first (`add-reader-library`, `add-web-library`).
- `GET /users/me/arts/in-progress` and `/users/me/arts/finished` hold the books being read and finished, most recently read first.

Whether Reading now and Finished hold archived books:

- **The fake's model.** `dev/fake-litres/state.mjs` gives each book one reading state: not started, being read, finished or archived. Its comment says so: "In the fake, an archived book is neither being read nor finished." So in the fake an archived book is in neither in-progress nor finished, as it isn't in "my books". `docs/development.md` describes the four states the same way, and `enrich-web-library` noted the same. The fake was built to answer like production, and production has shown nothing against this.
- **Production, as far as it has been seen.** `enrich-web-library`'s task 1.1, on 2026-10-12, found the developer's archive empty, so whether Reading now or Finished can hold an archived book "couldn't be seen". On 2026-12-22 the contract check, with the developer's session, sent the card's four list requests to production for litres.ru: `users.me.arts.archive.library` matched with 8 key paths compared and 135 not compared below a list production returned empty, so the archive is still empty. Reading now held books, and Finished none. The account can't confirm the model, and the check compares shapes only, so it couldn't tell even with an archived book. Confirming it takes an account with a book that is both being read and archived (task 8.1).
- **The firmware.** `device.json` can't drop items from a list. Whatever Litres lists in Reading now and Finished, the reader shows.

So a user who archives a book they are reading sees, by the fake's model, the book leave Reading now on the reader. On the card it leaves the library, and every shelf with it.

## Goals / Non-Goals

**Goals:**
- No archived book on the reader or on the card. The reader offers three lists, and the card neither loads nor shows the archive.
- The reader and the card agree about archived books, and the README says plainly what a user sees, and how to get a book back.
- No code is left that only served archived books.
- The fake, the contract check and the simulator check follow the plugin.

**Non-Goals:**
- The fake's archive list. It stays, because it models production, and its own tests stay with it.
- Archiving a book or taking it out of the archive from the plugin. That stays on Litres.
- A book read through a subscription, which Litres can list in Reading now but not in "my books". The reader shows it, and the card leaves it out, as before.
- Filtering archived books out of Reading now or Finished on the reader, should Litres list them. Litres has no parameter for that that the plugin knows of, and `device.json` can't drop items.

## Decisions

### 1. The reader offers three lists

`browse.lists` in `device.json` keeps Recent, which uses `browse.url`, Reading now and Finished. The Archive entry goes, which makes the file 131 bytes smaller, 1,979 bytes in all. The three URLs stay exactly as `move-to-crosspoint-2-1` left them, with a literal `limit=17`.

### 2. The card's library is "my books" alone

In `litres/plugin.js`:

- `LISTS` gives way to one path, "my books", which the load fetches as before, page by page, before Reading now and Finished. The archive's request goes, so the card sends one list fewer for each load.
- `toBook(item, api)` loses its `archived` argument, and a book its `archived` field.
- `SHELVES` loses Archive. `shelfOf()` loses its first rule: a finished book goes on Finished, one being read on Reading now, and the rest on Not started.
- `rowHtml()` loses "(archived)".
- The comments on the library, the sort orders and the shelves stop naming the archive. `loadReadingList()` says that a book outside "my books" is skipped, which covers both an archived book and one read through a subscription.

Every other part of the card stays: the paging, the page file, the failures, the reasons a book can't be sent, the covers, the details, the sends and the site.

Alternative considered: keep loading the archive and hide it. It would spend a device request, about two seconds, on books the card never shows.

### 3. A book in Reading now or Finished that the user archived

The card shows only books of "my books", and Litres' Reading now and Finished lists only mark them. A book those lists hold that "my books" doesn't is on no shelf. That rule is already there for a book read through a subscription, and it now covers an archived book too.

By the fake's model, Litres lists an archived book in neither Reading now nor Finished. Then the reader and the card agree: neither shows the book anywhere, and taking it out of the archive brings it back on both, in Recent and in whichever of Reading now and Finished it belongs to. The README can say plainly that archived books don't show in the plugin.

Alternatives considered:

- A. Put the archived books that Litres lists in Reading now or Finished on the card's shelves of those names. The card would then match the reader even if Litres listed them. But by the fake's model the code would never run, it would bring back an archive-only path this change removes, and the card would show archived books, which the README says it doesn't.
- B. Put every book of Reading now and Finished on the card, subscription books included. That reverses `enrich-web-library`'s rule for books outside the library, which is a change of its own.

If task 8.1 finds that production lists archived books in Reading now or Finished after all, the reader shows them there and the card doesn't. A follow-up change then chooses between A and the README saying where archived books still show.

### 4. The README

- The intro says three lists. "What it does" says three lists, and that the card lists every text book except the archived ones. "Signing in" says the reader shows the three lists.
- "Your books" offers three lists, and drops the Archive list and Recent's line about it. A paragraph says that books moved to the archive on Litres show in none of the lists, Reading now and Finished included, nor on the card, and that taking a book out of the archive brings it back, the next time a list opens or the library loads. Back returns to the three lists.
- "Your whole library in the web UI" says the card lists PDF books, not archived ones. The rows lose "(archived)". The shelves lose Archive, and Not started is the books in neither Reading now nor Finished. Recently acquired is the books you got most recently first, as Litres lists them.

### 5. The fake

- The archive list stays, with its tests. It models production, and the contract check still compares the item shape that all four lists share, through the three the plugin sends.
- The generated book Litres doesn't mark as the user's own moves from the archive to "my books". It has been archived since `add-web-library`. Now that the card loads no archive, the book has to be in "my books" for the card to show "Not your own book" at all. The fake keeps four kinds the card can't send, all in "my books", and its archive keeps archived books, about a tenth of the rest.
- This changes the generated library a little. The book draws one value where it drew another, so it gets another title, and the archived books after it are archived a little later, in the same order. With 250 generated books, "my books" holds 231 text books, still three pages of 100, and the archive 22. With the simulator check's 150, "my books" holds 141 text books, still two pages.
- Archived generated books keep their English titles. They were English so the reader's Archive list could show them in its Latin-only menus. Drawing a script for them now would change every book drawn after them, so the comment says why they stay.
- A new test pages through all four lists and finds no archived book in the other three, the model decision 3 relies on.

### 6. The contract check

`users.me.arts.archive`, `users.me.arts.archive.signed-out`, `users.me.arts.archive.page-2` and `users.me.arts.archive.library` leave the registry. The `contract-check` spec settles this:

- Its coverage requirements each name a request the reader or the card sends, so that drift is caught before users meet it. Nobody meets the archive list once the plugin stops sending it.
- A run sends every registered request without side effects, and exits 0 only when all of them match. The spec has no request kept for information: production's extra key paths are reported for information, but not whole requests. Keeping the four would fail a run over a list nothing uses, or need a new mode and a new rule.
- The fake's archive list shares its handler and item shape with the three lists the check still sends, so a change to that shape still shows.

The test that holds the reader's requests to `device.json` then covers three lists. The docs' table and example output lose the four rows.

### 7. The simulator check

In `dev/simulator/check.mjs`:

- "reader lists" opens Recent, pages it to page 2 and back, and opens Reading now and Finished. Then Up from the picker's first row wraps around to its last row, which has to be Finished again: with an Archive list still there, the step fails, saying it asked for the archive. The firmware's lists wrap both ways, and the step expects exactly those requests, each with both `art_types` values.
- "web UI library" expects every page of "my books", then Reading now and Finished, and no archive request. The card's count is the fake's text books in "my books". A search for the last book of "my books" finds it, from the last page loaded, and a search for the most recently archived text book finds no row. Four shelves, with the fake's counts, and four kinds the card can't send, all in "my books" (§5).
- "web UI site" expects at least four list requests, two pages of "my books" and one each of Reading now and Finished, where it expected more than four.
- "Library before downloads" still puts the most recently archived text book at the SD card's root, a book neither side downloads or sends. It now finds it in the fake's state, since the card's library holds no archived book.

### 8. Version

`litres/manifest.json` goes to 0.12.0. The change touches `device.json` and `plugin.js`, and `move-to-crosspoint-2-1` took 0.11.0.

## Risks / Trade-offs

- [Production lists archived books in Reading now or Finished] → The reader shows them there and the card doesn't, and the README's "archived books don't show" is wrong for those two lists on the reader. Task 8.1 is the check. If it finds them, a follow-up change takes alternative A of decision 3, or says so in the README.
- [A user relied on the Archive list or shelf] → The README says how to get a book back: take it out of the archive on Litres. A reader with an older plugin keeps its Archive list until the update.
- [The card's counts drop by the archived books] → All counts "my books" alone, which is what the card now lists.
- [The generated library changes] → Tests and the simulator check work the fake's books out from its state, not from fixed titles or counts. The docs' counts move with it (§5).
- [Edits the same files as `add-not-started-list`, `add-reader-search` and the other open changes] → They land one after the other, and whichever lands second rebases. `litres/manifest.json` takes the next minor version after 0.12.0.

## Migration Plan

- Ships with the plugin's next version, 0.12.0. Nothing on the SD card changes, and the session and the chosen site are kept. The user's archive on Litres stays as it is.
- Rollback: put the Archive entry back in `device.json`, and the card's archive list, shelf and mark back in `plugin.js`, as in 0.11.0.

## Open Questions

- Whether production lists an archived book in Reading now or Finished. The fake says it doesn't, and task 8.1 asks the developer to confirm it.
