# web-library Specification

## Purpose

What the plugin's card in the CrossPoint web UI offers a signed-in user beyond sign-in: their whole Litres library of text books, searchable in the browser, and a way to send any book the plugin can deliver to the reader, as the same EPUB file the reader's own download gives.

## Requirements

### Requirement: Library on request
Once Litres has confirmed the stored session, the card SHALL offer to show the user's library, and SHALL load it only when the user asks. Opening the page SHALL send no request for a book list.

#### Scenario: Opening the page signed in
- **WHEN** the user opens the web UI page with the Litres card while signed in
- **THEN** the card offers to show their books, and no book list is requested

#### Scenario: Signed out
- **WHEN** no session is stored, or Litres rejects the stored one
- **THEN** the card offers sign-in and no library

#### Scenario: Session not checked
- **WHEN** the card can't reach Litres to check the stored session
- **THEN** it offers no library until a check succeeds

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

### Requirement: Pages of any size
The card SHALL load pages of books larger than the device relay's 32 KB limit. Any file it stores on the SD card to read a page SHALL be deleted once loading has finished or failed, so the user's library doesn't stay on the card.

#### Scenario: Page over the relay's limit
- **WHEN** a page of the user's books is larger than 32 KB
- **THEN** the card loads it and shows its books

#### Scenario: Nothing left on the SD card
- **WHEN** the library has loaded, or loading has failed
- **THEN** the SD card holds no file the card wrote while loading

### Requirement: Loading failures
When a library request fails, the card SHALL check the session with Litres. If Litres rejects it, the card SHALL show as signed out and offer sign-in. Otherwise it SHALL say the library couldn't be loaded, keep the session, and offer to try again.

#### Scenario: Session rejected
- **WHEN** Litres rejects the stored session while the library loads
- **THEN** the card shows as signed out and offers sign-in

#### Scenario: Litres unreachable
- **WHEN** a library request fails and Litres doesn't reject the session
- **THEN** the card says the library couldn't be loaded and offers to try again, and the session file still holds the session

### Requirement: Title and author on each row
Each book SHALL show its title and the name of its first listed person, which is normally its author, as the reader's lists do.

#### Scenario: Book with an author
- **WHEN** a book in the library has a title and an author
- **THEN** its row shows both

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

### Requirement: Books that can't be sent
The card SHALL list a book the plugin can't deliver as EPUB without offering to send it, and say why: it is neither in Litres' own format nor an EPUB book, such as a PDF book; it is DRM-protected; it has no file yet, such as a pre-order; or Litres doesn't mark it as the user's own, such as a book available only through a subscription.

#### Scenario: Not available as EPUB
- **WHEN** a book in the library is a PDF book
- **THEN** its row says it isn't available as EPUB, and offers no Send

#### Scenario: EPUB book
- **WHEN** a book in the library is an EPUB book that passes the other checks
- **THEN** its row offers Send, as for a book in Litres' own format

#### Scenario: DRM-protected
- **WHEN** a book in the library is DRM-protected
- **THEN** its row says so, and offers no Send

#### Scenario: No file yet
- **WHEN** a book in the library has no file, such as a pre-order
- **THEN** its row says it has no file yet, and offers no Send

#### Scenario: Not the user's own
- **WHEN** Litres doesn't mark a book in the library as the user's own
- **THEN** its row says so and offers no Send, and no file link is requested for it

### Requirement: Books already on the reader
The card SHALL mark each book whose file is in `/Litres` on the SD card under the book's file name. That is the name the reader gives that book's download. For a name the reader refuses because it holds `..`, it is that name with each run of two or more dots replaced by `_`. The card SHALL look at the folder once each time the library loads.

#### Scenario: Downloaded on the reader
- **WHEN** the user downloaded a book on the reader and then loads the library on the card
- **THEN** that book is marked as on the reader

#### Scenario: Not on the reader
- **WHEN** `/Litres` holds no file under a book's name
- **THEN** that book has no mark

