# Design

## Context

- `add-sign-in` left a `device.json` with one browse request (the Recent list) and no `download` block. The fake serves `GET /users/me/arts`, the contract check covers it, and the simulator check drives sign-in on both sides. The `device.json` checker models lists, search and paging, and downloads up to the file request.
- The firmware at the pinned commit (see `docs/development.md`), in the parts that shape this design:
  - `browse.lists` shows a picker of named lists. Each entry may override `url` and `body`. Everything else, including `items`, `fields` and `page_size`, is shared with `browse`. Back from a list returns to the picker.
  - The picker has its own sign-in gate. Without a token and with device-code `auth`, the reader requests a code at once instead of showing its sign-in screen, the one that says the user is not signed in and offers Sign in. With a token it shows the picker without sending a request. A 401 or 403 on a list shows the sign-in screen.
  - Items carry four fields, `title`, `author`, `id` and `url`, which download templates see as `{title}`, `{author}`, `{id}` and `{url}`.
  - A download with `url_path` sends one API request (the hop, at most 48 KB, with the manifest's headers) and reads the file URL at `url_path`. It then fetches the file with none of the manifest's headers, following up to five redirects. The file is staged in `<dest>.part` and replaces `<dest>` only when complete.
  - Any download failure shows "Download failed". A 401 on the hop doesn't sign the user out: only browse requests do that.
  - `dest_dir` is created when missing. The file name is the rendered `filename`, sanitized to 100 bytes with its extension kept and non-ASCII letters left as they are.
  - The reader never checks whether a file already exists: selecting a book always downloads it.
  - The reader's built-in UI font is Latin-only. Cyrillic rows render only with a selected SD-card font that has the 8, 10 and 12 pt sizes the menus use.
- Litres, as the plugin relies on it:
  - The four "my books" lists are `GET /users/me/arts` (by acquisition date, archived books left out), `GET /users/me/arts/in-progress` (started, unfinished, most recently read first), `GET /users/me/arts/finished` (most recently read first) and `GET /users/me/arts/archive` (most recently archived first).
  - All four take `art_groups` (`1` is text books, which includes PDF books), `limit` and cursors, and answer with the same envelope and item shape. Each item carries `release_file_id`, the id of the book's main file.
  - `GET /arts/files/{file id}/link?extension=epub` returns a signed, expiring link under `payload.data.link`, on `content.litres.ru`. The link needs no session.
  - Litres counts one download of the book for each link it issues, and refuses links with 401 once the book's downloads are used up. It refuses plain links for DRM-protected books.
  - Not verified yet: that the link yields an EPUB for every text book that isn't a PDF or DRM-protected, and whether the content host redirects. Tasks 3.4 and 8.3 settle both against production.

## Goals / Non-Goals

**Goals:**

- Lists and downloads that need nothing but `device.json`, checked offline by the checker against the fake, and on the simulator.
- No file link without a selection: browsing never uses up a download.
- A fake that serves lists, links and files as production does, as far as the plugin can tell. Then a production download is the only step that needs a real account.

**Non-Goals:**

- More than 16 books per list, and search. `add-web-library` covers the whole library.
- Skipping the download of a book that is already on the reader. The firmware can't check for the file. `add-web-library` asks before sending a book again.
- Leaving PDF and DRM-protected books out of the lists. `device.json` can't filter items. PDF books wait for the backlog change `exclude-pdf-books`.
- A metadata sidecar holding the Litres id next to each book. `add-web-library` decides how it recognises books on the reader, and nothing is released before it.
- Changes to the web UI card.

## Decisions

### 1. Four lists through `browse.lists`

| List | Request |
|---|---|
| Recent | `browse.url`, unchanged: `{cfg.api}/users/me/arts?art_groups=1&limit=16` |
| Reading now | `{cfg.api}/users/me/arts/in-progress?art_groups=1&limit=16` |
| Finished | `{cfg.api}/users/me/arts/finished?art_groups=1&limit=16` |
| Archive | `{cfg.api}/users/me/arts/archive?art_groups=1&limit=16` |

- **Why lists.** They are the firmware's way to offer server-side lists under one sign-in and one set of fields. Each list keeps `limit=16` and `page_size` 16, so the reader never offers a page 2 that would repeat page 1.
- **Order.** Recent comes first: it is the list 0.2.0 showed, and where a new purchase appears. The others follow the reading flow.
- **Titles.** In English, like the rest of the plugin.
- **The sign-in gate comes with them.** Signed out, opening the plugin now goes straight to the code, which is the `sign-in` delta. Signed in, the picker sends no request, so a revoked session is noticed when a list opens. The reader then shows its sign-in screen, as before.

Alternative considered: a setting on the web card that switches what the single list shows. Rejected: the user would have to leave the reader to change lists, and the picker is built in.

### 2. Downloads through the file-link hop

```json
"download": {
  "url": "{cfg.api}/arts/files/{id}/link?extension=epub",
  "headers": { "Session-Id": "{token}" },
  "url_path": "payload.data.link",
  "dest_dir": "/Litres",
  "filename": "{author} - {title}.epub"
}
```

`browse.fields.id` changes from `id` to `release_file_id`.

- **Why the file id goes in `id`.** The hop needs the file id, and nothing in this change needs the book's own id. A later change that does, such as one adding a sidecar, can move the file id to `url` then. Nothing is released before it, so the move costs nothing.
- **Why `extension=epub`.** The reader opens EPUB, and Litres converts its own-format books on request. Without the parameter, the link serves Litres' source format.
- **The session goes only to the hop.** After a `url_path` hop the firmware sends no headers with the file request. The signed link needs none, and the session never reaches the content host.
- **Refusals.** A 401 on the hop, such as the download limit, shows "Download failed" and keeps the session.

Alternative considered: map `release_file_id` to `url` now, keeping `{id}` for the book's id. Rejected: the firmware documents `url` as a direct file URL, so a file id there would mislead readers of the manifest.

### 3. Where books go and what they are called

- **Folder.** `/Litres` at the SD root, where the reader's file browser and a computer both show it. Hidden folders under `/.crosspoint` would keep books out of sight.
- **Name.** `{author} - {title}.epub`. Litres' classics often share a title, such as collections called "Stories" or "Poems". With the firmware's default `{title}.epub`, a second such download would overwrite the first. Author first also groups an author's books in the file browser.
- **Sanitizing.** The firmware replaces characters a file name can't hold with `_`, drops leading spaces and dots, and cuts the name at a whole character to 100 bytes, keeping `.epub`. Cyrillic letters take two bytes each, so about 45 of them fit.
- **No author.** An empty author gives `- Title.epub`. That is rare for text books, and accepted.

Alternatives considered: `{title} - {author}.epub`, which avoids the same collisions but scatters an author's books. Adding the Litres id makes names unique but unreadable.

### 4. Fake API: reading states and the three lists

- **States.** `state.mjs` gives each seeded book a reading state from the seed: not started, reading (with a last-read time), finished (with a last-read time) or archived (with an archive time). In the fake, archived books are neither reading nor finished. Reading, finished and archived each include an audiobook, and more than 16 text books stay out of the archive.
- **Item fields.** The fake sets `is_archived` and `read_percent` to agree with the state. Other fields stay as production's Recent list shows them.
- **Endpoints.** `routes/arts.mjs` serves all four lists from one handler, given each list's members and order. The cursor becomes base64 of a position in that list's own order, which generalizes today's cursor. `GET /users/me/arts` now leaves archived books out, as production does by default.
- **Per-list differences.** If the contract check shows production's items differ between lists, such as a field one list leaves empty, the fake mirrors that per list.

### 5. Fake API: file links, files and the download limit

- **Routes.** A new `routes/files.mjs` adds `GET /arts/files/:fileId/link` to the API router and `GET /files/:token` to the pages router, outside the base path like `/connect`.
- **Link checks, in production's order:**

  | Case | Answer |
  |---|---|
  | Unknown file id, with or without a session | 404 `ResourceNotFoundByID`, code `FILE_NOT_FOUND` |
  | No valid session | 401 `Unauthorized`, code `ANONYMOUS_ACCESS_DENIED` |
  | A book the user doesn't own | 401 `Unauthorized`, code `USER_ART_NOT_FOUND` |
  | Downloads used up | 401 `Unauthorized`, code `DOWNLOAD_LIMIT_EXCEEDED` |

  The session is checked in the handler, since the router's gate answers 403. Errors carry `title`, `detail` and `code` where production does.
- **The link.** `http://<Host>/files/<token>`, where the token is random and stands for the user, the book and the requested extension. Links stay valid while the fake runs.
- **Counting.** Each issued link counts one download of the book for the user. The `downloadLimit` option sets a limit, with none by default. `fake.files.downloads(bookId, user?)` returns the count, and `fake.files.epub(book)` the bytes the fake serves for a book, so tests and the simulator check can compare a downloaded file.
- **The file.** `application/epub+zip`, built in memory for the book:
  - a ZIP with stored entries, `mimetype` first, then `META-INF/container.xml`;
  - an OPF with the title, author, language and identifier;
  - a navigation document, and one XHTML page with the title, the author and one invented sentence.

  Fixed timestamps make the bytes depend only on the book. The CRC-32 is a few lines of code, because `zlib.crc32` needs Node 22.2. A link requested without `extension=epub` serves 404, since the fake has no other format.

Alternative considered: answering the link with a redirect, as a content host might. Not until production is seen to redirect (task 3.4). The firmware and the checker follow redirects either way.

### 6. Contract check

- **New entries:**

  | Name | Request | Side effects |
  |---|---|---|
  | `users.me.arts.in-progress` | `GET /users/me/arts/in-progress?art_groups=1&limit=16`, with a session | no |
  | `users.me.arts.in-progress.signed-out` | the same, without a session | no |
  | `users.me.arts.finished` | `GET /users/me/arts/finished?art_groups=1&limit=16`, with a session | no |
  | `users.me.arts.finished.signed-out` | the same, without a session | no |
  | `users.me.arts.archive` | `GET /users/me/arts/archive?art_groups=1&limit=16`, with a session | no |
  | `users.me.arts.archive.signed-out` | the same, without a session | no |
  | `arts.files.link.unknown-file` | `GET /arts/files/2147483647/link?extension=epub`, without a session | no |
  | `arts.files.link.signed-out` | the reader's link request for the first book in Recent, without a session | no |
  | `arts.files.link` | the reader's link request for a real book, with a session | yes |

- **The unknown file id.** `2147483647` lies well beyond the file ids production returns today. Apply confirms once that production answers 404, and picks another id if not. The request goes without a session, so even an existing id couldn't count a download.
- **Real books.** Two entries need a file id from the developer's library. Two registry features serve them, both inside `run.mjs`, so no value reaches the output:
  - `resolve` builds the path from a side-effect-free request sent with the session, `GET /users/me/arts?art_groups=1&limit=16`, and a rule for picking the item. Each server resolves against its own library, and the path becomes `/arts/files/<release_file_id>/link?extension=epub`.
  - `follow` names the response field holding a URL, `payload.data.link`. The check fetches it as the reader fetches a file: without the session, following at most five redirects. It reads only the start of the body, and reports the status, the number of redirects and whether the body is an EPUB: a ZIP whose first entry is a stored `mimetype` file holding `application/epub+zip`.
- **Picking the book.** `arts.files.link.signed-out` takes the first item and sends the link request without a session. It is reported as not compared when production's Recent list is empty. `arts.files.link` takes the first item with `art_type` 0 (Litres' own format) and `is_drm` false. Without one, it fails with "no suitable book" before any link is requested.
- **Empty production lists.** `compareShapes` puts fake-only paths below a list that production returned empty into a not-compared group, which doesn't fail the request. The report gives them one line with their count. The four lists share one item shape, and Recent usually has items, so little goes unchecked.

