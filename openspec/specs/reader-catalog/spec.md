# reader-catalog Specification

## Purpose

What the reader shows when a signed-in user opens the Litres plugin: three lists of the user's Litres books that Litres delivers as EPUB, those in Litres' own format and EPUB books, Recent, Reading now and Finished, each 16 books a page. Books the user moved to the archive on Litres show in none of them. Selecting a book downloads it, as `reader-downloads` describes.
## Requirements
### Requirement: Recent books list
When a session is stored, the Recent list SHALL show the user's books in Litres' own format and EPUB books, most recently acquired first, as returned by Litres' "my books" list filtered to those two types. Books the user has moved to the archive are left out, as "my books" leaves them out.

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
- **THEN** it doesn't appear in Recent

### Requirement: Title and author on each row
Each row SHALL show the book's title and the name of the book's first listed person, which is normally its author.

#### Scenario: Book with an author
- **WHEN** a book in the list has a title and an author
- **THEN** its row shows both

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

### Requirement: Paging explained in the README
The plugin's README SHALL say that each list shows 16 books a page, with a next page after the books and a previous page before them, and that a book can repeat or be skipped at a page boundary when the list changes while the user pages.

#### Scenario: Reading about the lists
- **WHEN** a user reads the README's part on the reader's lists
- **THEN** it says the lists show 16 books a page, how to reach the next and the previous page, and that a list changing in between can repeat or skip a book at a page boundary

### Requirement: Three lists
When a session is stored, opening the Litres plugin on the reader SHALL offer three lists of the user's books, in this order: Recent, Reading now and Finished. Choosing one SHALL show its books, and Back SHALL return to the three lists. The reader SHALL offer no list of the archive, and SHALL never ask Litres for its archive list.

#### Scenario: Opening the plugin
- **WHEN** a signed-in user opens the Litres plugin on the reader
- **THEN** the reader offers Recent, Reading now and Finished, and sends no request until the user chooses one

#### Scenario: Back to the lists
- **WHEN** the user presses Back in a list
- **THEN** the reader offers the three lists again

#### Scenario: Empty list
- **WHEN** the user chooses a list that holds none of their text books
- **THEN** the reader shows an empty list rather than an error

#### Scenario: No archive
- **WHEN** a signed-in user opens the plugin and each of its lists
- **THEN** none of them is an Archive list, and no request goes to Litres' archive list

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

### Requirement: Archived books left out
A book the user has moved to the archive on Litres SHALL appear in none of the three lists. Recent leaves it out because Litres' "my books" list does. Reading now and Finished leave it out because Litres lists an archived book in neither, as the fake models production: each book is in one reading state, and being archived is one of them. Once the user takes the book out of the archive on Litres, it SHALL show again in the lists it belongs to, with nothing to change on the reader.

#### Scenario: Archived book
- **WHEN** the user has moved a book to the archive on Litres
- **THEN** none of the three lists shows it, on any page

#### Scenario: Archived while being read
- **WHEN** the user moves a book they are reading, or have finished, to the archive on Litres
- **THEN** it leaves Reading now or Finished, the next time that list is opened

#### Scenario: Taken out of the archive
- **WHEN** the user takes a book out of the archive on Litres
- **THEN** it shows again in Recent, and in Reading now or Finished when it belongs there, the next time the list is opened

### Requirement: Only books Litres delivers as EPUB
Each of the three lists SHALL hold only the user's books of the two types Litres delivers as EPUB: books in Litres' own format (`art_type` 0) and EPUB books (`art_type` 24). PDF books, audiobooks and every other type SHALL be left out of all three lists. The reader SHALL get this by asking Litres for those two types alone, `art_types=0&art_types=24`, without `art_groups`. Litres applies the filter before it cuts a page.

#### Scenario: PDF book left out of Recent
- **WHEN** the user's most recently acquired books include a PDF book
- **THEN** Recent doesn't show it, and shows the books before and after it in order

#### Scenario: PDF book left out of the other lists
- **WHEN** the user is reading a PDF book, or has finished one
- **THEN** it doesn't appear in Reading now or Finished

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

### Requirement: Archived books explained in the README
The plugin's README SHALL say plainly that books the user moved to the archive on Litres don't show in the plugin: not in any of the reader's lists, Reading now and Finished included, and not on the web UI card. It SHALL say that taking a book out of the archive on Litres brings it back.

#### Scenario: Reading about archived books
- **WHEN** a user reads the README's part on the reader's lists
- **THEN** it says that archived books show in none of the lists or on the card, and that taking a book out of the archive on Litres brings it back
