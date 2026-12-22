## MODIFIED Requirements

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