### 7. The `device.json` checker

- **The picker's sign-in gate.** `browse()` with lists, no list chosen and no token returns `{state: 'signing-in'}` when the manifest has device-code `auth`, and `{state: 'signed-out'}` otherwise. `browse({list})` without a token stays `signed-out`, since a list request shows the sign-in screen.
- **Whole downloads.** `download(item)` now fetches the file as the firmware does:
  - it follows at most five redirects;
  - it sends the manifest's headers only without `url_path`, and only to the starting origin;
  - it needs a 2xx status and a non-empty body.

  It writes the file at `dest` on the in-memory card, and replaces an existing file only on success. The sidecar is written after the file, as in the firmware. The result adds the file request's `status` and `bytes` to what it returns now.
- **Fixture.** The fixture catalog's test routes serve its files, so its tests keep passing.

Alternative considered: leave the file request to each test. Rejected: tests would re-implement the firmware's header and redirect rules, and the sidecar's place after the file wouldn't be modelled.

### 8. Simulator check

| Step | Passes when |
|---|---|
| reader sign-in | opening the plugin signed out requests a code without a Sign in press. Once the check approves it, the reader stores a session and offers the lists, and opening Recent requests the list with the new session |
| reader lists | opening each list in turn, with Back to the picker in between, requests all four lists with the session, and no file link |
| reader download | selecting the first book in Recent requests exactly one file link with the session. The file request carries no `Session-Id`, and `fs_/Litres/<name>.epub` holds the bytes the fake served |
| web UI sign-out | unchanged |
| reader after the web UI sign-out | opening the plugin requests a new code and no list. The check doesn't approve that code |
| web UI sign-in | unchanged, except that the check approves the newest pending code, the card's, not the one the reader left |
| reader opens to the lists | opening the plugin requests no code, and opening Recent requests the list with the card's session |

