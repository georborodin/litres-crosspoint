# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Kinds of books in the generated library
The generated library SHALL include text books in Litres' own format, EPUB books, audiobooks and archived books, and at least one of each kind of book the web UI card can't send: a PDF book, a DRM-protected book, a book without a file, and a book Litres doesn't mark as the user's own. It SHALL also include a book without a cover, a book whose cover the fake doesn't serve, and a book in a series without numbers. Each SHALL carry the item fields production gives such a book.

#### Scenario: Each kind
- **WHEN** the generated books are listed
- **THEN** they include text books in Litres' own format, EPUB books, audiobooks and archived books, and at least one PDF book, one DRM-protected book, one book without a file and one book not marked as the user's own

#### Scenario: Covers and series
- **WHEN** the generated books are listed
- **THEN** one has no cover address, one has a cover address the fake answers with 404, and one is in a series that gives it no number
