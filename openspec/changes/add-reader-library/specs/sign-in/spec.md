# Spec Delta

## MODIFIED Requirements

### Requirement: Device-code sign-in on the reader
When no session is stored, opening the Litres plugin on the reader SHALL start Litres' OAuth device-code sign-in at once and show the user code, the verification link and a QR code for that link. Pressing Back while the code is shown SHALL stop sign-in and show the sign-in screen, where the user can start sign-in again.

#### Scenario: First open
- **WHEN** the user opens the Litres plugin on a reader with no stored session
- **THEN** the reader requests a device code from Litres and shows the user code, the link and a QR code, without a separate step to start sign-in

#### Scenario: Start sign-in
- **WHEN** the user presses Back while the code is shown, and then starts sign-in on the sign-in screen
- **THEN** the reader stops polling for the first code, requests a new device code and shows it

#### Scenario: Link carries the code
- **WHEN** the reader shows the code
- **THEN** the link and the QR code open Litres' approval page with the user code already filled in

### Requirement: Approval completes sign-in on the reader
While the code is shown, the reader SHALL poll Litres until the user approves the code, and then store the session and show the reader catalog.

#### Scenario: User approves
- **WHEN** the user approves the code on Litres while the reader is polling
- **THEN** the reader stores the session and shows the reader catalog without further input

#### Scenario: Not approved yet
- **WHEN** Litres answers a poll with "authorization pending"
- **THEN** the reader keeps polling at the interval Litres gave

#### Scenario: Code expires
- **WHEN** the code's lifetime passes without approval
- **THEN** the reader stops polling and the user can start sign-in again

### Requirement: Sign-out from the web UI
The web UI card SHALL offer sign-out when a session is stored. Signing out SHALL end the session on Litres and then clear the stored session, so both sides show as signed out.

#### Scenario: Sign out
- **WHEN** the user signs out on the web UI card
- **THEN** the plugin asks Litres to end the session, clears the session file, and the card offers sign-in again

#### Scenario: Litres unreachable during sign-out
- **WHEN** the request to end the session on Litres fails
- **THEN** the session file is still cleared, and the card says the session may stay active on Litres until it is revoked from the Litres account

#### Scenario: Reader after sign-out
- **WHEN** the user opens the plugin on the reader after signing out on the web UI
- **THEN** the reader starts sign-in and shows a new code, without requesting a book list