- The expected file name comes from the fake's first Recent book through the checker's `sanitizeFilename`, so the check and the checker agree on names.
- `--reader-only` runs reader sign-in, reader lists, reader download and the last step.
- Screenshots show the picker, a list, and the finished download.

### 9. Plugin README and version

- **What it does:** the four lists, 16 books each, text books only. Selecting a book downloads it into `/Litres` as `<author> - <title>.epub`.
- **Downloads:** each selection counts one of the book's downloads on Litres, including a repeat download, a cancelled one or one whose transfer failed.
- **Signing in on the reader:** opening the plugin shows the code at once.
- **Russian titles:** the reader's menus need an SD-card font that covers Cyrillic, with the 8, 10 and 12 pt sizes. Books themselves read fine with the built-in fonts. The README links to CrossPoint's font guide.
- **Known gaps:** 16 books per list, no search, PDF books and DRM-protected books.
- **Version:** `manifest.json` moves to 0.3.0.

## Risks / Trade-offs

- [Litres may not deliver an EPUB for every text book that isn't a PDF or DRM-protected, or its content host may answer the reader differently from the fake] → Task 3.4 requests one real link and checks the file is an EPUB. Task 8.3 downloads a book in the simulator against production. If a kind of book fails, the README's known gaps grow.
- [An item without `release_file_id`, such as a pre-order] → The hop goes to a malformed path and fails. The reader says the download failed, and no link is issued.
- [Selecting a book that is already on the reader uses another download] → The README says so. `add-web-library` asks before sending a book again.
- [PDF books use up a download and then fail. DRM-protected books fail] → README known gaps. The backlog change `exclude-pdf-books` handles PDF books.
- [Reading now, Finished and Archive can include books the user reads through a subscription rather than owns. Litres may refuse their links once the subscription ends] → The reader says the download failed.
- [Two books can get the same file name: same author and title, or names cut at 100 bytes] → The later download replaces the earlier one. This is rare.
- [Opening the plugin signed out now requests a code every time] → It is one request per open. Back leaves sign-in, and a second Back leaves the plugin.
- [The picker sends no request, so a revoked session shows only when a list opens] → The reader then shows its sign-in screen, as `sign-in` requires.
- [Production's items may differ between lists] → The contract check compares each list, and the fake mirrors what it finds.
- [An empty production list can't be compared] → It is reported as not compared. The lists share one item shape, which Recent covers.
- [The simulator check grows, and its key presses are timed] → Each step stays short. A failure names its step and points at its screenshots and log.
- [Cyrillic titles show as boxes without an SD-card font] → The README explains which font sizes are needed.

## Migration Plan

The plugin hasn't been published, so there is nothing to migrate. Installing 0.3.0 replaces `device.json`. The session file sits outside the plugin folder, so a stored session keeps working. Rolling back means reinstalling 0.2.0. Books already in `/Litres` stay where they are.
