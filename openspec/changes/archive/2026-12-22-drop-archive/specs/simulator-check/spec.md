## MODIFIED Requirements

### Requirement: Scripted device check
A check command SHALL run the simulator without a window against a fake API it starts, and drive the device scenarios of sign-in, of the reader's library and of the card's library: reader sign-in, opening each of the three lists, paging Recent to its second page and back, downloading a book, sign-out and sign-in on the web UI card in a headless browser, the reader after each, and loading the library on the card and sending a book from it. It SHALL save screenshots and exit non-zero, naming the step, if any step fails.

#### Scenario: Every step passes
- **WHEN** the developer runs the check on a machine set up for the simulator
- **THEN** it reports each step as passing, lists the screenshots it saved, and exits with status 0

#### Scenario: A step fails
- **WHEN** a step doesn't produce its expected result, such as the reader never requesting a file link after a book is selected
- **THEN** the check names that step and exits with a non-zero status

#### Scenario: No browser
- **WHEN** no supported browser is found for the web UI steps
- **THEN** the check says so before starting, unless the developer asked to run the reader steps only

#### Scenario: Paging a list
- **WHEN** the check opens Recent, chooses the next page, and then the previous page
- **THEN** that step passes only when the reader requested Recent's pages 1, 2 and 1 by page number, each at 16 books with one more and with the session, and then Reading now's and Finished's page 1, and no other list

#### Scenario: Book downloaded
- **WHEN** the check selects a book in the Recent list
- **THEN** that step passes only when the reader requested one file link and the simulated SD card holds the book in `/Litres` with the bytes the fake served

#### Scenario: Library on the card
- **WHEN** the check loads the library on the card, against a fake whose "my books" spans more than one page and whose archive holds text books
- **THEN** that step passes only when the card requested every page of "my books", Reading now and Finished with the session and nothing from the archive, showed every text book of "my books" once and no archived book, showed four shelves, marked the book the reader downloaded, offered no Send for the books it can't send, requested no file link, and left no file of its own on the simulated SD card

#### Scenario: Book sent from the card
- **WHEN** the check sends a book from the card
- **THEN** that step passes only when the card requested one file link with the session, the file request carried no `Session-Id`, and the simulated SD card holds the book in `/Litres` with the bytes the fake served

#### Scenario: Sending a book again
- **WHEN** the check sends the book the reader downloaded, and then cancels
- **THEN** that step passes only when the card asked first and requested no file link
