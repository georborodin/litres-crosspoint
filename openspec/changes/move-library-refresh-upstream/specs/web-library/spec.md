# Spec Delta

## MODIFIED Requirements

### Requirement: Library marked after a send
Once a send has saved the book's file in `/Litres`, CrossPoint's Library index SHALL be marked as stale by `/.crosspoint/library.dirty`. The firmware creates that marker once a transfer through `/api/fetch` has put a book file outside hidden folders in place, which the book's file, an `.epub` file in `/Litres`, is. The card SHALL leave the marker to the firmware, and SHALL NOT write it. A send whose file wasn't saved SHALL NOT create the marker.

#### Scenario: Book sent
- **WHEN** the card has saved a sent book's file in `/Litres`
- **THEN** the SD card holds `/.crosspoint/library.dirty`, created by the firmware once the book's file was in place, and the card wrote no marker of its own

#### Scenario: Send failed
- **WHEN** the SD card holds no `/.crosspoint/library.dirty`, and a send fails because Litres refuses the file link or the file can't be saved
- **THEN** the SD card still holds none
