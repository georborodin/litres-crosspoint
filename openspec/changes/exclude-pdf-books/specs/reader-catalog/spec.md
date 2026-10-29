## ADDED Requirements

### Requirement: Only books Litres delivers as EPUB
Each of the four lists SHALL hold only the user's books of the two types Litres delivers as EPUB: books in Litres' own format (`art_type` 0) and EPUB books (`art_type` 24). PDF books, audiobooks and every other type SHALL be left out of all four lists. The reader SHALL get this by asking Litres for those two types alone, `art_types=0&art_types=24`, without `art_groups`. Litres applies the filter before it cuts a page.

#### Scenario: PDF book left out of Recent
- **WHEN** the user's most recently acquired books include a PDF book
- **THEN** Recent doesn't show it, and shows the books before and after it in order

#### Scenario: PDF book left out of the other lists
- **WHEN** the user is reading a PDF book, has finished one, or has moved one to the archive
- **THEN** it doesn't appear in Reading now, Finished or Archive

#### Scenario: Both types listed
- **WHEN** the user owns books in Litres' own format and EPUB books
- **THEN** both kinds appear in the lists, together, in each list's order

#### Scenario: Pages stay full
- **WHEN** PDF books sit between the books a list shows
- **THEN** each page holds 16 books of the two types, except the last, and the next page starts right after the page's last book

### Requirement: Books left out explained in the README
The plugin's README SHALL say that the reader's lists hold the user's books in Litres' own format and EPUB books, and that PDF books and audiobooks aren't listed on the reader. It SHALL say that the web UI card's library still lists PDF books, marked as not available as EPUB.

#### Scenario: Reading about the lists
- **WHEN** a user reads the README's part on the reader's lists
- **THEN** it says which books the lists hold, that PDF books and audiobooks aren't among them, and that the card's library lists PDF books

## MODIFIED Requirements

### Requirement: Recent books list
When a session is stored, the Recent list SHALL show the user's books in Litres' own format and EPUB books, most recently acquired first, as returned by Litres' "my books" list filtered to those two types. Books the user has moved to the archive appear in the Archive list instead.

#### Scenario: Signed-in user opens the plugin
- **WHEN** a signed-in user opens the Litres plugin on the reader and chooses Recent
- **THEN** the reader shows their books in Litres' own format and EPUB books, most recently acquired first

#### Scenario: Audiobooks left out
- **WHEN** the user owns both text books and audiobooks
- **THEN** no audiobook appears in the list

#### Scenario: No books
- **WHEN** the user owns no books of the two types, for example only PDF books and audiobooks
- **THEN** the reader shows an empty list rather than an error

#### Scenario: Archived books left out
- **WHEN** the user has moved a book to the archive
- **THEN** it appears in Archive and not in Recent

### Requirement: Reading now list
The Reading now list SHALL show the user's books in Litres' own format and EPUB books that they have started and not finished, most recently read first, as returned by Litres' in-progress list filtered to those two types.

#### Scenario: Books being read
- **WHEN** the user has started some books and finished others
- **THEN** Reading now shows the started, unfinished ones, the most recently read first

#### Scenario: Audiobooks left out
- **WHEN** the user is also listening to an audiobook
- **THEN** it doesn't appear in Reading now

### Requirement: Finished list
The Finished list SHALL show the user's books in Litres' own format and EPUB books that they have finished, most recently read first, as returned by Litres' finished list filtered to those two types.

#### Scenario: Finished books
- **WHEN** the user has finished some books
- **THEN** Finished shows them, the most recently read first

#### Scenario: Audiobooks left out
- **WHEN** the user has also finished an audiobook
- **THEN** it doesn't appear in Finished

### Requirement: Archive list
The Archive list SHALL show the user's books in Litres' own format and EPUB books that they have moved to the archive on Litres, most recently archived first, as returned by Litres' archive list filtered to those two types.

#### Scenario: Archived books
- **WHEN** the user has moved books to the archive
- **THEN** Archive shows them, the most recently archived first

#### Scenario: Audiobooks left out
- **WHEN** the user has also archived an audiobook
- **THEN** it doesn't appear in Archive

### Requirement: Pages of 16 books
Each list SHALL show its books 16 at a time, in the list's order, asking Litres for one page at a time. While more of the list's books exist past a page, the reader SHALL offer a next page, which starts right after that page's last book. Past the first page, it SHALL offer a previous page.

#### Scenario: Large library
- **WHEN** a list holds more than 16 books
- **THEN** the reader shows the first 16 in that list's order and a next-page control

#### Scenario: Next page
- **WHEN** the user chooses the next page from the first
- **THEN** the reader shows the list's books from the 17th on, at most 16 of them, with a previous-page control, and with a next-page control only if more books follow

#### Scenario: Previous page
- **WHEN** the user chooses the previous page from the second
- **THEN** the reader shows the first 16 books again

#### Scenario: Every book reachable
- **WHEN** the user steps through a list's pages to the last one
- **THEN** each of the list's books appears once, in the list's order, and the last page offers no next page

#### Scenario: Exactly 16 books
- **WHEN** a list holds exactly 16 books
- **THEN** the reader shows them with no next-page control

#### Scenario: Audiobooks don't count
- **WHEN** the user's books in a list mix audiobooks with the books the list shows
- **THEN** each page holds 16 of the books the list shows, except the last, and a next page appears only when more of them follow
