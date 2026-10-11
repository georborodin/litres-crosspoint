# reader-catalog Specification

## Purpose

What the reader shows when a signed-in user opens the Litres plugin: four lists of the user's Litres text books, Recent, Reading now, Finished and Archive, each with its first 16 books. Selecting a book downloads it, as `reader-downloads` describes.

## Requirements

### Requirement: Recent books list
When a session is stored, the Recent list SHALL show the user's text books, most recently acquired first, as returned by Litres' "my books" list filtered to text books. Books the user has moved to the archive appear in the Archive list instead.

#### Scenario: Signed-in user opens the plugin
- **WHEN** a signed-in user opens the Litres plugin on the reader and chooses Recent
- **THEN** the reader shows their text books, most recently acquired first

#### Scenario: Audiobooks left out
- **WHEN** the user owns both text books and audiobooks
- **THEN** only the text books appear in the list

#### Scenario: No books
- **WHEN** the user owns no text books
- **THEN** the reader shows an empty list rather than an error

#### Scenario: Archived books left out
- **WHEN** the user has moved a text book to the archive
- **THEN** it appears in Archive and not in Recent

### Requirement: Title and author on each row
Each row SHALL show the book's title and the name of the book's first listed person, which is normally its author.

#### Scenario: Book with an author
- **WHEN** a book in the list has a title and an author
- **THEN** its row shows both

### Requirement: At most one page
Each list SHALL show at most 16 books and SHALL NOT offer a next page, because the reader pages by page number and Litres pages by cursor.

#### Scenario: Large library
- **WHEN** a list holds more than 16 of the user's text books
- **THEN** the reader shows the first 16 in that list's order and no next-page control

### Requirement: Four lists
When a session is stored, opening the Litres plugin on the reader SHALL offer four lists of the user's books, in this order: Recent, Reading now, Finished and Archive. Choosing one SHALL show its books, and Back SHALL return to the four lists.

#### Scenario: Opening the plugin
- **WHEN** a signed-in user opens the Litres plugin on the reader
- **THEN** the reader offers Recent, Reading now, Finished and Archive, and sends no request until the user chooses one

#### Scenario: Back to the lists
- **WHEN** the user presses Back in a list
- **THEN** the reader offers the four lists again

#### Scenario: Empty list
- **WHEN** the user chooses a list that holds none of their text books
- **THEN** the reader shows an empty list rather than an error

### Requirement: Reading now list
The Reading now list SHALL show the user's text books that they have started and not finished, most recently read first, as returned by Litres' in-progress list filtered to text books.

#### Scenario: Books being read
- **WHEN** the user has started some text books and finished others
- **THEN** Reading now shows the started, unfinished ones, the most recently read first

#### Scenario: Audiobooks left out
- **WHEN** the user is also listening to an audiobook
- **THEN** it doesn't appear in Reading now

### Requirement: Finished list
The Finished list SHALL show the user's text books that they have finished, most recently read first, as returned by Litres' finished list filtered to text books.

#### Scenario: Finished books
- **WHEN** the user has finished some text books
- **THEN** Finished shows them, the most recently read first

#### Scenario: Audiobooks left out
- **WHEN** the user has also finished an audiobook
- **THEN** it doesn't appear in Finished

### Requirement: Archive list
The Archive list SHALL show the user's text books that they have moved to the archive on Litres, most recently archived first, as returned by Litres' archive list filtered to text books.

#### Scenario: Archived books
- **WHEN** the user has moved text books to the archive
- **THEN** Archive shows them, the most recently archived first

#### Scenario: Audiobooks left out
- **WHEN** the user has also archived an audiobook
- **THEN** it doesn't appear in Archive
