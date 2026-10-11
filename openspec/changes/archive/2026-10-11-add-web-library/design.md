# Design

## Context

- `add-reader-library` left the reader with four lists of 16 books, each download going into `/Litres` as `{author} - {title}.epub` through `GET /arts/files/{release_file_id}/link?extension=epub`. The card in `plugin.js` handles sign-in, sign-out and the API address. The fake serves the four lists, file links and EPUBs, the contract check covers the reader's requests, and the simulator check drives both sides.
- The device API at the pinned firmware (see `docs/development.md`), in the parts that shape this design:
  - `api.relay` returns at most 32 KB of body and fails with 502 above that. A "my books" item is about 2.9 KB in the fake, which carries production's key paths, so a relay answer holds about 10 books.
  - `api.fetchToSd(url, dest, headers)` has the device GET a URL into `dest`. It creates missing folders, stages the file in `dest.part` and renames it only once it is complete. The plugin's headers go only to the starting origin, and up to five redirects are followed.
  - The page asks the device for 2 MB at a time and resumes a larger file with `Range`. A server that ignores `Range` fails the transfer.
  - A non-2xx answer never reaches the file, and `fetchToSd` then throws without the HTTP status.
  - `GET /download?path=` reads a file. `GET /api/files?path=` lists a folder as `{name, size, isDirectory, isEpub}`, and answers `[]` for a missing folder. `POST /delete` with a form field `path` deletes a file and answers 200. `/download` and `/delete` refuse names that start with `.`.
  - The web UI runs only while the reader is in File Transfer, so nobody browses the plugin on the reader at the same time.
  - The reader's Library screen reads an index that it rebuilds only when the index is missing or marked stale. Uploads through the web UI mark it, but neither the reader's plugin downloads nor `api.fetchToSd` do. A book either side downloads therefore shows in Browse Files at once, and in Library only after a rebuild.
- Litres, as the plugin relies on it:
  - "My books" (`GET /users/me/arts`) leaves archived books out, and `GET /users/me/arts/archive` holds them. Both take `art_groups=1`, `limit` (at most 100) and an `after` cursor. `payload.pagination.next_page` carries the cursor in a path relative to `/foundation`, or is null on the last page.
  - Each item carries `id`, `title`, `persons`, `art_type`, `is_drm`, `release_file_id`, which a pre-order may lack, and `my_art_status`. Task 1.1 looked at the developer's own library on production. Its text books have `art_type` 0, Litres' own format, which the link converts to EPUB; 4 for PDF books; and 24 for an EPUB book. Every one of them has `my_art_status` 1.
  - Litres counts a download for each link it issues, and answers a refused link with 401. The content host served the EPUB directly, with no redirect, in `add-reader-library`'s production check and for the EPUB book in task 1.1. In task 1.1 it also answered a second request for the same link, from byte 1024 on, with 206 and the rest of the file.

## Goals / Non-Goals

**Goals:**

- A library and sends that need nothing but `plugin.js` and the device API, tested in the harness against the fake and on the simulator.
- No file link without a press of Send, and never one for a book the plugin can't deliver.
- The same file as the reader's own download, so the two sides never keep two copies of a book or disagree about what is on the reader.

**Non-Goals:**

- Changes to `device.json` or to the reader's lists, which keep their 16 books.
- Keeping the library between visits. It is loaded on request and lives in the page.
- Covers, descriptions, reading progress, and the Reading now and Finished lists on the card.
- Deleting books from the reader. The web UI's file manager does that.
- A metadata sidecar holding the Litres id next to each book, the question `add-reader-library` left to this change. See decision 6.
- Marking the reader's Library index as stale after a send. That belongs in the firmware, and the reader's own downloads have the same gap (see Risks).

## Decisions

### 1. The library lives on the existing card

