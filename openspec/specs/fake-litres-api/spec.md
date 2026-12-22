# fake-litres-api Specification

## Purpose

A local stand-in for the parts of the Litres API the plugin uses, so plugin behaviour can be tested in-process and on a real reader over the LAN without a Litres account.
## Requirements
### Requirement: Runs with Node alone
The fake API SHALL run using only Node built-in modules, with no third-party packages and no network access to Litres.

#### Scenario: Fresh checkout
- **WHEN** a developer starts the fake API on a fresh checkout without installing any packages
- **THEN** it starts and serves requests

### Requirement: In-process use from tests
The fake API SHALL be startable from test code on a free local port, report its base URL, and shut down cleanly when the test finishes.

#### Scenario: Ephemeral port
- **WHEN** a test starts the fake API without choosing a port
- **THEN** the fake listens on a free local port and returns its base URL

#### Scenario: Shutdown
- **WHEN** a test stops the fake API
- **THEN** the port is released and nothing left open keeps the test process alive

### Requirement: LAN mode for real readers
The fake API SHALL provide a command that listens on all network interfaces at a chosen port and prints the base URLs a reader on the same network can use, together with a session id for the seeded test user.

#### Scenario: Start for device testing
- **WHEN** a developer starts the fake API in LAN mode
- **THEN** it prints at least one base URL built from the machine's LAN address, and a session id the plugin can use as its token

### Requirement: Production base path
The fake API SHALL serve its endpoints under the same path prefix as production, `/foundation/api`, so pointing the plugin at the fake only changes the origin.

#### Scenario: Same path, different origin
- **WHEN** a client sends a request whose path works against production to the fake's origin
- **THEN** the request reaches the fake's equivalent endpoint

### Requirement: Success envelope
Successful responses SHALL be JSON objects of the form `{"status": <code>, "error": null, "payload": {...}}`, where `status` equals the HTTP status code.

#### Scenario: Successful request
- **WHEN** an endpoint succeeds
- **THEN** the body's `status` equals the HTTP status, `error` is null, and the result is under `payload`

### Requirement: Error envelope
Error responses SHALL be JSON objects of the form `{"status": <code>, "error": {"type": "<name>", ...}}` with no `payload` key. They SHALL use production's error `type` names and include `title`, `detail` or `code` only where production does.

#### Scenario: Error body shape
- **WHEN** an endpoint fails
- **THEN** the body's `status` equals the HTTP status, `error` is an object with a string `type`, and there is no `payload` key

### Requirement: Unknown routes
Requests to paths the fake doesn't serve SHALL get HTTP 404 with an empty body, the way production's gateway answers them.

#### Scenario: Unknown path
- **WHEN** a client requests a path that no endpoint serves
- **THEN** the fake responds 404 with an empty body

### Requirement: Session header
The fake SHALL identify the user from the `Session-Id` request header, accepting only session ids it issued and hasn't revoked.

#### Scenario: Valid session
- **WHEN** a request to a user endpoint carries a session id the fake issued
- **THEN** the fake handles the request as that session's user

### Requirement: Missing or invalid session
User endpoints SHALL answer a request with no `Session-Id` header, or with an unknown or revoked session id, with HTTP 403 and error type `PermissionMissing`, titled "Permission required for this endpoint is missing", as production does.

#### Scenario: No session header
- **WHEN** a request to a user endpoint has no `Session-Id` header
- **THEN** the fake responds 403 with error type `PermissionMissing`

#### Scenario: Unknown session id
- **WHEN** a request carries a `Session-Id` the fake never issued
- **THEN** the fake responds 403 with error type `PermissionMissing`

#### Scenario: Revoked session
- **WHEN** a test revokes a session and a request then uses it
- **THEN** the fake responds 403 with error type `PermissionMissing`

### Requirement: Current user endpoint
`GET /users/me` SHALL return the signed-in user's profile in the success envelope, with the same key paths and value types as production's response.

#### Scenario: Signed in
- **WHEN** a request with a valid session calls `GET /users/me`
- **THEN** the fake responds 200 with the user's profile under `payload.data`

