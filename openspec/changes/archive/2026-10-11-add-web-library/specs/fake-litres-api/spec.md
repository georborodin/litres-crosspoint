# Spec Delta

## ADDED Requirements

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
The generated library SHALL include text books in Litres' own format, EPUB books, audiobooks and archived books, and at least one of each kind of book the web UI card can't send: a PDF book, a DRM-protected book, a book without a file, and a book Litres doesn't mark as the user's own. Each SHALL carry the item fields production gives such a book.

#### Scenario: Each kind
- **WHEN** the generated books are listed
- **THEN** they include text books in Litres' own format, EPUB books, audiobooks and archived books, and at least one PDF book, one DRM-protected book, one book without a file and one book not marked as the user's own

### Requirement: PDF and EPUB books in the text-books filter
The `art_groups` filter SHALL count PDF books and EPUB books as text books, as production does.

#### Scenario: Listing text books
- **WHEN** a client lists the user's books with `art_groups=1`
- **THEN** PDF books and EPUB books are among them, and audiobooks aren't
