# Tasks

## 1. Settle the questions for production

Each task follows "Questions for production" in `design.md`. The developer looks at their own responses, for example in a signed-in litres.ru browser session, and shares only field names, value types, counts, and what production shows for them. Nothing else from those responses goes into the repository. No task here requests a file link.

- [x] 1.1 Reading state: what `is_finished` means, whether `read_percent` is the user's progress, which list-item fields mark a finished book and give the last-read time, whether the books they pick out match the Reading now and Finished lists by count, and whether those lists hold archived books.
  - Record the answers in decision 1 and choose source A or B there. Name the fields in decision 7 and in the `fake-litres-api` delta's "Reading state on each book".
  - With source B, add a `contract-check` requirement for the card's two extra list requests at 100 per page, and their rows to the table in decision 8. With source A, remove those rows.
  - If production shows that `read_percent` isn't the user's progress, stop and agree with the developer how the row shows progress before going on.

  Done when decision 1 names one source and `openspec validate enrich-web-library --strict` passes.
  - Outcome on 2026-10-12: the developer ran a script that loaded their four lists at 100 per page and printed only field names, value types and counts. "My books" held 20 text books, the archive none, Reading now 2, both in "my books", and Finished none. `read_percent` is the user's progress: 1–99 on the 2 books being read and 0 on the rest. `read_at` held a date on those 2 and null on the rest. `is_finished` was false on all 20, so it doesn't mean the work is complete, but with no finished book it never showed marking one. So the card uses source B. Decisions 1, 7 and 8, the `fake-litres-api` and `contract-check` deltas and the proposal now say so.
- [x] 1.2 Covers and series: whether `cover_url` is a path or an absolute URL and which host serves it, whether that host serves a cover to a page on another origin with no referrer, what a book without a cover has, whether a smaller size exists at an address derived from `cover_url`, and whether `series[]` carries `name` and `art_order`, null in a series without numbers.
  - Record the cover host in decision 4 as `COVER_HOSTS`' entry, or say that the table stays empty, and the size the card loads.
  - Record in decision 7 what the fake's book without a cover carries, and its cover path.
  - If the host refuses a page on another origin or a request without a referrer, take covers out of this change's deltas, proposal and tasks, as the risk in `design.md` says.

  Done when decision 4 says where covers come from and in what size.
  - Outcome on 2026-10-12: from anonymous requests to Litres' public catalog, with no session and no file link, and the developer's list items. `cover_url` is a path on all 20 of the developer's books and on 476 public ones. `cdn.litres.ru` serves it to a cross-site image request without a referrer, while `api.litres.ru` answers 404, so `COVER_HOSTS` maps one to the other. The card loads the 100 px WebP size (decision 4). No book without a cover turned up, so the fake's carries null (decision 7). Series entries carry `name`, and `art_order` is null in a series without numbers.
- [x] 1.3 Details: which requests Litres' web site sends for a book's page and its files, where the annotation, the genre names and the EPUB file's size are, and what status and error type an unknown id gets.
  - Update decision 6, decision 8 and the three deltas when a path differs from `/arts/{id}` or `/arts/{id}/files/grouped`, and name the keys in decision 6.
  - Remove "Questions for production" from `design.md`.

  Done when `design.md` has no question left and `openspec validate enrich-web-library --strict` passes.
  - Outcome on 2026-10-12: from anonymous requests to Litres' public catalog. Both paths are as designed. The annotation is `html_annotation`, the genres `genres[].name`, and the files come in groups. An own-format book's EPUB is a conversion with `extension` `epub`, and an EPUB book's sits in an `epub_book` group with no extension (decision 6). An unknown id gets 404 `ResourceNotFoundByID` on both. Litres' web site renders a book's page on its server, so its own requests couldn't be seen.

## 2. Fake API

- [x] 2.1 Fill the reading-state fields task 1.1 found, in `dev/fake-litres/state.mjs`, from the reading states the fake keeps, and give `is_finished` production's meaning. Give one seeded finished book a `read_percent` below 100. Verify with tests in `test/fake-litres-books.test.mjs`:
  - each book in the Reading now list gives 1–99 and isn't marked finished, each book in the Finished list is marked finished as production marks one, and every other book gives 0 and isn't;
  - at least one finished book gives less than 100, replacing the assertion that every finished book gives 100;
  - two fakes with the same seed give the same values;
  - the reader's lists show the same books as before.
- [x] 2.2 Serve covers through `pages` at the path task 1.2 found, as SVGs with the book's title and author, per design §7. Verify with tests:
  - a book's cover answers 200 with `image/svg+xml` without a session, and the same bytes twice;
  - a cover path for an id the fake doesn't have answers 404;
  - listed through a LAN `Host`, each book's cover address leads to that same address.
- [x] 2.3 Add the three generated kinds of design §7: a book without a cover, a book whose cover the fake doesn't serve, and a book in a second series with `art_order` null. Verify with tests:
  - each kind is among the generated books, and the second one's cover answers 404;
  - the generated library still holds exactly four books the card can't send;
  - each of the four lists still starts with the books it holds without generated books.