#### Scenario: Not signed in
- **WHEN** `GET /users/me` is called without a valid session
- **THEN** the fake responds 403 with error type `PermissionMissing`

### Requirement: Deterministic seeded data
Given the same seed, the fake SHALL serve the same users and data and issue the same session id for the seeded user, so tests are repeatable.

#### Scenario: Same seed
- **WHEN** two fake instances start with the same seed
- **THEN** they serve identical data and issue the same session id for the seeded user

### Requirement: Synthetic data only
Everything the fake serves SHALL be invented test data: no real Litres user data and no copyrighted text.

#### Scenario: Seeded profile
- **WHEN** the fake serves the seeded user's profile
- **THEN** every value in it is invented for testing

### Requirement: Request log
The fake SHALL record each request it receives, with method, path, query and headers, so tests can assert what a client sent. The record SHALL keep every value of a repeated query parameter, in the order sent.

#### Scenario: Asserting a sent header
- **WHEN** a test inspects the request log after the plugin calls the fake
- **THEN** it can see that request's method, path, query and headers, including `Session-Id`

#### Scenario: Repeated parameter
- **WHEN** a client requests a list with `art_types=0&art_types=24`
- **THEN** the request log shows both values, 0 first

### Requirement: Registered OAuth clients
The fake SHALL know a set of OAuth clients, each with the grant types it may use. By default it SHALL register the plugin's placeholder `client_id` with the device-code grant.

#### Scenario: Placeholder client
- **WHEN** a device-code request uses the plugin's placeholder `client_id`
- **THEN** the fake accepts it

#### Scenario: Unknown client
- **WHEN** a device-code or token request uses a `client_id` the fake doesn't know
- **THEN** the fake responds 401 with error type `InvalidClientIdError`

#### Scenario: Client without the device-code grant
- **WHEN** a device-code request uses a known client that lacks the device-code grant
- **THEN** the fake responds 400 with error type `UnauthorizedClientAPIError`

### Requirement: Device authorization endpoint
`POST /oauth/authorize-device` SHALL accept a form-encoded `client_id` and optional `scope`, and return in the success envelope, under `payload.data`, a `device_code`, a `user_code`, a `verification_uri`, a `verification_uri_complete` that carries the user code, `expires_in` and `interval`, with production's key paths and value types.

#### Scenario: New device code
- **WHEN** a client posts a registered `client_id` to `POST /oauth/authorize-device`
- **THEN** the fake responds 200 with a new device code and user code under `payload.data`

#### Scenario: Verification link reachable from a reader
- **WHEN** the request reached the fake through a LAN address
- **THEN** `verification_uri` and `verification_uri_complete` point to the fake's approval page at that same address

### Requirement: Approval page
The fake SHALL serve an HTML approval page standing in for Litres' device-connect page. It SHALL pre-fill the user code from the `code` query parameter and let the person approve or deny the code as the seeded user, without a password.

#### Scenario: Approve from a phone
- **WHEN** someone opens `verification_uri_complete` in a browser and approves
- **THEN** the code is marked approved for the seeded user

#### Scenario: Deny
- **WHEN** someone denies the code on the approval page
- **THEN** the code is marked denied

#### Scenario: Unknown code
- **WHEN** someone submits a code the fake never issued or that has expired
- **THEN** the page says the code is invalid and nothing changes

### Requirement: Device token endpoint
`POST /oauth/token` with form fields `grant_type=urn:ietf:params:oauth:grant-type:device_code`, `device_code` and `client_id` SHALL answer each poll as production does, in the error envelope until the code is approved, and with a new session in the success envelope after.

#### Scenario: Pending
- **WHEN** a client polls a code nobody has approved yet
- **THEN** the fake responds 403 with error type `AuthorizationPendingError`

#### Scenario: Approved
- **WHEN** a client polls a code that was approved
- **THEN** the fake responds 200 with `access_token`, `token_type`, `expires_in`, `refresh_token`, `scope` and `sid` under `payload.data`, where `sid` is a new session id for the approving user that the fake's user endpoints accept

