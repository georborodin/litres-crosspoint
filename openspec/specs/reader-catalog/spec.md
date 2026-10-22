# reader-catalog Specification

## Purpose

What the reader shows when a signed-in user opens the Litres plugin: four lists of the user's Litres text books, Recent, Reading now, Finished and Archive, each 16 books a page. Selecting a book downloads it, as `reader-downloads` describes.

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

### Requirement: Pages of 16 books
Each list SHALL show its books 16 at a time, in the list's order, asking Litres for one page at a time. While more of the list's books exist past a page, the reader SHALL offer a next page, which starts right after that page's last book. Past the first page, it SHALL offer a previous page.

#### Scenario: Large library
- **WHEN** a list holds more than 16 of the user's text books
- **THEN** the reader shows the first 16 in that list's order and a next-page control

#### Scenario: Next page
- **WHEN** the user chooses the next page from the first
- **THEN** the reader shows the list's books from the 17th on, at most 16 of them, with a previous-page control, and with a next-page control only if more books follow

#### Scenario: Previous page
- **WHEN** the user chooses the previous page from the second
- **THEN** the reader shows the first 16 books again

#### Scenario: Every book reachable
- **WHEN** the user steps through a list's pages to the last one
- **THEN** each of the list's text books appears once, in the list's order, and the last page offers no next page

#### Scenario: Exactly 16 books
- **WHEN** a list holds exactly 16 text books
- **THEN** the reader shows them with no next-page control

#### Scenario: Audiobooks don't count
- **WHEN** a list mixes text books and audiobooks
- **THEN** each page holds 16 text books, except the last, and a next page appears only when more text books follow

### Requirement: Paging explained in the README
The plugin's README SHALL say that each list shows 16 books a page, with a next page after the books and a previous page before them, and that a book can repeat or be skipped at a page boundary when the list changes while the user pages.

#### Scenario: Reading about the lists
- **WHEN** a user reads the README's part on the reader's lists
- **THEN** it says the lists show 16 books a page, how to reach the next and the previous page, and that a list changing in between can repeat or skip a book at a page boundary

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