- [x] 2.4 Serve `GET /arts/{id}` and `GET /arts/{id}/files/grouped`, at the paths task 1.3 confirmed, from a new module in `dev/fake-litres/routes/`, per design §7. Verify with tests:
  - a book's details hold its invented annotation, in `<p>` markup, and its genres, the same for the same seed;
  - the files of a book in Litres' own format and of an EPUB book list an EPUB whose size is `fake.files.epub(book).length`, and a PDF book's list none;
  - an unknown id gets the status and error type task 1.3 found;
  - neither request changes `fake.files.downloads(book.id)`.
- [x] 2.5 Describe the reading-state fields, the covers, the new generated kinds and the two endpoints in "The seeded library" and "Book files" in `docs/development.md`, with `curl` commands for a cover, a book's details and its files. Verify by starting `npm run fake -- --port 8787 --generated-books 250` and running the documented commands.

## 3. Contract check

- [x] 3.1 Give registry entries an `image` field, and register `arts.cover` with a copy of `COVER_HOSTS` and the address rule, per design §8. Verify with tests against two fakes:
  - the covers match;
  - a "production" fake whose cover answers 404 fails the request, naming both statuses;
  - a "production" library whose Recent books have no cover reports the request as not compared, and the run doesn't fail;
  - the output holds no cover address, book id or image bytes.
- [x] 3.2 Register `arts.details` and `arts.files.grouped`, and with source B the two list requests at 100 per page, all side-effect-free. Verify with tests against two fakes:
  - every new request matches;
  - neither fake counts a download;
  - an empty "production" Recent list reports the details requests as not compared;
  - the output holds no book id.
- [x] 3.3 Add the new requests to the table in "Contract check" in `docs/development.md`. Verify with the test that checks the table lists exactly the registered names.
- [x] 3.4 With the developer's session, the developer runs `NODE_USE_ENV_PROXY=1 npm run contract-check`. Align the fake with every difference it reports, including key paths only production has, and update this change's deltas if a status or error type changes. Record the outcome here. Done when the run passes.
  - Outcome on 2026-10-12: the developer ran the default check against production with their session, and all 22 requests matched. Production served both reading lists at 100 per page, and the first Recent book's cover from its cover host as an image. Only `arts.details` listed key paths only production has: the elements of `linked_arts`, `series`, `alternative_versions` and `is_available_with_litres_subscription_plans`. The fake's details now link one invented other edition, with production's keys and `linked_art_group` `re_releases`, and list one subscription plan. Series and alternative versions are on other fake books, where the list requests compare them; the fake's first Recent book has neither. No status or error type changed, so the deltas stay as they are.

## 4. The `plugin.js` harness

- [x] 4.1 Give the fake document's elements `addEventListener(type, listener, capture)`, and tests a helper that fires an event with a given target at them, in `test/harness/sandbox.mjs`. Verify with a harness test that a capture listener on a container receives an `error` event fired with a child as its target.

## 5. The card (`plugin.js`)

- [x] 5.1 Work out each book's progress, finished state and place in Recently read from the source decision 1 names. With source B, load Litres' Reading now and Finished lists after "my books" and the archive, the same way. Verify with tests against the fake:
  - with source B, Show my books also requests both lists with `art_groups=1`, `limit=100` and the session, and follows each `after` cursor, and a failed page there fails the load as for the other lists;
  - a book only in Litres' Reading now or Finished list, added to the fake's list for the test, isn't shown;
  - no `library-page.json` is left on the SD card;
  - no file link is requested.
- [x] 5.2 Show each book's cover, per design §4: the address rule and `COVER_HOSTS`, the image's attributes, no image without a usable `cover_url`, and the capture listener that hides a failed one. Verify with tests:
  - a row's image has the address resolved against the fake's origin, `loading="lazy"`, `referrerpolicy="no-referrer"` and `alt=""`;
  - with the API address set to production's, a path resolves against the host task 1.2 found, and an absolute `cover_url` is used as it is;
  - a book without a cover, and one whose `cover_url` isn't `http` or `https`, gets no image;
  - an `error` event fired at a row's image hides it;
  - only the rows shown carry an image, and Show more adds the next ones;
  - `COVER_HOSTS` and the address rule agree with the contract check's copy.
- [x] 5.3 Add the row's second line, per design §5. Verify with tests against the fake:
  - a book being read says "43% read" for 43, a finished book says "Finished" also below 100, and a book at 0 shows no progress;
  - a numbered book in a series shows "Russian Classics, book 3", a book in the series without numbers shows its name alone, and a book in no series shows none;
  - a book with neither has no second line.
- [x] 5.4 Add the shelves, per design §2. Verify with tests against the fake with generated books:
  - when the library loads, All is chosen and each option shows its count, and the four other counts add up to All's;
  - each shelf shows the books of the fake's matching list, less archived ones, and Archive the archived books;
  - an archived book in Litres' Reading now or Finished list is on Archive alone, using a test fake that puts one there;
  - an empty shelf says so;
  - choosing a shelf sends no request.