- A "Your books" section appears under the account once Litres has confirmed the session, with a **Show my books** button. Nothing loads before that press: a large library takes several device requests, and people open the Settings page for other reasons too.
- Once loaded, the section shows the line saying that each send uses one of the book's downloads, a search box, the number of books, the rows and **Refresh**. Refresh is offered only while no send is running.
- The section uses fixed element ids. The rows are rendered with `innerHTML` and carry `data-` attributes, and one click handler on the list's container works out the book and the action. This keeps the `create-plugin` convention of fixed ids, which the harness's fake document relies on.

Alternatives considered: mounting the plugin on the File Manager page, where books are managed. Rejected: a plugin has one mount, so sign-in and the API address would move too. A separate page in the plugin folder. Rejected: the device API is only handed to cards on the pages that host plugins.

### 2. Two lists, 100 books a page, to the end

| Order | Request |
|---|---|
| 1 | `{api}/users/me/arts?art_groups=1&limit=100`, then each next page |
| 2 | `{api}/users/me/arts/archive?art_groups=1&limit=100`, then each next page |

- **Why both lists.** "My books" leaves archived books out. Without the archive, the library would hide books the reader's own Archive list shows.
- **Why 100.** It is the largest page Litres serves, so it needs the fewest requests. Each device request opens its own TLS connection, and that is what makes loading slow on the reader's chip.
- **Next pages.** The card takes the `after` parameter from `next_page` and adds it to its own request. Following the path itself would tie the card to production's `/foundation` layout.
- **Stopping.** Loading a list stops when `next_page` is null, when a page brings no books, when a cursor repeats, or after 100 pages. A misbehaving server then can't keep the card loading forever.
- **Each book once.** Books are keyed by `id`, and a book already in the library isn't added again.
- **Progress.** While loading, the card says how many books it has so far.

Alternative considered: adding the Reading now and Finished lists. Rejected: their books are already in "my books" or the archive, and they can include books read through a subscription.

### 3. Pages through the SD card

For each page:

1. `api.fetchToSd(url, PAGE_FILE, { 'Session-Id': sid })`: the device fetches the page with the session.
2. `fetch('/download?path=' + PAGE_FILE)`, then parse the JSON.
3. After the last page, or as soon as loading fails: `POST /delete` with `path=PAGE_FILE`.

- **The file.** `PAGE_FILE` is `library-page.json` in the plugin's folder, `api.dir`. Each page replaces the one before, since the device installs a fetched file only once it is complete. Removing the plugin removes its folder, so a file left by a failed delete doesn't outlive the plugin.
- **Why not the relay.** Its 32 KB cap holds about 10 books. Pages of 10 would take ten times as many device requests, and would sit close to the cap if production's items run larger than the fake's.
- **Failures.** `fetchToSd` doesn't say why a page failed. The card then sends `GET {api}/users/me` through the relay. A 401 or 403 drops the library and shows the signed-out state, as on page load. Anything else, or no answer, says the library couldn't be loaded and offers **Try again**. A page that isn't JSON, or has no `payload.data` list, fails the same way.

Alternative considered: keeping the page file for the next visit. Rejected: it holds the user's library, and it goes stale.

### 4. Which books can be sent

A book can be sent when every check holds. The first one that fails gives the reason on its row:

| Check | Reason shown otherwise |
|---|---|
| `art_type` is 0, Litres' own format, or 24, an EPUB book | Not available as EPUB |
| `is_drm` isn't true | DRM-protected |
| `release_file_id` is set | No file yet |
| `my_art_status` is 1 | Not your own book |

- **Which formats.** The link converts Litres' own format to EPUB, and in task 1.1 it gave the developer's EPUB book as an EPUB file. Every other format, such as PDF books (`art_type` 4), gets the same answer, so the card doesn't need to know every `art_type` value.
- **Which books are the user's own.** Production gives `my_art_status` 1 to every book in the developer's "my books" list. The card requires it on both lists, and any other value, or none, can't be sent.
- Audiobooks never arrive, because both requests ask for text books.
- Archived books are marked as archived and can be sent like any other.

### 5. Search

