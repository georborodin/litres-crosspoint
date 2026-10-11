# Spec Delta

## MODIFIED Requirements

### Requirement: Interactive run against the fake API
A command SHALL open the simulator in a window against a fake API it starts. It SHALL print each sign-in code the fake issues, with the approval link, and approve the newest code when the developer asks for it in the terminal or has asked for automatic approval. It SHALL accept a number of generated books for the fake's library.

#### Scenario: Sign in by hand
- **WHEN** the developer opens the plugin in the simulator while signed out and then asks the command to approve
- **THEN** the simulated reader signs in and offers the lists of the seeded user's books

#### Scenario: Automatic approval
- **WHEN** the command was started with automatic approval and the developer opens the plugin while signed out
- **THEN** the code is approved without further input

#### Scenario: Generated library
- **WHEN** the developer starts the command with a number of generated books and loads the library on the card
- **THEN** the card shows the seeded books and the generated ones

### Requirement: Scripted device check
A check command SHALL run the simulator without a window against a fake API it starts, and drive the device scenarios of sign-in, of the reader's library and of the card's library: reader sign-in, opening each of the four lists, downloading a book, sign-out and sign-in on the web UI card in a headless browser, the reader after each, and loading the library on the card and sending a book from it. It SHALL save screenshots and exit non-zero, naming the step, if any step fails.

#### Scenario: Every step passes
- **WHEN** the developer runs the check on a machine set up for the simulator
- **THEN** it reports each step as passing, lists the screenshots it saved, and exits with status 0

#### Scenario: A step fails
- **WHEN** a step doesn't produce its expected result, such as the reader never requesting a file link after a book is selected
- **THEN** the check names that step and exits with a non-zero status

#### Scenario: No browser
- **WHEN** no supported browser is found for the web UI steps
- **THEN** the check says so before starting, unless the developer asked to run the reader steps only

#### Scenario: Book downloaded
- **WHEN** the check selects a book in the Recent list
- **THEN** that step passes only when the reader requested one file link and the simulated SD card holds the book in `/Litres` with the bytes the fake served

#### Scenario: Library on the card
- **WHEN** the check loads the library on the card, against a fake whose library spans more than one page
- **THEN** that step passes only when the card requested every page of both lists with the session, showed every text book once, marked the book the reader downloaded, offered no Send for the books it can't send, requested no file link, and left no file of its own on the simulated SD card

#### Scenario: Book sent from the card
- **WHEN** the check sends a book from the card
- **THEN** that step passes only when the card requested one file link with the session, the file request carried no `Session-Id`, and the simulated SD card holds the book in `/Litres` with the bytes the fake served

#### Scenario: Sending a book again
- **WHEN** the check sends the book the reader downloaded, and then cancels
- **THEN** that step passes only when the card asked first and requested no file link