#### Scenario: No folder
- **WHEN** the SD card has no `/Litres` folder
- **THEN** no book is marked, and the library loads as usual

### Requirement: Sending a book
Sending a book SHALL ask Litres for one EPUB file link for it, and have the device save the file from that link into `/Litres` under the book's file name, creating the folder when it is missing. The card SHALL say when the book is on the reader, and mark it.

#### Scenario: Send a book
- **WHEN** the user sends a book that isn't on the reader
- **THEN** the card requests exactly one EPUB file link for it, the file lands in `/Litres`, and the book is marked as on the reader

#### Scenario: Same file as the reader's download
- **WHEN** the user sends a book from the card that the reader can download too
- **THEN** its file in `/Litres` has the name the reader's own download of that book gives, so either one replaces the other

#### Scenario: A name the reader refuses
- **WHEN** the user sends a book whose file name on the reader would hold `..`, such as one for the title "Wait... What"
- **THEN** the file lands in `/Litres` under that name with each run of two or more dots replaced by `_`, and the book is marked as on the reader

#### Scenario: First send
- **WHEN** the SD card has no `/Litres` folder and the user sends a book
- **THEN** the folder is created and the book saved in it

### Requirement: Session only for the link
The link request SHALL carry the stored session in the `Session-Id` header. The file itself SHALL be fetched from the link without the session or any other header from the plugin, so the session never reaches the host that serves the file.

#### Scenario: Fetching the file
- **WHEN** the device fetches a sent book's file from the link Litres returned
- **THEN** that request carries no `Session-Id` header

### Requirement: File links only on send
The card SHALL ask Litres for a file link only when the user sends a book, and SHALL ask for exactly one link per send, because Litres counts each link toward the book's download limit.

#### Scenario: Browsing
- **WHEN** the user loads and searches the library without sending a book
- **THEN** no file link is requested

### Requirement: Download cost shown
The library SHALL say that each send uses one of the book's downloads on Litres.

#### Scenario: Library shown
- **WHEN** the library is shown
- **THEN** the card says that each send uses one of the book's downloads on Litres

### Requirement: Asking before sending again
Sending a book that is marked as on the reader SHALL first ask the user to confirm, saying that it uses another download, and SHALL request no file link unless the user confirms.

#### Scenario: Cancel
- **WHEN** the user sends a book that is on the reader and then cancels
- **THEN** no file link is requested, and the file in `/Litres` is unchanged

#### Scenario: Confirm
- **WHEN** the user sends a book that is on the reader and confirms
- **THEN** exactly one file link is requested, and the new file replaces the old one once it is complete

### Requirement: One send at a time
Sends SHALL run one at a time, in the order the user asked for them. Leaving the page SHALL stop the sends that haven't started.

#### Scenario: Several sends
- **WHEN** the user sends several books in a row
- **THEN** each book's link is requested only after the previous book's file has been saved or its send has failed

#### Scenario: Page closed
- **WHEN** the user leaves the page while sends are waiting
- **THEN** no file link is requested for the books still waiting

### Requirement: Failed sends
When fetching the file from the link fails, the card SHALL fetch it once more from the same link before giving up, so that a one-off failure uses no further download. When Litres refuses the file link, for example because the book's downloads are used up, or when the file can't be fetched on the second try either, the card SHALL say that sending the book failed, keep any copy already on the SD card, keep the user signed in, and go on with the next send.

#### Scenario: Downloads used up
- **WHEN** Litres refuses the link because the book's downloads are used up
- **THEN** the card says so, and the session file still holds the session

#### Scenario: File fails once
- **WHEN** Litres returns a link, fetching the file from it fails, and the next try succeeds
- **THEN** the book lands in `/Litres`, and only one file link was requested

#### Scenario: File can't be fetched
- **WHEN** Litres returns a link but fetching the file from it fails on both tries
- **THEN** the card says sending failed, and a copy of the book already in `/Litres` is unchanged

#### Scenario: Next send
- **WHEN** a send fails while others are waiting
- **THEN** the next one starts