- The search runs in memory as the user types. A book matches when its title or author contains the search text, both sides lowercased and with `ё` turned into `е`.
- It shows the first 50 matches, and **Show more** adds the next 50, so a library of thousands of books doesn't slow the page down on a phone. An empty search shows the whole library in its order.
- When nothing matches, the card says so.

### 6. Books on the reader, by file name

- After the pages, the card lists `/Litres` once with `GET /api/files?path=/Litres`, and marks each book whose file name is in it.
- **The name** is the one the reader writes: `{author} - {title}.epub`, sanitized as the firmware does. `plugin.js` carries a copy of the firmware's rules, the same ones as `sanitizeFilename` in the `device.json` checker:
  - characters a file name can't hold become `_`, and control characters are dropped;
  - leading spaces and dots are skipped, and trailing ones trimmed;
  - the name is cut at a whole character to 100 bytes, keeping `.epub`.
- **The author** is the first listed person's `full_name`, as in `browse.fields.author`. A book without one gets `- Title.epub`, as on the reader.
- **Names the reader refuses.** The firmware refuses a file name that holds `..`, such as one for the title "Wait... What". The reader asks for the link first, so it uses up one of the book's downloads and then fails. For such a book, the card replaces each run of two or more dots with `_`, as the sanitizer does with characters a file name can't hold, and saves and marks the book under that name. The name only gets shorter, so it stays within 100 bytes. The reader can't download the book at all, so the two sides never keep two copies of it.
- **No drift.** The folder and the name pattern are constants in `plugin.js`. A test checks them against `download.dest_dir` and `download.filename` in `device.json`, and checks the sanitizer against the checker's on awkward names.
- **Why names, not a sidecar.** The name is what both sides write, and one listing covers the whole folder. A sidecar would need a `download.sidecar` block on the reader, one read per book in the web UI, and an MD5 of the file's path that the device API doesn't offer.

### 7. Sending

For each book, one at a time:

1. `api.relay('GET', '{api}/arts/files/{release_file_id}/link?extension=epub', { 'Session-Id': sid }, '')`. The answer is small, well within the relay's cap.
2. On 200, read `payload.data.link`, and call `api.fetchToSd(link, '/Litres/' + name, {})`. The empty headers keep the session away from the content host. The device creates `/Litres` when it is missing, and replaces an existing copy only once the new file is complete.
3. If the transfer fails, the card waits 2 seconds and calls `api.fetchToSd` once more with the same link. Litres counts the links it issues, not the fetches of a link, so the second try costs no download.
4. When the file is saved, the row says it is on the reader and gets the mark.

- **The queue.** Each Send press adds the book to a queue, which the card works through in order. Waiting rows say so, and so does the row being sent. Each link is requested right before its file, since links expire.
- **Leaving the page.** Before each book, the card checks that its container is still in the document, as sign-in polling does, so leaving the page stops the books still waiting. A transfer already running on the device finishes.
- **Sending again.** Send on a marked book turns its row into "Already on the reader. Sending it again uses another download.", with **Send again** and **Cancel**. Only Send again queues the book.
- **Refusals.** Any status but 200 on the link says that sending failed because Litres refused the download, with the HTTP status. When `error.code` is `DOWNLOAD_LIMIT_EXCEEDED`, the card says the book's downloads are used up. As on the reader, a refused link keeps the session. A transfer that fails on both tries says the file couldn't be saved, and the device has kept the old copy. Either way the queue goes on.
- **Why one more try.** In task 8.3, two sends from production failed on the device before any byte was fetched, and each had already used a download on its link. Sending again worked, at the cost of another download each time. Both requests ended in the simulator before the device started the transfer, but a reader on unsteady Wi-Fi can fail a transfer just as well. In task 1.1, a second request for the same link was served, so a retry with that link can save the download.

Alternatives considered:

- Checkboxes and one **Send selected** button. Rejected: selection would have to survive search and Show more, and a Send on each row already shows what each send costs.
- `POST /api/fetch` with no size limit, which takes a file in one request as the reader's own download does. It was kept as the fallback in case the content host couldn't serve a book in 2 MB pieces. In task 8.3 it served books of 2.8, 4.4 and 7.4 MB that way, so the fallback isn't needed. The page's helper uses short requests because mobile browsers may drop a long one.

