# Design

## Context

- `add-web-library` gave the card its library. On request, it loads "my books" and the archive at 100 per page through `api.fetchToSd` into `library-page.json`, and deletes that file afterwards. Rows are rendered with `innerHTML`, with fixed element ids and one click handler on the list. Search runs in memory and shows 50 rows at a time. The harness's fake document gives elements `onclick`, `onchange` and `oninput`, but no `addEventListener`.
- The web UI at the pinned firmware (`26ccbe2`) mounts each card in a plain `<div>` on the Settings page, which the reader serves over plain HTTP. It sends no Content-Security-Policy, in a header or a `<meta>`, so a card can show images from any host. An HTTP page can load HTTPS images.
- What list items carry, as the fake mirrors production's key paths:
  - `cover_url`, a path such as `/pub/c/cover/{id}.jpg` in the fake, with `cover_width`, `cover_height` and `cover_ratio`;
  - `read_percent`, a number, and `is_finished`, which the fake sets to true on every book;
  - `read_at`, `interacted_at` and `purchased_at`, null on every book in the fake. In production, task 1.1 found dates in them (decision 1);
  - `series`, a list of `{name, art_order, ...}`, and `date_written_at`;
  - no annotation, genres or file sizes.
- In task 1.2, 10 of the developer's 20 books were in a series, 3 of them in more than one. Of their 15 entries, each had a `name`, and `art_order` was a whole number in 2 and null in 13. `date_written_at` was null on 4 books.
- Litres' Reading now and Finished lists, `/users/me/arts/in-progress` and `/users/me/arts/finished`, order their books most recently read first. The reader shows the first 16 of each. In the fake, an archived book is in neither.
- The fake serves paths outside `/foundation/api`, such as its book files, through its `pages` router.

## Goals / Non-Goals

**Goals:**

- Shelves that hold the same books as Litres' lists of the same names, so the card and the reader agree.
- No new work for the device per book: covers go from Litres straight to the browser, and details cost two requests when the user asks.
- No request to Litres from tests or the simulator check, covers included.

**Non-Goals:**

- Covers or details on the reader.
- Where Litres last had the user in a book, with its device and time. That is `show-litres-position`, which builds on the row this change adds to.
- Keeping the shelf, sort or search between visits or across Refresh.
- Litres' own sort and filter parameters. The whole library is in memory already.
- Showing books that are only on Litres' reading lists, such as ones read through a subscription.

## Decisions

### 1. Where reading state comes from: Litres' lists

The shelves, the progress on each row and the Recently read order all come from one step in `plugin.js`. It gives each book its progress, whether it is finished, and its place in Recently read. Two sources could feed it, and task 1.1 picked B against production. Nothing else in this design depends on the pick.

| | A. Item fields | B. Litres' lists |
|---|---|---|
| Finished | the field production uses on list items | the book is in `/users/me/arts/finished` |
| Reading now | the field production uses, or not finished with `read_percent` above 0 | the book is in `/users/me/arts/in-progress` |
| Recently read | the item's last-read time, newest first | each list's own order |
| Progress | `read_percent` | `read_percent` |
| Extra requests | none | both lists, after "my books" and the archive |

- **A** needed the developer's library to show, in task 1.1, a field that marks finished books and one that gives the last-read time, with the books those fields pick out matching Litres' two lists by count. That would keep the shelves equal to the lists, as `web-library` requires.
- **The card uses B.** The two lists load like the first two: `art_groups=1&limit=100`, `after` cursors, the stopping rules, the page file, and the failure handling of `add-web-library`. Their books only mark books already in the library, by `id`. A book in neither "my books" nor the archive is skipped. While they load, the card says "Loading what you've read...".
- **What task 1.1 found** in the developer's library on production: 20 text books in "my books", none in the archive, 2 in Reading now, both in "my books", and none in Finished.
  - `read_percent` is the user's progress: 1–99 on the 2 books being read, 0 on the other 18.
  - `read_at` is when the user last read the book: a date on the 2 books being read, null on the other 18. Reading now lists its books newest first by it.
  - `is_finished` doesn't mean that the work is complete: it was false on all 20 books. It reads as the user's own mark, but with no finished book in the library, no item showed it marking one. So A's condition isn't met.
  - `interacted_at` and `purchased_at` held dates on all 20.
  - The lists' own records were the same as those in "my books".
  - With the archive empty, whether Reading now or Finished can hold an archived book couldn't be seen. Such a book stays on Archive either way (decision 2).
- **The cost.** One device request per 100 books in each of the two lists, about two seconds each: in `add-web-library`'s simulator run, three pages took about 7 seconds. Most people have fewer than 100 books in each, so loading takes two more requests.
- **Later.** A library with a finished book can show whether `is_finished` marks it. If it does, and the books it and `read_at` pick out match the two lists, the card can move to A and save those requests, with nothing else in this design changing.
- `read_percent` gives the progress, as the table says.

