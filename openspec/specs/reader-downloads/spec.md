# reader-downloads Specification

## Purpose

Lets the user download their Litres books to the reader as EPUB files, straight from the reader's book lists, without using up a book's limited downloads on anything but a download the user asked for.
## Requirements
### Requirement: Download on select
Selecting a book in any of the reader's lists SHALL download it as an EPUB file into the `/Litres` folder on the SD card, creating the folder when it is missing. The reader SHALL say when the download has finished.

#### Scenario: Select a book
- **WHEN** a signed-in user selects a book in a list
- **THEN** the reader asks Litres for an EPUB file link for that book, downloads the file into `/Litres`, and says the download finished

#### Scenario: First download
- **WHEN** the SD card has no `/Litres` folder and the user selects a book
- **THEN** the reader creates the folder and saves the book in it

#### Scenario: Book already on the reader
- **WHEN** the user selects a book whose file is already in `/Litres`
- **THEN** the reader downloads it again and replaces the file

### Requirement: File links only on request
The reader SHALL ask Litres for a file link only when the user selects a book, and SHALL ask for exactly one link per selection, because Litres counts each link toward the book's download limit.

#### Scenario: Browsing
- **WHEN** the user opens the lists and moves through them without selecting a book
- **THEN** no file link is requested

#### Scenario: One selection
- **WHEN** the user selects a book
- **THEN** exactly one file link is requested for it

### Requirement: Session only for the link
The link request SHALL carry the stored session in the `Session-Id` header. The file itself SHALL be fetched from the link without the session or any other header from the plugin, so the session never reaches the host that serves the file.

#### Scenario: Fetching the file
- **WHEN** the reader fetches a book's file from the link Litres returned
- **THEN** that request carries no `Session-Id` header

### Requirement: File name from author and title
The book's file SHALL be named `<author> - <title>.epub`, made safe for the SD card as the firmware does it: characters a file name can't hold become `_`, and a long name is cut at a whole character to fit 100 bytes, keeping `.epub`. Cyrillic and other non-Latin letters SHALL be kept, not transliterated. The author SHALL be the book's first listed person, named as Litres gives it for the chosen Litres site.

#### Scenario: Plain name
- **WHEN** the user downloads "War and Peace" by Leo Tolstoy
- **THEN** the file is `/Litres/Leo Tolstoy - War and Peace.epub`

#### Scenario: Cyrillic name
- **WHEN** the book's title and author are in Cyrillic
- **THEN** the file name keeps them in Cyrillic

#### Scenario: Characters a file name can't hold
- **WHEN** the title contains characters such as `?` or `:`
- **THEN** each of them becomes `_` in the file name

#### Scenario: Long name
- **WHEN** the author and title together are longer than 100 bytes
- **THEN** the name is cut at a whole character to fit 100 bytes and still ends in `.epub`

#### Scenario: Author's name on another site
- **WHEN** the chosen site is litres.com, and Litres gives the author's name in Latin letters there and in Cyrillic on litres.ru
- **THEN** the file name holds the name Litres gives for litres.com, and the title as it is on every site

### Requirement: Failed downloads
When Litres refuses the file link, for example because the book's downloads are used up, or when the file can't be fetched, the reader SHALL say that the download failed, keep any copy of the book already on the SD card, and keep the user signed in.

#### Scenario: Downloads used up
- **WHEN** Litres refuses the file link because the book has used up its downloads
- **THEN** the reader says the download failed, and the session file still holds the session

#### Scenario: File can't be fetched
- **WHEN** Litres returns a link but fetching the file from it fails
- **THEN** the reader says the download failed, and a copy of the book already in `/Litres` is unchanged

### Requirement: Downloads explained in the README
The plugin's README SHALL say where downloaded books go and how they are named, that the author's name in a file name follows the chosen Litres site, that every download, including downloading a book again, uses one of the book's downloads on Litres, and that showing Cyrillic titles in the reader's menus needs an SD-card font that covers Cyrillic.

#### Scenario: Reading the README
- **WHEN** a user reads the plugin's README
- **THEN** it names the `/Litres` folder and the file name pattern, says that the author's name follows the chosen Litres site, says that each download uses one of the book's limited downloads, and says how to get Cyrillic titles to show

### Requirement: Known gaps in the README
The README SHALL list what the reader can't do: it has no search, and DRM-protected books are listed but can't be downloaded. The known gaps SHALL NOT name PDF books, which the lists leave out.

#### Scenario: Reading the known gaps
- **WHEN** a user reads the README's known gaps
- **THEN** they learn about the missing search and DRM-protected books, and read nothing about PDF books in the lists and of no limit on the number of books a list shows

### Requirement: Downloaded books in the Library
A book downloaded on the reader SHALL show in CrossPoint's Library the next time the user opens Library, even when Library built its index before the download. The README SHALL say so, and say how **Refresh library** lists a book that Library leaves out.

#### Scenario: Index built before the download
- **WHEN** the user opens Library, downloads a book from one of the plugin's lists, and then opens Library again
- **THEN** Library lists the downloaded book as well as the books it listed before

#### Scenario: Book downloaded again
- **WHEN** the user downloads a book whose file is already in `/Litres`, and then opens Library
- **THEN** Library lists that book once

#### Scenario: Reading the README
- **WHEN** a user reads the README's part on downloading books
- **THEN** it says that a downloaded book shows in Library the next time Library is opened, and how to choose **Refresh library** when Library doesn't list a book

### Requirement: Library marked after a download
Once a downloaded book's file is in place, CrossPoint's Library index SHALL be marked as stale by `/.crosspoint/library.dirty`. The firmware creates that marker after each catalog download of a book file outside hidden folders, which the book's file, an `.epub` file in `/Litres`, is. `device.json` SHALL leave the marker to the firmware, and SHALL NOT write it. A download that fails SHALL NOT create it.

#### Scenario: Download finished
- **WHEN** the reader has saved a selected book in `/Litres`
- **THEN** the SD card holds `/.crosspoint/library.dirty`, created by the firmware after the book's file, and the download wrote no sidecar

#### Scenario: Download failed
- **WHEN** the SD card holds no `/.crosspoint/library.dirty`, and a download fails because Litres refuses the file link or the file can't be fetched
- **THEN** the SD card still holds none