#### Scenario: Denied
- **WHEN** a client polls a code that was denied
- **THEN** the fake responds 403 with error type `AccessDeniedError`

#### Scenario: Expired
- **WHEN** a client polls a code whose lifetime has passed
- **THEN** the fake responds 403 with error type `ExpiredTokenError`

#### Scenario: Unknown device code
- **WHEN** a client polls a device code the fake never issued, or one issued to another client
- **THEN** the fake responds 400 with error type `InvalidAuthCodeError`

### Requirement: Poll rate limit
The fake SHALL accept at most one poll per device code per `interval`, answering faster polls with HTTP 429, error type `TooManyRequests` and a `Retry-After` header, as production does. Tests SHALL be able to set the interval and code lifetime.

#### Scenario: Polling too fast
- **WHEN** a client polls the same device code twice within one interval
- **THEN** the second poll gets 429 with error type `TooManyRequests` and a `Retry-After` header

#### Scenario: Short interval for tests
- **WHEN** a test starts the fake with a shorter interval and lifetime
- **THEN** device codes report and enforce those values

### Requirement: Approval from tests
Tests SHALL be able to approve or deny an issued user code directly, without loading the approval page.

#### Scenario: Approve in a test
- **WHEN** a test approves the user code the plugin displayed
- **THEN** the plugin's next poll receives a session

### Requirement: Sign-out endpoint
`POST /auth/logout` SHALL end the session given in `Session-Id` and return a new anonymous session id under `payload.data.sid`, as production does.

#### Scenario: Sign out
- **WHEN** a client posts to `POST /auth/logout` with a valid session
- **THEN** the fake responds 200, and later requests with that session get 403 `PermissionMissing`

#### Scenario: Sign out without a session
- **WHEN** a client posts to `POST /auth/logout` without a valid session
- **THEN** the fake responds 403 with error type `PermissionMissing`

### Requirement: My books list
`GET /users/me/arts` SHALL return the session user's books, most recently acquired first, in the success envelope with the items under `payload.data` and `next_page` and `previous_page` under `payload.pagination`, with production's key paths and value types. It SHALL honour the `art_groups` filter, `limit` (at most 100) and the `after` cursor, and SHALL leave out books the user has moved to the archive.

#### Scenario: Text books only
- **WHEN** a client requests `GET /users/me/arts?art_groups=1`
- **THEN** only text books are returned

#### Scenario: Limit and next page
- **WHEN** a client requests fewer books than the user owns
- **THEN** the fake returns that many and a `next_page` whose `after` cursor returns the following books

#### Scenario: Not signed in
- **WHEN** the list is requested without a valid session
- **THEN** the fake responds 403 with error type `PermissionMissing`

#### Scenario: Archived books left out
- **WHEN** a client requests `GET /users/me/arts`
- **THEN** no book the user has moved to the archive is returned

### Requirement: Seeded library
The seeded user SHALL own a deterministic library of invented book records with public-domain titles and authors, including both text books and audiobooks, and more than 16 text books so that Recent on the reader spans a second page.

#### Scenario: Seeded books
- **WHEN** the seeded user's books are listed
- **THEN** the list holds more than 16 text books and at least one audiobook, each with a public-domain title and author

### Requirement: Reading states in the seeded library
The seeded user's books SHALL have deterministic reading states: some started and not finished, some finished, each with the time it was last read, and some moved to the archive, each with the time it was archived. Each state SHALL include at least one audiobook, and more than 16 text books SHALL stay out of the archive. Each book SHALL be in one state at a time, as the fake models production: an archived book is neither being read nor finished, so Reading now and Finished never list it, as "my books" doesn't.

#### Scenario: Seeded states
- **WHEN** the seeded user's books are listed
- **THEN** some are started, some finished and some archived, each of these states includes an audiobook, and more than 16 text books aren't archived

#### Scenario: Same seed
- **WHEN** two fakes start with the same seed
- **THEN** their books have the same reading states and times

#### Scenario: Archived books in no other list
- **WHEN** a client pages through "my books", Reading now, Finished and the archive, with generated books in the library
- **THEN** no book the archive list holds is in any of the other three