- [x] 5.5 Add the sort orders, and make search keep the shelf and the order, per design §3. Verify with tests:
  - Recently acquired is the library's order, and Recently read puts Reading now first, then Finished, each most recently read first, then the rest in the library's order;
  - Title puts "Volume 2" before "Volume 10" and sorts `ё` as `е`, and Author sorts by name, then title, with books without an author last;
  - equal keys keep the library's order;
  - a search on a shelf shows only that shelf's matches, in the chosen order, and changing the sort keeps both;
  - sorting sends no request.
- [x] 5.6 Add the details, per design §6. Verify with tests against the fake:
  - Details sends one details request and one files request for the book, with the session, and shows its annotation in paragraphs, its genres, its year and the size of `fake.files.epub(book)`;
  - no file link is requested, and `fake.files.downloads` is unchanged;
  - hiding and showing the details again sends no request;
  - a PDF book's details say it has no EPUB file, and a book the card can't send still offers Details;
  - an annotation set to markup such as `<p>One</p><img src=x onerror=alert(1)><a href="#">two</a> &quot;three&quot;` shows its text in paragraphs with the quote characters, and the rendered HTML holds no `img`, `a` or `onerror`;
  - a failed request says the details couldn't be loaded and offers Try again, which loads them, and the session file is unchanged;
  - no `book-details.json` or `.part` file is left on the SD card, after details load and after they fail;
  - signing out drops loaded details with the library.
- [x] 5.7 Update "Your whole library in the web UI" in `litres/README.md` per design §10 and the README requirement in `web-library`, and bump `litres/manifest.json` to the next minor version. Verify with a test that the README names the five shelves, the four sort orders and **Details**, and says that covers need the browser's internet access and that details use no download, and with `npm test`, which runs the manifest contract test.

## 6. Simulator check

- [x] 6.1 Give `dev/simulator/browser.mjs` `choose(id, value)`, and add the checks of design §9 to the "web UI library" step in `dev/simulator/check.mjs`. Verify:
  - `npm run simulator:check` passes;
  - it fails naming "web UI library" for a plugin copy (`--plugin`) whose `plugin.js` is 0.4.0's;
  - `--reader-only` still runs without Chrome.
  - Outcome on 2026-10-12: the check passed, with a plugin copy of 0.4.0 it failed naming "web UI library" for requesting neither Reading now nor Finished, and `--reader-only` passed with `$CHROME` pointing at nothing. How often the check passes is under task 7.2.
- [x] 6.2 Update "Running in the simulator" in `docs/development.md`: the step table and the new screenshots. Verify the documented commands as written.

## 7. Integration

- [x] 7.1 Run `npm test` and confirm it passes offline, with Node sending every request but those to `127.0.0.1` to a closed proxy. Record the outcome here.
  - Outcome on 2026-10-12: all 336 tests passed in about 3.5 s, with `NODE_USE_ENV_PROXY=1` and the proxies set to `127.0.0.1:9`.
- [x] 7.2 Run `npm run simulator:check` and look at its screenshots of the covers, a shelf and a book's details. Then take a screenshot of the card's library at a phone's width, 390 px, and confirm the rows fit without scrolling sideways. Record the outcome here.
  - Outcome on 2026-10-12, firmware `26ccbe2` and simulator `1915ee0`: `npm run simulator:check` passed all nine steps in one run of five, and "web UI library" took about 8.5 s. Each of the other four failed on one request whose query or form fields the simulator's web server lost. Each such request arrived within a few milliseconds of the simulator restarting its WebSocket server after a relay or a fetch, and its log shows the request with nothing done for it. The lost requests were the session check after the card's sign-in, a page of Reading now or of Finished (twice, once in "web UI send"), and the listing of `/Litres`, which it answered with the root. The sign-in step is unchanged by this change; loading the library now makes five fetches instead of three, so it meets the race more often. "Running in the simulator" now describes it.
  - The screenshots of the passing run show the covers with the series and progress lines, the Reading now shelf with its six books, and a book's details with its annotation, genres, year and EPUB size. In the simulator's web UI at 390 px wide, with a book's details open, the page was 390 px wide to scroll and no element of the card's library reached past it: titles wrap beside their covers, and the shelf and sort menus fit on one line.
- [x] 7.3 The developer runs `npm run simulator -- --production` with their test client id and loads the library on the card, which uses no download. They confirm that:
  - covers show, from the host task 1.2 found;
  - each shelf's count matches what Litres shows for the list of that name, less archived books;
  - Recently read and the progress on a few books they know look right;
  - a book's details show its annotation, genres and EPUB size, and the simulator's log holds no file-link request.

  Remind the developer to sign out on the card afterwards, since the production card keeps a live session. Record the outcome here.
  - Outcome on 2026-10-12: the developer ran `npm run simulator -- --production` with their test client id, loaded the library on the card, and reported that it works. The simulator's log shows "my books", the archive, Reading now and Finished at 100 per page, one page each, then the details and files of two books, one request each, and no file-link request. The developer was reminded to sign out on the card.

## Workflow follow-up

- Open a PR for the implementation that references this change's GitHub issue.
- Archive `enrich-web-library` after review, and close its issue.
- Tell whoever picks up `show-litres-position` that the row's second line is where the reading position goes.