### 2. Shelves

- A `<select id="litres-books-shelf">` next to the search box offers All, Reading now, Not started, Finished and Archive. Each option carries its count, such as "Reading now (3)". All is chosen when the library loads.
- Each book's shelf is worked out once per load: an archived book goes to Archive; otherwise a finished one to Finished; otherwise one being read to Reading now; and the rest to Not started. So the counts of the four add up to All.
- **Archive first.** "My books" leaves archived books out, and the reader's Archive list holds them, so an archived book stays with the archive whatever its reading state.
- A shelf without books says "No books on this shelf."
- **Why a select.** It needs one fixed id, its `onchange` already works in the harness, and it takes little room on a phone. Five buttons would need five ids and wrap on a narrow screen. The simulator's browser driver gains `choose(id, value)`, which sets the value and fires `change`.

### 3. Sorting

- A `<select id="litres-books-sort">` offers Recently acquired, Recently read, Title and Author. Recently acquired is chosen when the library loads.
- **Recently acquired** is the library's order.
- **Recently read** puts the Reading now books first, the most recently read first, then the Finished books the same way, then the rest in the library's order. "Most recently read first" is each list's own order (decision 1).
- **Title and Author** compare the folded text (lowercase, `ё` as `е`) with `Intl.Collator('ru', { sensitivity: 'base', numeric: true })`, so "Volume 2" comes before "Volume 10". Author compares the first listed person's `full_name`, then the title. Books without an author go last under Author, and untitled ones last under Title.
- Equal keys fall back to the library's order, so no sort reshuffles a run of equal books.
- Each order is worked out once per load and kept. The shelf and the search then filter the sorted list. A few thousand books sort in milliseconds.
- **Why not by surname.** Litres gives a single `full_name`, normally first name first, and splitting it isn't reliable ("Артур Конан Дойл"). Sorting by author is for gathering an author's books together, and the full name does that.

### 4. Covers

- **The address**, from the item's `cover_url`:
  - an absolute `http` or `https` URL is used as it is;
  - a path is resolved against a cover origin: the one `COVER_HOSTS` in `plugin.js` gives for the API address's origin, or else the API address's own origin. A path of the form `/pub/c/cover/{name}.{extension}` first becomes the small size, `/pub/c/cover_100/{name}.webp` (see Size);
  - anything else, or no `cover_url`, gives no image.
- **`COVER_HOSTS`** is `{ 'https://api.litres.ru': 'https://cdn.litres.ru' }`. In task 1.2, production gave `cover_url` as a path such as `/pub/c/cover/{id}.jpg`: on all 20 books in the developer's library, in book details, and on all 476 books in a sample of search results. `api.litres.ru` answers such a path with 404, and `cdn.litres.ru` serves it; `www.litres.ru` redirects there. `cdn.litres.ru` served covers to an image request marked cross-site and sent without a referrer: 200 with the image, no `Cross-Origin-Resource-Policy`, and `Access-Control-Allow-Origin: *`. Any other API address, such as the fake's, gets covers from its own origin, so tests and simulator runs never reach Litres.
- **Size.** The thumbnail is 48 px wide. The cover host serves widths of 30, 37, 89, 95, 100, 120, 123, 185, 200, 250, 330 and 415 px at `/pub/c/cover_{width}/{id}.jpg` and `.webp`, and heights at `cover_h{height}`; other sizes get 404. Litres' web site shows `cover_415/{id}.webp` on a book's page. The card loads `cover_100`, the smallest at least twice the thumbnail's width, as WebP: about 3.5 KB, where the full cover of the same book was 800 KB. Some `cover_url`s end in `.png`, and in task 1.2 two of four such paths answered 404 at their own extension, while every sized `.webp` and `.jpg` of 20 books answered 200. So the card takes the sized WebP whatever the extension of `cover_url`. The fake's covers are 1000 × 1500.
- **The image** is `<img alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` 48 px wide, on the rows the card renders only. `alt=""` marks it as decorative, and lazy loading leaves the covers below the screen until the user scrolls to them.
- **Failure.** One `error` listener on `#litres-books-list`, in the capture phase, hides an image that fails to load. Image errors don't bubble, the rows are re-rendered on every change, and an inline `onerror` would stop working if CrossPoint ever adds a CSP. The harness's fake elements gain `addEventListener`, and tests a way to fire an event at them.
- **Why the browser loads them.** Through the device, each cover would be a device request, written to the SD card and read back. The browser loads them in parallel straight from the cover host, which is public: covers need no session, and none is sent. The cost is that without internet access, such as on the reader's own hotspot, there are no covers. The README says so.

### 5. The row

```
[cover]  War and Peace — Leo Tolstoy (archived)
         Russian Classics, book 3 · 43% read
         On the reader. [Send] [Details]
```