### Requirement: Reading now endpoint
`GET /users/me/arts/in-progress` SHALL return the session user's started, unfinished books, most recently read first, with the same envelope, item shape, `art_groups` filter, `limit` and cursors as `GET /users/me/arts`.

#### Scenario: Text books being read
- **WHEN** a client requests `GET /users/me/arts/in-progress?art_groups=1`
- **THEN** the fake returns the started, unfinished text books, the most recently read first

#### Scenario: Paging
- **WHEN** a client follows `next_page` from a first page smaller than the list
- **THEN** it gets the following books, none of them repeated

#### Scenario: Not signed in
- **WHEN** the list is requested without a valid session
- **THEN** the fake responds 403 with error type `PermissionMissing`

### Requirement: Finished endpoint
`GET /users/me/arts/finished` SHALL return the session user's finished books, most recently read first, with the same envelope, item shape, `art_groups` filter, `limit` and cursors as `GET /users/me/arts`.

#### Scenario: Finished text books
- **WHEN** a client requests `GET /users/me/arts/finished?art_groups=1`
- **THEN** the fake returns the finished text books, the most recently read first

#### Scenario: Paging
- **WHEN** a client follows `next_page` from a first page smaller than the list
- **THEN** it gets the following books, none of them repeated

#### Scenario: Not signed in
- **WHEN** the list is requested without a valid session
- **THEN** the fake responds 403 with error type `PermissionMissing`

### Requirement: Archive endpoint
`GET /users/me/arts/archive` SHALL return the session user's archived books, most recently archived first, with the same envelope, item shape, `art_groups` filter, `limit` and cursors as `GET /users/me/arts`.

#### Scenario: Archived text books
- **WHEN** a client requests `GET /users/me/arts/archive?art_groups=1`
- **THEN** the fake returns the archived text books, the most recently archived first

#### Scenario: Paging
- **WHEN** a client follows `next_page` from a first page smaller than the list
- **THEN** it gets the following books, none of them repeated

#### Scenario: Not signed in
- **WHEN** the list is requested without a valid session
- **THEN** the fake responds 403 with error type `PermissionMissing`

### Requirement: Page-number paging on the book lists
`GET /users/me/arts`, `/users/me/arts/in-progress`, `/users/me/arts/finished` and `/users/me/arts/archive` SHALL also page by page number, as production does. A request with `page` or `page_size` SHALL get page `page` of `page_size` books: the list's books after the `art_groups` filter, in the list's order, from position (`page` − 1) × `page_size`, `limit` of them or as many as are left, where `limit` defaults to `page_size`. `next_page` SHALL be the request's path and query with `page` set to the next page and moved to the end, only while more books exist past the page, and `previous_page` the same with the page before, from page 2 on. A request with neither parameter SHALL page by cursor as before.

#### Scenario: Page with a look-ahead
- **WHEN** a client requests `page=1&page_size=16&limit=17` of a list holding more than 17 books
- **THEN** it gets the list's first 17 books, a `next_page` ending in `page=2`, and no `previous_page`

#### Scenario: The next page starts after the page
- **WHEN** the client then requests `page=2` with the same `page_size` and `limit`
- **THEN** the books start with the 17th, the one page 1 held past its 16

#### Scenario: Last page and past the end
- **WHEN** a client requests the page holding the list's last book, and then the page after it
- **THEN** the first has no `next_page`, and the second answers 200 with no books, no `next_page`, and a `previous_page` to the page before

#### Scenario: Limit left out
- **WHEN** a client requests `page=1&page_size=5` without `limit`
- **THEN** it gets 5 books

#### Scenario: Links keep the query
- **WHEN** a client requests a page with `art_groups` repeated
- **THEN** `next_page` and `previous_page` keep every other parameter in order, repeats included, with `page` last

### Requirement: Page-number errors
The fake SHALL refuse page-number requests as production does, with 422 `ParamValidationError`. A `page` outside 1–10 000, or a `page_size` or `limit` outside 1–100, or any of them not a whole number, SHALL get the generic `detail` and an `error_descriptions` entry for each such parameter, with its `loc`, `msg` and `type`. Then, in this order, each with production's `detail` and no `error_descriptions`: page parameters with an `after` or `before` cursor, `page` without `page_size` or the reverse, and `limit` below `page_size`. Without a valid session, the fake SHALL answer 403 `PermissionMissing` whatever the page parameters.

