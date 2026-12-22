## ADDED Requirements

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

### Requirement: Archived books explained in the README
The plugin's README SHALL say plainly that books the user moved to the archive on Litres don't show in the plugin: not in any of the reader's lists, Reading now and Finished included, and not on the web UI card. It SHALL say that taking a book out of the archive on Litres brings it back.

#### Scenario: Reading about archived books
- **WHEN** a user reads the README's part on the reader's lists
- **THEN** it says that archived books show in none of the lists or on the card, and that taking a book out of the archive on Litres brings it back

## MODIFIED Requirements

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

## REMOVED Requirements

### Requirement: Four lists
**Reason**: The reader no longer offers the archive, so it offers three lists.
**Migration**: Replaced by "Three lists". Recent, Reading now and Finished stay as they were, in the same order.

### Requirement: Archive list
**Reason**: The plugin no longer shows the Litres archive anywhere. A book the user moved to the archive shows in none of the reader's lists.
**Migration**: Take a book out of the archive on Litres to see it in the reader's lists again. Replaced by "Archived books left out".
