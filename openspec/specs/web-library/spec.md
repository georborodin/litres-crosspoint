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
Loading the library SHALL request Litres' "my books" list and its archive list, each filtered to text books, and follow each list's next page until there is none. The library SHALL hold the books of "my books" in that list's order, followed by the archived books in theirs, each book once.

#### Scenario: More books than one page
- **WHEN** the user owns more text books than one page holds
- **THEN** the card follows the next pages to the end and shows every book once

#### Scenario: Archived books
- **WHEN** the user has moved text books to the archive on Litres
- **THEN** they appear in the library after the other books, marked as archived

#### Scenario: Audiobooks left out
- **WHEN** the user owns both text books and audiobooks
- **THEN** only the text books appear in the library

#### Scenario: No books
- **WHEN** the user owns no text books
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
The card SHALL filter the loaded library to the books whose title or author contains the search text, ignoring case and treating `ё` as `е`, without sending a request.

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
The plugin's README SHALL describe the library on the card: how to open it, that it lists every text book including archived ones, the search, which books can't be sent and why, the mark for books on the reader, where sent books go, and that each send uses one of the book's downloads.

#### Scenario: Reading the README
- **WHEN** a user reads the plugin's README
- **THEN** it explains how to find and send any of their books from the web UI, which books can't be sent, and what each send costs