#### Scenario: Out of range
- **WHEN** a client requests `page=0&page_size=16` with a session
- **THEN** the fake responds 422 `ParamValidationError` whose `error_descriptions` hold one entry with `loc` `["query", "page"]`

#### Scenario: Mixed with a cursor
- **WHEN** a client requests `page=1&page_size=16` with an `after` cursor
- **THEN** the fake responds 422 `ParamValidationError` with the detail "Unable to determine pagination type. Use either page pagination params or cursor pagination params, not both"

#### Scenario: Not paired
- **WHEN** a client requests `page=1` without `page_size`, or `page_size=16` without `page`
- **THEN** the fake responds 422 `ParamValidationError` with the detail "page and page_size must be passed together"

#### Scenario: Limit below the page size
- **WHEN** a client requests `page=1&page_size=16&limit=15`
- **THEN** the fake responds 422 `ParamValidationError` with the detail "limit must be greater than or equal to page_size"

#### Scenario: Signed out
- **WHEN** a client requests `page=0&page_size=16` without a valid session
- **THEN** the fake responds 403 `PermissionMissing`

### Requirement: File links
`GET /arts/files/{file id}/link` SHALL return, for a book the session user owns, an absolute link to the book's file under `payload.data.link`, in the success envelope with production's key paths and value types. The link SHALL be built from the request's `Host` header, so a reader on the LAN can reach it.

#### Scenario: Owned book
- **WHEN** a signed-in client requests the link for the `release_file_id` of one of the user's books
- **THEN** the fake responds 200 with a link under `payload.data.link`

#### Scenario: Link reachable from a reader
- **WHEN** the request reached the fake through a LAN address
- **THEN** the link points at that same address

#### Scenario: Unknown file
- **WHEN** a client requests a link for a file id the fake doesn't know, with or without a session
- **THEN** the fake responds 404 with error type `ResourceNotFoundByID`

#### Scenario: Book the user doesn't own
- **WHEN** a signed-in client requests the link for the file of a book the user doesn't own
- **THEN** the fake responds 401 with error type `Unauthorized`

#### Scenario: Not signed in
- **WHEN** a client requests the link for a known file without a valid session
- **THEN** the fake responds 401 with error type `Unauthorized`

### Requirement: Book files
The fake SHALL serve the file behind each link it issued, with no session needed. For a link requested with `extension=epub` it SHALL be a small, valid EPUB holding the book's title, author and invented text, served as `application/epub+zip`. The same book SHALL always give the same bytes. For any other format the fake SHALL respond 404.

#### Scenario: Fetch an EPUB
- **WHEN** a client fetches a link requested with `extension=epub`, without any session header
- **THEN** the fake responds 200 with an EPUB whose metadata holds the book's title and author

#### Scenario: Other formats
- **WHEN** a client fetches a link that was requested without `extension=epub`
- **THEN** the fake responds 404

#### Scenario: Unknown link
- **WHEN** a client fetches a file path the fake never issued
- **THEN** the fake responds 404

### Requirement: Per-book download limit
Each link the fake issues SHALL count as one download of that book for that user, and tests SHALL be able to read the count. When a test sets a limit, the fake SHALL refuse a link for a book that has used it up, with 401 and error type `Unauthorized`, and issue none. Without a limit, links SHALL be unlimited.

#### Scenario: Counting
- **WHEN** a client requests the same book's link twice
- **THEN** the fake reports two downloads of that book

#### Scenario: Limit used up
- **WHEN** a test has set a limit of one and a book's link has been requested once
- **THEN** the next link request for that book gets 401 with error type `Unauthorized`, and the count stays at one

### Requirement: Generated library
Tests and the fake's LAN mode SHALL be able to add a given number of generated books to the seeded user's library. The generated books SHALL be invented, deterministic from the seed, and come after the seeded books in each list's order. Without that option, the library SHALL be the seeded one alone.

