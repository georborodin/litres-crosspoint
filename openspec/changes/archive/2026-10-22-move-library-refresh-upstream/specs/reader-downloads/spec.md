# Spec Delta

## MODIFIED Requirements

### Requirement: Library marked after a download
Once a downloaded book's file is in place, CrossPoint's Library index SHALL be marked as stale by `/.crosspoint/library.dirty`. The firmware creates that marker after each catalog download of a book file outside hidden folders, which the book's file, an `.epub` file in `/Litres`, is. `device.json` SHALL leave the marker to the firmware, and SHALL NOT write it. A download that fails SHALL NOT create it.

#### Scenario: Download finished
- **WHEN** the reader has saved a selected book in `/Litres`
- **THEN** the SD card holds `/.crosspoint/library.dirty`, created by the firmware after the book's file, and the download wrote no sidecar

#### Scenario: Download failed
- **WHEN** the SD card holds no `/.crosspoint/library.dirty`, and a download fails because Litres refuses the file link or the file can't be fetched
- **THEN** the SD card still holds none