### 8. The library's lifetime

- The library lives in the page.
- Signing out, saving another API address, and a load that finds the session rejected all drop it.
- The section appears and goes with the signed-in state. It isn't offered while the card can't check the session.

### 9. Fake API: the generated library

- `createFakeLitres({ generatedBooks: n })`, `npm run fake -- --generated-books <n>`, and the same flag on `npm run simulator`. The default is 0, so every existing test and screen keeps its books.
- **After the seeded books.** Generated books are acquired before the oldest seeded book. Archived ones are archived before every seeded archived book. None is being read or finished, so Reading now and Finished don't change. Each list therefore starts with the books it holds without them, and the reader's first 16 stay the same.
- **Kinds.** The first generated books are one of each kind the card can't send: a PDF book, a DRM-protected book, a book with a null `release_file_id`, and an archived book not marked as the user's own. An EPUB book, which the card can send, comes next. The rest are drawn from the seed: mostly text books in Litres' own format, with about a tenth audiobooks and a tenth archived.
- **Values.** Each kind carries the values production gives such a book: `art_type` 4 for the PDF book and 24 for the EPUB book, as in the developer's library. The book not marked as the user's own has `my_art_status` 0, since any value but 1 fails the card's check.
- **Titles.** Invented volume titles such as "Collected Works, Volume 12", in English and in Cyrillic, by the seeded library's public-domain authors. The Cyrillic ones exercise the card's search and file names, and never reach the reader's first 16.
- **Filters.** `art_groups=1` matches Litres' own format, PDF books and EPUB books, as in production, and `2` matches audiobooks.
- **Links.** The link endpoint treats generated books like seeded ones. The card never asks for links to the kinds it can't send, and tests check that.

### 10. Contract check

| Name | Request | Side effects |
|---|---|---|
| `users.me.arts.library` | `GET /users/me/arts?art_groups=1&limit=100`, with a session | no |
| `users.me.arts.archive.library` | `GET /users/me/arts/archive?art_groups=1&limit=100`, with a session | no |
| `users.me.arts.library.next-page` | `GET /users/me/arts?art_groups=1&limit=100&after=<cursor>`, with a session | no |

- **The cursor.** Each server's cursor comes from its own `GET /users/me/arts?art_groups=1&limit=1`, so any library of two text books or more has a next page. `resolve` gains the whole payload, so `pick` can read `pagination.next_page` and `path` can build the request from the cursor. The cursor stays inside `run.mjs`, as file ids do.
- **Not compared.** With `optional: true`, a library with one text book or none is reported as not compared.
- **New key paths.** A page of 100 shows more kinds of books than the reader's 16, such as PDF and DRM-protected ones. The fake mirrors any key path that only production has.

### 11. Harness

- The sandbox's device fetch answers `POST /delete` from the SD card as the firmware does: a form-encoded `path`, 200 when the file is gone, and 500 for a hidden, protected or missing file.
- The device API already models `fetchToSd` throwing on a non-2xx answer without the status. A harness test pins that, since the card relies on it.

### 12. Simulator check

| Step | Passes when |
|---|---|
| web UI library | Show my books requests both lists at 100 per page with the session and follows every next page. The card's count equals the fake's text books in both lists, and a search for the last archived book finds it. The book from "reader download" is marked, the kinds the card can't send have no Send, no file link was requested, and the SD card holds no page file afterwards |
| web UI send | Send on a book that isn't on the reader requests one link with the session. The file request carries no `Session-Id`, the book's file in `fs_/Litres` holds the bytes the fake served, and its row is marked. Then Send on the book from "reader download" asks first, and Cancel requests no link |

- The check's fake starts with 150 generated books, so "my books" spans two pages.
- The new steps run after "web UI sign-in", while the card is signed in.
- The browser driver gains a click by CSS selector and typing into a field, for rows and the search box.
- `--reader-only` runs the same reader steps as before.