#### Scenario: Larger library
- **WHEN** a test starts the fake with 250 generated books
- **THEN** the seeded user's lists hold the generated books too, and "my books" filtered to text books spans more than one page of 100 books

#### Scenario: Seeded books first
- **WHEN** the fake has generated books
- **THEN** each of the four lists starts with the books it holds without them, in the same order

#### Scenario: Same seed
- **WHEN** two fakes start with the same seed and the same number of generated books
- **THEN** they serve the same books in the same order

#### Scenario: From the command line
- **WHEN** a developer starts the fake in LAN mode with a number of generated books
- **THEN** the seeded user's lists hold those books too

#### Scenario: Default
- **WHEN** the fake starts without generated books
- **THEN** it serves the seeded library alone

### Requirement: Kinds of books in the generated library
The generated library SHALL include text books in Litres' own format, EPUB books, audiobooks and archived books, and at least one of each kind of book the web UI card can't send: a PDF book, a DRM-protected book, a book without a file, and a book Litres doesn't mark as the user's own. Each kind the card can't send SHALL be in "my books", out of the archive, since "my books" is the card's library. It SHALL also include a book without a cover, a book whose cover the fake doesn't serve, and a book in a series without numbers. Each SHALL carry the item fields production gives such a book.

#### Scenario: Each kind
- **WHEN** the generated books are listed
- **THEN** they include text books in Litres' own format, EPUB books, audiobooks and archived books, and at least one PDF book, one DRM-protected book, one book without a file and one book not marked as the user's own

#### Scenario: Covers and series
- **WHEN** the generated books are listed
- **THEN** one has no cover address, one has a cover address the fake answers with 404, and one is in a series that gives it no number

#### Scenario: Unsendable books in my books
- **WHEN** a client pages through "my books" filtered to text books, with generated books in the library
- **THEN** it finds a PDF book, a DRM-protected book, a book without a file and a book not marked as the user's own, and the archive holds none of these four

### Requirement: PDF and EPUB books in the text-books filter
The `art_groups` filter SHALL count PDF books and EPUB books as text books, as production does.

#### Scenario: Listing text books
- **WHEN** a client lists the user's books with `art_groups=1`
- **THEN** PDF books and EPUB books are among them, and audiobooks aren't

### Requirement: Covers
The fake SHALL serve an image at the cover address of each book it lists, on its own origin and with no session needed, the same image each time for the same book. A cover address the fake doesn't know SHALL get 404.

#### Scenario: Fetch a cover
- **WHEN** a client fetches the cover address of one of the fake's books, without a session
- **THEN** the fake responds 200 with an image

#### Scenario: Same book, same image
- **WHEN** a client fetches the same book's cover twice
- **THEN** both answers hold the same bytes

#### Scenario: Cover reachable from a browser on the LAN
- **WHEN** a client lists books through a LAN address of the fake
- **THEN** each book's cover address leads to the fake at that same address

#### Scenario: Unknown cover
- **WHEN** a client fetches a cover address the fake doesn't serve
- **THEN** the fake responds 404

### Requirement: Reading state on each book
The fake's book records SHALL give each book's reading state in the fields production uses, in agreement with the fake's Reading now and Finished lists: `read_percent` for how far the user has read, `read_at` for when they last read the book, and `is_finished` for the user's mark that they finished it. `purchased_at` and `interacted_at` SHALL hold times, as in production.

#### Scenario: Book being read
- **WHEN** a book in the fake's Reading now list is listed
- **THEN** its record gives `read_percent` above 0 and below 100, a time in `read_at`, and `is_finished` false

#### Scenario: Finished book
- **WHEN** a book in the fake's Finished list is listed
- **THEN** its record gives `is_finished` true and a time in `read_at`

#### Scenario: Finished before the end
- **WHEN** the seeded user's finished books are listed
- **THEN** at least one of them gives `read_percent` below 100

#### Scenario: Not started
- **WHEN** a book in neither list is listed
- **THEN** its record gives `read_percent` 0, `read_at` null and `is_finished` false