### Requirement: Library dropped on sign-out and on a new address
Signing out on the card or changing the API address SHALL drop the loaded library, so it is never shown for another session or server.

#### Scenario: Sign out
- **WHEN** the user signs out on the card after loading the library
- **THEN** the library is no longer shown, and after signing in again the card offers to load it anew

#### Scenario: New API address
- **WHEN** the user saves a different API address after loading the library
- **THEN** the library is no longer shown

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
The card SHALL take each cover from the server its API address belongs to: from Litres for any of production's six addresses, and from the server at the address otherwise. While the card is pointed at a test server, the browser SHALL request nothing from Litres.

#### Scenario: Production
- **WHEN** the API address is production's
- **THEN** the browser loads the covers from Litres

#### Scenario: Another site's address
- **WHEN** the API address is `https://api.litres.com/foundation/api`
- **THEN** the browser loads the covers from Litres' cover host, the same as for `https://api.litres.ru/foundation/api`, and not from the API address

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

### Requirement: Sent books in the Library
A book sent from the card SHALL show in CrossPoint's Library the next time the user opens Library on the reader, even when Library built its index before the send. The README SHALL say so, say that sent books show in Browse Files right away, and say how **Refresh library** lists a book that Library leaves out.

#### Scenario: Index built before the send
- **WHEN** the user opens Library on the reader, sends a book from the card, and then opens Library again
- **THEN** Library lists the sent book as well as the books it listed before

#### Scenario: Reading the README
- **WHEN** a user reads the README's part on finding sent books on the reader
- **THEN** it says that they show in Browse Files right away and in Library the next time Library is opened, and how to choose **Refresh library** when Library doesn't list a book

### Requirement: Library marked by the firmware after a send
Once a send has saved the book's file in `/Litres`, CrossPoint's Library index SHALL be marked as stale by `/.crosspoint/library.dirty`. The firmware creates that marker once a transfer through `/api/fetch` has put a book file outside hidden folders in place, which the book's file, an `.epub` file in `/Litres`, is. The card SHALL leave the marker to the firmware, and SHALL NOT write it. A send whose file wasn't saved SHALL NOT create the marker.

#### Scenario: Book sent
- **WHEN** the card has saved a sent book's file in `/Litres`
- **THEN** the SD card holds `/.crosspoint/library.dirty`, created by the firmware once the book's file was in place, and the card wrote no marker of its own

#### Scenario: Send failed
- **WHEN** the SD card holds no `/.crosspoint/library.dirty`, and a send fails because Litres refuses the file link or the file can't be saved
- **THEN** the SD card still holds none

### Requirement: Library dropped on another site
Choosing another Litres site on the card SHALL drop the loaded library, so it is never shown with another site's names, and SHALL keep the session. The card SHALL then offer to load the library again, and that load SHALL ask Litres for the newly chosen site.

#### Scenario: Another site chosen
- **WHEN** a signed-in user loads the library and then chooses litres.com instead of litres.ru
- **THEN** the library is no longer shown, the user stays signed in, and the card offers to load the library

#### Scenario: Loading after the switch
- **WHEN** the user on production loads the library after choosing litres.com
- **THEN** every list request of that load goes to `https://api.litres.com/foundation/api` and carries `Client-Host: litres.com`, and each book shows its author's name as Litres gives it for litres.com

#### Scenario: Same site chosen again
- **WHEN** the user chooses the site that is already chosen
- **THEN** the loaded library stays as it is

### Requirement: Warning on another site
When the user chooses another Litres site, the card SHALL say that books already on the reader keep the file names they got under the previous site, so the card no longer marks them as on the reader, and that sending one again makes a second copy and uses another download.

#### Scenario: Another site chosen
- **WHEN** the user chooses litres.com instead of litres.ru
- **THEN** the card shows that warning next to the setting

#### Scenario: Same site chosen again
- **WHEN** the user chooses the site that is already chosen
- **THEN** the card shows no warning
