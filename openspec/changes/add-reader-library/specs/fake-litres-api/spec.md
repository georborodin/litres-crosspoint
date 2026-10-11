# Spec Delta

## ADDED Requirements

### Requirement: Reading states in the seeded library
The seeded user's books SHALL have deterministic reading states: some started and not finished, some finished, each with the time it was last read, and some moved to the archive, each with the time it was archived. Each state SHALL include at least one audiobook, and more than 16 text books SHALL stay out of the archive.

#### Scenario: Seeded states
- **WHEN** the seeded user's books are listed
- **THEN** some are started, some finished and some archived, each of these states includes an audiobook, and more than 16 text books aren't archived

#### Scenario: Same seed
- **WHEN** two fakes start with the same seed
- **THEN** their books have the same reading states and times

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

## MODIFIED Requirements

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