#### Scenario: Same record in every list
- **WHEN** a book appears both in "my books" and in the Reading now or Finished list
- **THEN** its record is the same in both

#### Scenario: Times of acquiring and archiving
- **WHEN** any book is listed
- **THEN** `purchased_at` gives when it was acquired, and `interacted_at` when it was archived, or when it was acquired if it isn't archived

### Requirement: Book details endpoint
`GET /arts/{art id}` SHALL return the details of a book in the fake's library in the success envelope under `payload.data`, with production's key paths and value types. They SHALL include an invented annotation with paragraph markup, and the book's genres. An id the fake doesn't know SHALL get the error production gives.

#### Scenario: Known book
- **WHEN** a signed-in client requests the details of one of the user's books
- **THEN** the fake responds 200 with the book's annotation and genres under `payload.data`

#### Scenario: Same seed
- **WHEN** two fakes start with the same seed
- **THEN** they give every book the same details

#### Scenario: Unknown book
- **WHEN** a client requests the details of an id the fake doesn't know
- **THEN** the fake responds with the status and error type production gives

### Requirement: Book files endpoint
`GET /arts/{art id}/files/grouped` SHALL list a book's files by format, with each file's size, in production's key paths and value types. A book in Litres' own format and an EPUB book SHALL list an EPUB file the size of the EPUB the fake serves for it, and a PDF book SHALL list none. The request SHALL count no download.

#### Scenario: Book in Litres' own format
- **WHEN** a signed-in client requests the files of a book in Litres' own format
- **THEN** the list holds an EPUB file whose size is the number of bytes the fake serves for that book's EPUB

#### Scenario: PDF book
- **WHEN** a signed-in client requests the files of a PDF book
- **THEN** the list holds no EPUB file

#### Scenario: No download counted
- **WHEN** a client requests a book's files
- **THEN** the fake's download count for that book doesn't change

#### Scenario: Unknown book
- **WHEN** a client requests the files of an id the fake doesn't know
- **THEN** the fake responds with the status and error type production gives

### Requirement: Site from the Client-Host header
The fake SHALL take the Litres site of each request from its `Client-Host` header. Like production, it SHALL answer a request without the header, or with a host it doesn't know, as it answers for `www.litres.ru`.

#### Scenario: No header
- **WHEN** a client requests the seeded user's books without `Client-Host`
- **THEN** the answer is the same as with `Client-Host: www.litres.ru`

#### Scenario: Host the fake doesn't know
- **WHEN** a client sends `Client-Host: www.litres.com`, a host Litres doesn't have
- **THEN** the fake answers as for `www.litres.ru`

### Requirement: Authors' names by site
For litres.pl, the fake SHALL give each seeded author a name other than the one it gives for litres.ru, in every list it serves and in book details. Titles, and everything else about a book, SHALL be the same for every site.

#### Scenario: Lists for litres.pl
- **WHEN** a client requests the seeded user's books with `Client-Host: litres.pl`
- **THEN** each book's author has its litres.pl name, and each title is the same as for `www.litres.ru`

#### Scenario: Details for litres.pl
- **WHEN** a client requests a book's details with `Client-Host: litres.pl`
- **THEN** the book's persons carry their litres.pl names

#### Scenario: Generated books
- **WHEN** a test adds generated books and requests them with `Client-Host: litres.pl`
- **THEN** their authors have the litres.pl names too

### Requirement: Sites endpoint
`GET /domains` SHALL return the sites the fake knows, without a session, in the success envelope with production's key paths and value types: a list of domains, each with its subdomains. Every host the plugin offers as a Litres site SHALL be among the subdomains.

#### Scenario: Sites requested
- **WHEN** a client requests `GET /domains` without a session
- **THEN** the answer lists domains with their subdomains, and `www.litres.ru`, `litres.com`, `litres.pl`, `litres.az`, `litres.uz` and `litres-tr.com` are each among them