### 13. README and version

- **New section, "Your whole library in the web UI":**
  - where the card is: the Settings page, while the reader is in File Transfer;
  - Show my books, and the search;
  - the reasons a book can't be sent, and the "on the reader" mark;
  - sending: the folder, the name, the name for a title the reader refuses, the ask before sending again, and that each send uses one of the book's downloads;
  - where sent books show up on the reader, per task 8.2.
- **Known gaps:** the reader's 16-book lists and missing search now point to the card. The PDF and DRM entries stay, for the reader. A new entry says that the reader uses up a download and then fails on a title whose file name holds `..`, and that the card can send such a book.
- **Version:** `manifest.json` moves to 0.4.0.

### 14. Settings and a session the card can't read

- **One reader for the SD card's files.** The card reads `config.json`, the session file and the page file through `/download`, and tells four outcomes apart: the file, read and parsed; a missing file (404); a broken one, whose body isn't JSON; and a failed read, with no answer or another error status. A broken or failed read is tried three times in all, a second apart, because the device's web server can drop a request.
- **No address the file lacks.** The card uses only the address `config.json` holds, with no fallback to production's. When it can't read the file, it says so and offers Try again. It sends no request to Litres, and it locks the address field, Save and Restore default, so it can't overwrite settings it hasn't seen, such as the client id. When the file is missing, broken, not an object, or holds no valid address, the card says so and sends nothing either. Save and Restore default then write a new address over the defaults, keeping the file's other keys when it had them. The reader has no fallback either: without a readable file, its requests have no address.
- **The session file.** When the card can't read the session file, it says so and offers Try again. Showing as signed out would invite a second sign-in. A missing or broken session file still means signed out, as on the reader.
- **Why.** In task 8.2's runs, the card twice failed to read `config.json` and sent its requests to production's address, with a session meant for the fake. A developer pointed at a test server could see the same.

## Risks / Trade-offs

- [Production's pages may be larger than the fake's, or Litres may refuse 100 per page] → `fetchToSd` takes a page of any size, and 100 items at the fake's size are about 290 KB. Task 3.2 sends the card's page size to production. If production refuses it, the card uses the largest size it accepts.
- [A book over 2 MB needs the content host to answer `Range` and the link to work more than once] → The reader's own download takes the file in one request, so it never depended on this. In task 1.1 the content host answered a second request for the same link with `Range`, and in task 8.3 books of up to 7.4 MB arrived from production in 2 MB pieces.
- [A transfer can fail on the device after its link has used a download] → The card tries the transfer once more with the same link, which costs no download (decision 7).
- [`fetchToSd` hides Litres' status] → The card asks `GET /users/me` to tell a rejected session from an outage.
- [The page file holds the user's library while loading] → It is deleted when loading ends, and removing the plugin removes it. Meanwhile any plugin's page can read the SD card, as with the session file.
- [Marks go by file name] → Two books with the same author and title share a file on both sides already, so both get the mark. A renamed or moved file isn't marked, and sending that book again doesn't ask first. The README says the mark looks at `/Litres`.
- [A send can't be stopped once the device is fetching the file] → Leaving the page stops the queue, and the running transfer completes.
- [The reader's Library doesn't show plugin downloads until its index is rebuilt] → Books show in Browse Files at once, as the README already says. Task 8.2 confirms this in the simulator, and the README describes what it finds. Writing the index's stale marker from the plugin was rejected: it is an internal firmware file.
- [Loading a large library takes a while] → It is one device request per 100 books, and the card shows its progress.
- [Litres may add `art_type` values] → Anything but 0 and 24 can't be sent, which never wastes a download.

## Migration Plan

Nothing has been published yet. Version 0.4.0 adds to `plugin.js` and leaves `device.json` and the session file alone. Rolling back means reinstalling 0.3.0. Books already in `/Litres` stay, whichever side downloaded them.
