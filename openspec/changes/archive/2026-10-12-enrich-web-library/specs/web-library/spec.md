# Spec Delta

## ADDED Requirements

### Requirement: Cover on each row
Each row SHALL show the book's cover as a small image, which the browser loads itself from the cover address Litres gives for the book, with no session and no referrer. A book without a cover address SHALL show no image, and so SHALL a row whose cover the browser can't load.

#### Scenario: Book with a cover
- **WHEN** a book in the library has a cover address
- **THEN** its row shows the image from that address

#### Scenario: Nothing of the plugin's in the request
- **WHEN** the browser requests a book's cover
- **THEN** the request carries no `Session-Id` header and no `Referer` header

#### Scenario: Book without a cover
- **WHEN** Litres gives a book no cover address
- **THEN** its row shows no image

#### Scenario: Cover that can't be loaded
- **WHEN** the browser can't load a book's cover, for example because it has no internet access
- **THEN** the row shows no image and no broken-image sign, and the rest of the row is as usual

### Requirement: Covers from the configured server
The card SHALL take each cover from the server its API address belongs to: from Litres for production's address, and from the server at the address otherwise. While the card is pointed at a test server, the browser SHALL request nothing from Litres.

#### Scenario: Production
- **WHEN** the API address is production's
- **THEN** the browser loads the covers from Litres

#### Scenario: Test server
- **WHEN** the API address is the fake API's and the library is shown
- **THEN** the browser loads the covers from the fake, and sends no request to any Litres host

### Requirement: Covers only for the rows shown
The browser SHALL request covers only for the rows the card shows. A book past them SHALL get its cover requested only once the user shows more and its row appears.

#### Scenario: Large library
- **WHEN** the library holds more books than the card shows at once
- **THEN** no cover is requested for the books that aren't shown

### Requirement: Reading progress on each row
A book Litres counts as finished SHALL say "Finished". Any other book SHALL show how far into it the user is, as a whole percent, when Litres gives more than 0%. A book at 0% SHALL show neither.

#### Scenario: Book being read
- **WHEN** Litres gives a book the user hasn't finished 43%
- **THEN** its row says the user has read 43%

#### Scenario: Finished book
- **WHEN** Litres counts a book as finished
- **THEN** its row says "Finished" and shows no percent, even when Litres gives it less than 100%

#### Scenario: Not started
- **WHEN** Litres gives a book that isn't finished 0%
- **THEN** its row shows no progress

### Requirement: Series on each row
A book in a series SHALL show the series' name, with the book's number in the series when Litres gives one. A book in several series SHALL show the first one Litres lists.

#### Scenario: Numbered book in a series
- **WHEN** a book is number 3 in the series "Russian Classics"
- **THEN** its row shows "Russian Classics" and the number 3

#### Scenario: Series without numbers
- **WHEN** Litres gives a book a series but no number in it
- **THEN** its row shows the series' name alone

#### Scenario: Not in a series
- **WHEN** Litres gives a book no series
- **THEN** its row shows none

### Requirement: Shelves
The card SHALL offer five shelves, All, Reading now, Not started, Finished and Archive, each with the number of books it holds, and SHALL show All when the library loads. Choosing a shelf SHALL show only its books and SHALL send no request.

#### Scenario: Library loads
- **WHEN** the library has loaded
- **THEN** All is chosen and the card shows how many books each shelf holds

#### Scenario: Choosing a shelf
- **WHEN** the user chooses Finished
- **THEN** the card shows only the books on that shelf, and no request is sent

#### Scenario: Empty shelf
- **WHEN** the user chooses a shelf that holds no books
- **THEN** the card says the shelf has no books

### Requirement: What each shelf holds
Archive SHALL hold the archived books. Reading now and Finished SHALL hold the other books in Litres' Reading now and Finished lists, which the reader shows under those names, and Not started SHALL hold every other book that isn't archived. A book that is in neither "my books" nor the archive SHALL be on no shelf, even when Litres lists it as being read or finished.

#### Scenario: Reading now
- **WHEN** a book that isn't archived is in Litres' Reading now list
- **THEN** it is on the Reading now shelf

#### Scenario: Finished
- **WHEN** a book that isn't archived is in Litres' Finished list
- **THEN** it is on the Finished shelf

#### Scenario: Not started
- **WHEN** a book isn't archived and is in neither of Litres' Reading now and Finished lists
- **THEN** it is on the Not started shelf

#### Scenario: Archived book the user has read
- **WHEN** an archived book is in Litres' Reading now or Finished list
- **THEN** it is on the Archive shelf and on no other but All