### Requirement: Art-type filter on the book lists
`GET /users/me/arts`, `/users/me/arts/in-progress`, `/users/me/arts/finished` and `/users/me/arts/archive` SHALL take `art_types` as production does: a query parameter repeated once per value, each value an art type's number. With it, a list SHALL keep only books whose `art_type` is one of the values and that also match `art_groups`. Without it, every list SHALL answer as before. The filter SHALL apply before a page is cut, in both paging modes. Paging links SHALL keep every `art_types` value, in order. A filter that matches none of the user's books SHALL get 200 with no books.

#### Scenario: The reader's types
- **WHEN** a signed-in client requests a list with `art_types=0&art_types=24`
- **THEN** it gets the list's books in Litres' own format and its EPUB books, in the list's order, and no PDF book or audiobook

#### Scenario: Together with art_groups
- **WHEN** a client requests `art_groups=1&art_types=4`
- **THEN** it gets only the list's PDF books

#### Scenario: Matching nothing
- **WHEN** a client requests `art_groups=2&art_types=0`
- **THEN** the fake answers 200 with no books, no `next_page` and no `previous_page`

#### Scenario: Matching nothing on a later page
- **WHEN** a client requests `art_groups=2&art_types=0&page=2&page_size=16`
- **THEN** the fake answers 200 with no books, no `next_page`, and a `previous_page` to page 1

#### Scenario: Pages by number skip other types
- **WHEN** PDF books sit between a list's other books, and a client requests pages 1 and 2 with `art_types=0&art_types=24&page_size=2&limit=3`
- **THEN** each page holds only books of the two types, page 2 starts with the book page 1 held past its 2, and page 1's `next_page` keeps both `art_types` values with `page=2` last

#### Scenario: Pages by cursor skip other types
- **WHEN** a client requests `art_types=0&art_types=24&limit=1` and follows `next_page`
- **THEN** each page holds the next book of the two types, never a PDF book or an empty page while more such books follow, and each `next_page` keeps both `art_types` values

#### Scenario: Without art_types
- **WHEN** a client requests a list with `art_groups=1` and no `art_types`
- **THEN** it gets the same books and links as before the filter existed, PDF books included

### Requirement: Art-type errors
The fake SHALL refuse an `art_types` value as production does when it isn't the number of one of production's art types: 0, 1, 4, 10, 11, 12, 16, 17, 18, 19, 22, 23, 24, 25, 26, 27 or 28. It SHALL answer 422 `ParamValidationError` with the generic `detail` and one `error_descriptions` entry per refused value. Each entry SHALL have `loc` `["query", "art_types", "<index>"]`, where the index is the value's position among the `art_types` values, as a string, and production's `msg` and `type`. Page-number checks come first: when the same request has page-number parameter errors, the `art_types` entries SHALL follow theirs in one 422. When the page parameters are refused by one of the rules between them, that 422 SHALL be the answer, without `art_types` entries. Without a valid session, the fake SHALL answer 403 `PermissionMissing` whatever the `art_types` values.

#### Scenario: Not a number
- **WHEN** a signed-in client requests `GET /users/me/arts?art_types=maybe&limit=1`
- **THEN** the fake responds 422 `ParamValidationError` whose `error_descriptions` hold one entry with `loc` `["query", "art_types", "0"]`, `msg` "Input should be 0, 1, 4, 10, 11, 12, 16, 17, 18, 19, 22, 23, 24, 25, 26, 27 or 28" and `type` `enum`

#### Scenario: A number that isn't an art type
- **WHEN** a signed-in client requests a list with `art_types=2`
- **THEN** the fake responds 422 with the same entry

#### Scenario: The second value refused
- **WHEN** a signed-in client requests a list with `art_types=0&art_types=maybe`
- **THEN** the fake responds 422 with one entry, whose `loc` is `["query", "art_types", "1"]`

#### Scenario: With a refused page number
- **WHEN** a signed-in client requests a list with `page=0&page_size=16&art_types=maybe`
- **THEN** the fake responds 422 with two entries, `["query", "page"]` first and `["query", "art_types", "0"]` second

#### Scenario: Signed out
- **WHEN** a client requests a list with `art_types=maybe` without a valid session
- **THEN** the fake responds 403 `PermissionMissing`

