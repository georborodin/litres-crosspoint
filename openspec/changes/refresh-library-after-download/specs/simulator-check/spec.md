# Spec Delta

## ADDED Requirements

### Requirement: Library in the scripted check
The scripted check SHALL open CrossPoint's Library on the simulated reader before the reader's download, with one other book on the simulated SD card, so that Library has built its index before the plugin puts a book on the card. It SHALL open Library again after the download and after the card's send, and check the Library marker and Library's index on the simulated SD card around each.

#### Scenario: Index in place
- **WHEN** the check opens Library before the reader's download
- **THEN** that step passes only when Library's index is on the simulated SD card and lists the other book, and the card holds no `/.crosspoint/library.dirty`

#### Scenario: Marker after the download
- **WHEN** the check selects a book in the Recent list
- **THEN** "reader download" passes only when the simulated SD card then holds `/.crosspoint/library.dirty`, and Library's index still doesn't list the downloaded book

#### Scenario: Library after the download
- **WHEN** the check opens Library after the reader's download
- **THEN** that step passes only when Library's index lists both the downloaded book and the other book, and the simulated SD card no longer holds `/.crosspoint/library.dirty`

#### Scenario: Marker after the send
- **WHEN** the check sends a book from the card
- **THEN** "web UI send" passes only when the simulated SD card held no `/.crosspoint/library.dirty` before the send and holds it afterwards, and Library's index doesn't list the sent book yet

#### Scenario: Library after the send
- **WHEN** the check opens Library after the card's send
- **THEN** that step passes only when Library's index lists the sent book, and the simulated SD card no longer holds `/.crosspoint/library.dirty`

#### Scenario: Reader steps only
- **WHEN** the developer runs the check with the reader steps only
- **THEN** it opens Library before and after the download, and not after a send