- The new second line holds the series and the progress, each only when the book has it, joined by " · ". It is left out when the book has neither.
- **Progress** is "Finished" for a finished book. Otherwise it is "N% read" when `read_percent` is above 0, with N rounded down and kept between 1 and 99, so an unfinished book never says 100%.
- **Series** is the first entry's `name`, with ", book N" when its `art_order` is a positive whole number.
- `show-litres-position` adds Litres' reading position to this line on request.

### 6. Details

- Every row gets **Details**, after Send or the reason the book can't be sent. Pressing it opens a panel under the row, which says "Loading details..." and then shows:
  - the annotation, in paragraphs;
  - "Genres: " and the genre names, joined by ", ";
  - "Written: 1869", the year from the item's `date_written_at`, left out when it is null;
  - "EPUB file: 1.4 MB", or "No EPUB file".

  The button becomes **Hide details**.
- **The requests**, with the session, one after the other:
  1. `GET {api}/arts/{id}`. The annotation is `payload.data.html_annotation`, HTML in `<p>` paragraphs, or null. The genres are the `name` of each entry in `payload.data.genres`.
  2. `GET {api}/arts/{id}/files/grouped`. `payload.data` lists groups of files, each with its `file_type` and `files`, and each file has its `extension`, `mime` and `size` in bytes.

  In task 1.3, production answered both with these keys for books of each kind, and an unknown id with 404 `ResourceNotFoundByID` on both. Litres' web site renders a book's page on its server, so which requests it sends couldn't be seen from outside: these are the API's own requests for a book and for its files. Neither issues a file link. Both answer without a session too, but the files list may hold more with one, so the card sends the session.
- **The EPUB file** is the one a send saves:
  - for a book in Litres' own format (`art_type` 0), the file whose `extension` is `epub`, a conversion Litres makes;
  - for an EPUB book (`art_type` 24), the file in the group whose `file_type` is `epub_book`. Its `extension` is null;
  - a group whose `file_type` starts with `introductory_fragment` holds the free fragment, and never counts;
  - any other book has no EPUB file the card can send, and says "No EPUB file". A PDF book's groups were `pdf_book` and its fragment.
- **Through the SD card**, as the library's pages: `api.fetchToSd` into `book-details.json` in the plugin folder, read back with `/download`, and deleted with `/delete` once both answers are read or one has failed. An annotation has no length limit, and the relay fails above 32 KB. A file of its own keeps details clear of a library load's page file.
- **Kept on the book.** Hiding and showing the details again sends nothing. Dropping the library drops them.
- **Failure.** Any failure shows "Couldn't load the details from Litres." with **Try again** in the panel. Unlike a library load, it doesn't check the session: the next load or send does that.
- **The annotation as text.** Litres gives HTML. The card turns it into text: closing `p`, `div` and `li` tags and `br` become paragraph breaks, and every other tag is dropped. Character references become their characters, numeric ones and a short list of named ones, and runs of white space collapse. The text is then escaped like any other, and each paragraph wrapped in `<p>`. Litres' markup never reaches `innerHTML`, so a conversion that gets something wrong can show a stray character but never add an element.
  - Alternative considered: `DOMParser`, which converts more faithfully. Rejected: the harness has none, and the plain conversion is enough for annotations.
- **The size** is in KB below 1 MB, and in MB with one decimal from there.
- Details requests reach the device like any other, so they may wait while a send fetches its file.

### 7. Fake API

- **Reading state**, as task 1.1 found it, from the reading states the fake already keeps:
  - `read_percent`: 1–99 on a book being read, 100 on a finished one, and 0 on any other, as now. One seeded finished book gives less than 100, as a book the user marked finished before the end;
  - `read_at`: when a book being read or finished was last read, and null on any other;
  - `is_finished`: true on finished books alone, as the user's own mark. Production gave false to every book the user hadn't finished, and showed no finished book;
  - `purchased_at`: when the book was acquired; `interacted_at`: when an archived book was archived, and when any other was acquired.

  The reader's `device.json` reads none of these fields.
- **Covers.** The fake serves production's cover paths through `pages`, on its own origin: `/pub/c/cover/{id}.jpg`, the path in `cover_url`, and `/pub/c/cover_{size}/{id}.jpg` and `.webp` for each of the cover host's sizes (decision 4). Any other path gets 404. Each cover is an SVG with the book's title and author on a colour drawn from its id, served as `image/svg+xml`. SVG needs nothing beyond Node, and the title in the picture shows in screenshots which row has which cover. Production serves JPEG and WebP, and the card doesn't look at the type. `cover_url` stays a path, as in production, so a browser on the LAN resolves it against the address it reached the fake on.
- **New generated kinds**, after the five first kinds `add-web-library` added:
  - a book without a cover, with null in `cover_url`, `cover_ratio`, `cover_width` and `cover_height`. Task 1.2 found no book without a cover in production to copy, among 476 books in search results and the developer's 20, and the card shows no image for a null, an empty string or no key alike;
  - a book whose cover the fake doesn't serve: its `cover_url` is like any other, and every size of it gets 404, as two of production's `.png` paths did;
  - a book in a second invented series, with `art_order` null, as production gives a book in a series without numbers.

  All three can be sent, so the tests that count four books the card can't send stay as they are.
