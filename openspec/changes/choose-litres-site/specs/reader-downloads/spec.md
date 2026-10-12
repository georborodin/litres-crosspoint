# Spec Delta

## MODIFIED Requirements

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

### Requirement: Downloads explained in the README
The plugin's README SHALL say where downloaded books go and how they are named, that the author's name in a file name follows the chosen Litres site, that every download, including downloading a book again, uses one of the book's downloads on Litres, and that showing Cyrillic titles in the reader's menus needs an SD-card font that covers Cyrillic.

#### Scenario: Reading the README
- **WHEN** a user reads the plugin's README
- **THEN** it names the `/Litres` folder and the file name pattern, says that the author's name follows the chosen Litres site, says that each download uses one of the book's limited downloads, and says how to get Cyrillic titles to show
