# reader-catalog Specification

## Purpose

What the reader shows when a signed-in user opens the Litres plugin: lists of the user's Litres books, starting with a single list of the most recently acquired text books.

## Requirements

### Requirement: Recent books list
When a session is stored, opening the Litres plugin on the reader SHALL show the user's text books, most recently acquired first, as returned by Litres' "my books" list filtered to text books.

#### Scenario: Signed-in user opens the plugin
- **WHEN** a signed-in user opens the Litres plugin on the reader
- **THEN** the reader shows their text books, most recently acquired first

#### Scenario: Audiobooks left out
- **WHEN** the user owns both text books and audiobooks
- **THEN** only the text books appear in the list

#### Scenario: No books
- **WHEN** the user owns no text books
- **THEN** the reader shows an empty list rather than an error

### Requirement: Title and author on each row
Each row SHALL show the book's title and the name of the book's first listed person, which is normally its author.

#### Scenario: Book with an author
- **WHEN** a book in the list has a title and an author
- **THEN** its row shows both

### Requirement: At most one page
The list SHALL show at most 16 books and SHALL NOT offer a next page, because the reader pages by page number and Litres pages by cursor.

#### Scenario: Large library
- **WHEN** the user owns more than 16 text books
- **THEN** the reader shows the 16 most recently acquired and no next-page control

### Requirement: Opening a book does nothing yet
Selecting a book in this list SHALL NOT request a file link or download anything, since each file-link request counts toward Litres' per-book download limit. Downloads arrive in a later change.

#### Scenario: Select a book
- **WHEN** the user selects a book in the list
- **THEN** no request for a file link is sent to Litres
