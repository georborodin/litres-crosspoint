# Spec Delta

## ADDED Requirements

### Requirement: Sent books in the Library
A book sent from the card SHALL show in CrossPoint's Library the next time the user opens Library on the reader, even when Library built its index before the send. The README SHALL say so, say that sent books show in Browse Files right away, and say how **Refresh library** lists a book that Library leaves out.

#### Scenario: Index built before the send
- **WHEN** the user opens Library on the reader, sends a book from the card, and then opens Library again
- **THEN** Library lists the sent book as well as the books it listed before

#### Scenario: Reading the README
- **WHEN** a user reads the README's part on finding sent books on the reader
- **THEN** it says that they show in Browse Files right away and in Library the next time Library is opened, and how to choose **Refresh library** when Library doesn't list a book

### Requirement: Library marked after a send
Once a send has saved the book's file in `/Litres`, the card SHALL mark CrossPoint's Library index as stale by creating `/.crosspoint/library.dirty`. When the device refuses that write or doesn't answer, the card SHALL try it again, up to three tries in all. A send whose file wasn't saved SHALL NOT create the marker, and a marker that can't be written SHALL NOT fail the send.

#### Scenario: Book sent
- **WHEN** the card has saved a sent book's file in `/Litres`
- **THEN** the SD card holds `/.crosspoint/library.dirty`, written after the book's file

#### Scenario: Send failed
- **WHEN** the SD card holds no `/.crosspoint/library.dirty`, and a send fails because Litres refuses the file link or the file can't be saved
- **THEN** the SD card still holds none

#### Scenario: Write refused once
- **WHEN** the device refuses the card's first write of the marker and accepts the next
- **THEN** the SD card holds `/.crosspoint/library.dirty`, and the book is marked as on the reader

#### Scenario: Write refused every time
- **WHEN** the device refuses all three writes of the marker
- **THEN** the book is still marked as on the reader, and the next send starts

#### Scenario: Library dropped during the transfer
- **WHEN** the user signs out on the card while a sent book's file is being saved, and the file is then saved
- **THEN** the SD card holds `/.crosspoint/library.dirty`
