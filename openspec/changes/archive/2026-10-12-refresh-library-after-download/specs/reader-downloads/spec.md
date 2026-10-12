# Spec Delta

## ADDED Requirements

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
Once a downloaded book's file is in place, the download SHALL mark CrossPoint's Library index as stale by creating `/.crosspoint/library.dirty`. A download that fails SHALL NOT create it.

#### Scenario: Download finished
- **WHEN** the reader has saved a selected book in `/Litres`
- **THEN** the SD card holds `/.crosspoint/library.dirty`, written after the book's file

#### Scenario: Download failed
- **WHEN** the SD card holds no `/.crosspoint/library.dirty`, and a download fails because Litres refuses the file link or the file can't be fetched
- **THEN** the SD card still holds none