#### Scenario: One shelf per book
- **WHEN** the library has loaded
- **THEN** each book is on All and on exactly one other shelf

#### Scenario: Book outside the library
- **WHEN** Litres lists a book as being read or finished that is in neither "my books" nor the archive, such as one read through a subscription
- **THEN** the card doesn't show it on any shelf

### Requirement: Sorting
The card SHALL sort the shown books by Recently acquired, Recently read, Title or Author, and SHALL choose Recently acquired when the library loads. Sorting SHALL keep the chosen shelf and search, and SHALL send no request. Books that compare equal SHALL keep the library's order.

#### Scenario: Recently acquired
- **WHEN** the books are sorted by Recently acquired
- **THEN** they are in the library's order: "my books" in Litres' order, then the archive in its own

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

### Requirement: Book details on request
Each row SHALL offer the book's details: its annotation, genres, the year it was written and the size of its EPUB file. The card SHALL ask Litres about that one book, with the session, only when the user asks, and at most once while the library stays loaded.

#### Scenario: Showing details
- **WHEN** the user asks for a book's details
- **THEN** the card asks Litres about that book alone, and shows its annotation, genres, year and the size of its EPUB file

#### Scenario: Showing them again
- **WHEN** the user hides a book's details and shows them again
- **THEN** no further request is sent

#### Scenario: No EPUB file
- **WHEN** Litres has no EPUB file for a book, such as a PDF book
- **THEN** its details say there is no EPUB file instead of giving a size

#### Scenario: Book that can't be sent
- **WHEN** a book can't be sent, for any of the reasons the card gives
- **THEN** its row still offers its details

### Requirement: Details use no download
Showing a book's details SHALL request no file link, so it uses none of the book's downloads.

#### Scenario: Showing details
- **WHEN** the user shows a book's details
- **THEN** no file link is requested, and Litres counts no download of the book

### Requirement: Annotation shown as text
The card SHALL show the annotation's text in its paragraphs, and SHALL NOT add any markup from Litres to the page.

#### Scenario: Markup in the annotation
- **WHEN** a book's annotation holds HTML, such as paragraphs, a link and an image tag
- **THEN** the card shows its text in paragraphs, adds no element from it to the page, and runs nothing from it

#### Scenario: Character references
- **WHEN** a book's annotation holds a character reference, such as `&quot;`
- **THEN** the card shows the character it stands for

### Requirement: Details failures
When a book's details can't be loaded, the card SHALL say so on that book and offer to try again, and SHALL leave the library, the session and any send as they are. Any file the card stores on the SD card to read the details SHALL be deleted once they have loaded or failed.

#### Scenario: Details can't be loaded
- **WHEN** a request for a book's details fails
- **THEN** the book says its details couldn't be loaded and offers to try again, and the session file still holds the session

#### Scenario: Nothing left on the SD card
- **WHEN** a book's details have loaded, or loading them has failed
- **THEN** the SD card holds no file the card wrote for them

## MODIFIED Requirements

### Requirement: Search
The card SHALL filter the books on the chosen shelf to those whose title or author contains the search text, ignoring case and treating `ё` as `е`, SHALL keep them in the chosen order, and SHALL send no request.

#### Scenario: Part of an author's name
- **WHEN** the user types part of an author's name
- **THEN** the card shows only the books whose title or author contains it

#### Scenario: Case and ё
- **WHEN** the user searches for `мертвые` and the library holds `Мёртвые души`
- **THEN** that book is among the results

#### Scenario: No request
- **WHEN** the user searches the loaded library
- **THEN** no request is sent to Litres

#### Scenario: Nothing matches
- **WHEN** no book matches the search text
- **THEN** the card says that nothing matches

#### Scenario: Within a shelf
- **WHEN** the user searches while a shelf other than All is chosen
- **THEN** the card shows only the matching books on that shelf

### Requirement: Library explained in the README
The plugin's README SHALL describe the library on the card: how to open it, that it lists every text book including archived ones, the search, the shelves and what each holds, the sort orders, the covers, progress and series on each row, the details and that they use no download, which books can't be sent and why, the mark for books on the reader, where sent books go, and that each send uses one of the book's downloads.

#### Scenario: Reading the README
- **WHEN** a user reads the plugin's README
- **THEN** it explains how to find and send any of their books from the web UI, which books can't be sent, and what each send costs

#### Scenario: Covers without internet
- **WHEN** a user reads the README's part on covers
- **THEN** it says that the browser loads covers from Litres itself, so they show only when the browser has internet access, which it may not have on the reader's own hotspot