- **Details and files**, in a new route module, in production's shapes (decision 6). Both are built from the library item. The details add an invented annotation of a few sentences about the test library in `<p>` markup, genres from a short invented list, and one invented other edition among the linked arts, as production links re-releases and audio versions in a book's details but not in the lists. A book in Litres' own format gets one group of conversions, `epub` among them. An EPUB book gets an `epub_book` group and an `introductory_fragment_epub` group, and a PDF book a `pdf_book` group and an `introductory_fragment_pdf` group. The EPUB's size is the length of `epub(book)`, the bytes the fake serves through a link, so a test can compare the size the card shows with the file a send saves. An unknown id gets 404 `ResourceNotFoundByID` on both, with `resource_type` `art`, as in production.

### 8. Contract check

| Name | Request | Side effects |
|---|---|---|
| `arts.cover` | the cover of the first book in Recent that has one, at the card's address, without a session or other header | no |
| `arts.details` | `GET /arts/{id}` for the first book in Recent, with a session | no |
| `arts.files.grouped` | `GET /arts/{id}/files/grouped` for the same book, with a session | no |
| `users.me.arts.in-progress.library`, `users.me.arts.finished.library` | the Reading now and Finished lists at 100 per page, as the card loads them (decision 1), with a session | no |

- **The cover.** A registry entry gains an `image` field: `resolve` picks the book, and `image(book, baseUrl)` gives the absolute cover address. The runner fetches it without the plugin's headers and looks at the start of the body for a JPEG, PNG, WebP, GIF or SVG image. Its output holds the statuses and whether each answer was an image.
- **One rule for addresses.** The registry carries its own copy of `COVER_HOSTS` and of the rule that builds the address, and a test checks both against `plugin.js`, the way the sanitizer is checked against the `device.json` checker.
- With no suitable book in production's Recent list, each request is reported as not compared.

### 9. Harness and simulator check

- **Harness.** Fake elements gain `addEventListener(type, listener, capture)`, and tests a helper that fires an event with a given target at the listeners.
- **Simulator**, in the "web UI library" step:
  - the rows' images all have addresses on the fake's origin, and their covers load (`naturalWidth` above 0);
  - the cover the fake doesn't serve ends hidden, and the fake's log shows the cover requests without `Session-Id` or `Referer`;
  - each shelf shows the fake's count of its books;
  - sorting by Title puts the expected book first;
  - Details on a book the card can send sends one details request and one files request and no link, and shows the size of the fake's EPUB;
  - screenshots of the covers, a shelf and a book's details.

### 10. README and version

- "Your whole library in the web UI" gains the shelves and what each holds, the sort orders, the row's covers, series and progress, and the details. It says that the browser loads covers from Litres itself, so they need its internet access, which it may not have on the reader's own hotspot. It also says that the details use none of the book's downloads.
- `manifest.json` moves to the next minor version, 0.5.0 if nothing has shipped in between.

## Risks / Trade-offs

- [List items don't show which books are finished] → The card loads Litres' two lists (decision 1).
- [The two lists make loading slower] → One device request per 100 books in Reading now and Finished, and the card shows that it is loading them. Most people have few books in Reading now.
- [The cover host starts refusing a page on another origin, or a request without a referrer] → In task 1.2 it served both. If it starts refusing, the covers fail like any other and the rows show no image. The card never sends the reader's address as the referrer.
- [Covers are heavy on a phone] → The card loads the 100 px size, about 3.5 KB a cover (decision 4). Only the rows shown carry images, and lazy loading defers those below the screen.
- [No covers without internet access] → Every other part of the row is unaffected, and the README says so.
- [The cover host learns which books are on screen, from the browser's address] → It is Litres, which knows the library already. The requests carry no session and no referrer.
- [Markup in annotations] → Shown as text only (decision 6).
- [Litres changes the details requests] → The contract check covers both (decision 8).
- [Recently read by list order is not strictly by time across the two lists] → A book finished yesterday comes after a book still being read since last year. The README describes the order. Within each shelf it is by time.
- [Sorting by author uses first names] → Books of one author still sit together, and search finds an author by any part of the name.

## Migration Plan

On the reader, only `plugin.js` changes. `device.json`, the settings and the session file stay as they are, and nothing new is left on the SD card. Rolling back means reinstalling 0.4.0. The fake and contract-check changes are for development only.
