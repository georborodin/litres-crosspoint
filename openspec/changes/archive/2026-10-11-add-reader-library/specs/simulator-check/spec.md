# Spec Delta

## MODIFIED Requirements

### Requirement: Interactive run against the fake API
A command SHALL open the simulator in a window against a fake API it starts. It SHALL print each sign-in code the fake issues, with the approval link, and approve the newest code when the developer asks for it in the terminal or has asked for automatic approval.

#### Scenario: Sign in by hand
- **WHEN** the developer opens the plugin in the simulator while signed out and then asks the command to approve
- **THEN** the simulated reader signs in and offers the lists of the seeded user's books

#### Scenario: Automatic approval
- **WHEN** the command was started with automatic approval and the developer opens the plugin while signed out
- **THEN** the code is approved without further input

### Requirement: Scripted device check
A check command SHALL run the simulator without a window against a fake API it starts, and drive the device scenarios of sign-in and of the reader's library: reader sign-in, opening each of the four lists, downloading a book, sign-out and sign-in on the web UI card in a headless browser, and the reader after each. It SHALL save screenshots and exit non-zero, naming the step, if any step fails.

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
