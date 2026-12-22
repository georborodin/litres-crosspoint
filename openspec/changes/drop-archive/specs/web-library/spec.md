## MODIFIED Requirements

### Requirement: Every text book
Loading the library SHALL request Litres' "my books" list, filtered to text books, and follow its next page until there is none. The library SHALL hold the books of "my books" in that list's order, each book once. It SHALL NOT request Litres' archive list, so a book the user moved to the archive isn't in the library.

#### Scenario: More books than one page
- **WHEN** the user owns more text books than one page holds
- **THEN** the card follows the next pages to the end and shows every book once

#### Scenario: Archived books
- **WHEN** the user has moved text books to the archive on Litres
- **THEN** they aren't in the library, and the card requests no archive list

#### Scenario: Audiobooks left out
- **WHEN** the user owns both text books and audiobooks
- **THEN** only the text books appear in the library

#### Scenario: No books
- **WHEN** the user owns no text books outside the archive
- **THEN** the card says the library is empty rather than showing an error

### Requirement: Shelves
The card SHALL offer four shelves, All, Reading now, Not started and Finished, each with the number of books it holds, and SHALL show All when the library loads. Choosing a shelf SHALL show only its books and SHALL send no request.

#### Scenario: Library loads
- **WHEN** the library has loaded
- **THEN** All is chosen and the card shows how many books each shelf holds

#### Scenario: Choosing a shelf
- **WHEN** the user chooses Finished
- **THEN** the card shows only the books on that shelf, and no request is sent

#### Scenario: Empty shelf
- **WHEN** the user chooses a shelf that holds no books
- **THEN** the card says the shelf has no books

#### Scenario: No Archive shelf
- **WHEN** the library has loaded
- **THEN** no shelf is offered for the archive

### Requirement: What each shelf holds
Reading now and Finished SHALL hold the books of the library in Litres' Reading now and Finished lists, which the reader shows under those names, and Not started SHALL hold every other book of the library. A book that isn't in "my books" SHALL be on no shelf, even when Litres lists it as being read or finished: one the user moved to the archive, should Litres list it there, as well as one read through a subscription.

#### Scenario: Reading now
- **WHEN** a book in the library is in Litres' Reading now list
- **THEN** it is on the Reading now shelf

#### Scenario: Finished
- **WHEN** a book in the library is in Litres' Finished list
- **THEN** it is on the Finished shelf

#### Scenario: Not started
- **WHEN** a book in the library is in neither of Litres' Reading now and Finished lists
- **THEN** it is on the Not started shelf

#### Scenario: Archived book the user has read
- **WHEN** Litres' Reading now or Finished list holds a book the user moved to the archive, which "my books" leaves out
- **THEN** the card shows it on no shelf, not even All

#### Scenario: One shelf per book
- **WHEN** the library has loaded
- **THEN** each book is on All and on exactly one other shelf

#### Scenario: Book outside the library
- **WHEN** Litres lists a book as being read or finished that isn't in "my books", such as one read through a subscription
- **THEN** the card doesn't show it on any shelf

### Requirement: Sorting
The card SHALL sort the shown books by Recently acquired, Recently read, Title or Author, and SHALL choose Recently acquired when the library loads. Sorting SHALL keep the chosen shelf and search, and SHALL send no request. Books that compare equal SHALL keep the library's order.

#### Scenario: Recently acquired
- **WHEN** the books are sorted by Recently acquired
- **THEN** they are in the library's order, "my books" in Litres' order

#### Scenario: Recently read
- **WHEN** the books are sorted by Recently read
- **THEN** the books on the Reading now shelf come first, the most recently read first, then those on the Finished shelf the same way, then every other book in the library's order

#### Scenario: Title
- **WHEN** the books are sorted by Title
- **THEN** they are in alphabetical order of title, ignoring case, with `ё` as `е` and numbers compared by value, so "Volume 2" comes before "Volume 10"

#### Scenario: Author
- **WHEN** the books are sorted by Author
- **THEN** they are in alphabetical order of the author's name as Litres gives it, then of title, and books without an author come last

#### Scenario: Sorting a shelf
- **WHEN** the user sorts the books while a shelf is chosen and a search is typed
- **THEN** the card shows the same books in the new order, and no request is sent

### Requirement: Library explained in the README
The plugin's README SHALL describe the library on the card: how to open it, that it lists every text book except those the user moved to the archive on Litres, and that taking a book out of the archive brings it back, the search, the shelves and what each holds, the sort orders, the covers, progress and series on each row, the details and that they use no download, which books can't be sent and why, the mark for books on the reader, where sent books go, and that each send uses one of the book's downloads.

#### Scenario: Reading the README
- **WHEN** a user reads the plugin's README
- **THEN** it explains how to find and send any of their books from the web UI, which books can't be sent, and what each send costs

#### Scenario: Covers without internet
- **WHEN** a user reads the README's part on covers
- **THEN** it says that the browser loads covers from Litres itself, so they show only when the browser has internet access, which it may not have on the reader's own hotspot

#### Scenario: Archived books
- **WHEN** a user reads the README's part on the card's library
- **THEN** it says that books moved to the archive on Litres aren't listed, names no Archive shelf and no mark for archived books, and says that taking a book out of the archive brings it back
