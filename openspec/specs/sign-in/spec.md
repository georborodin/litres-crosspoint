# sign-in Specification

## Purpose

Lets a user sign the reader in to their Litres account without typing a password into the plugin, from the reader itself or from the plugin's card in the CrossPoint web UI, and sign it out again.

## Requirements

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

### Requirement: Device-code sign-in in the web UI
The plugin's card in the CrossPoint web UI SHALL offer the same device-code sign-in when no session is stored, showing the user code and the verification link, and polling until the user approves, denies or the code expires.

#### Scenario: Sign in from the web UI
- **WHEN** the user starts sign-in on the plugin's card and approves the code on Litres
- **THEN** the card stores the session and shows the signed-in user's name

#### Scenario: Denied
- **WHEN** the user denies the request on Litres
- **THEN** the card stops polling and says that sign-in was denied

#### Scenario: Expired
- **WHEN** the code expires before approval
- **THEN** the card stops polling, says the code expired, and offers to start again

#### Scenario: Polling too fast
- **WHEN** Litres answers a poll with HTTP 429
- **THEN** the card waits at least as long as the `Retry-After` header says before polling again, and keeps the sign-in going

#### Scenario: Card closed
- **WHEN** the user leaves the page while sign-in is in progress
- **THEN** no further polls are sent from that page

### Requirement: One session shared by both sides
The reader and the web UI SHALL read and write the same session file on the SD card, so a sign-in or sign-out on either side applies to both.

#### Scenario: Signed in from the web UI
- **WHEN** the user signs in on the web UI card and then opens the plugin on the reader
- **THEN** the reader shows the catalog without asking to sign in

#### Scenario: Signed in on the reader
- **WHEN** the user signs in on the reader and then opens the web UI card
- **THEN** the card shows the signed-in user's name

### Requirement: Only the session id is stored
After sign-in the plugin SHALL store only the Litres session id from the token response, in `/.crosspoint/litres-session.json` outside the plugin folder, and SHALL send it as the `Session-Id` header on every Litres request that needs a user. The plugin SHALL NOT ask for, send or store a password.

#### Scenario: Stored session
- **WHEN** sign-in completes on either side
- **THEN** the session file holds the session id and nothing else from the token response

#### Scenario: Signed-in request
- **WHEN** the plugin calls a Litres endpoint that needs a user
- **THEN** the request carries the stored session id in the `Session-Id` header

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

### Requirement: Recovery from a rejected session
When Litres rejects the stored session, the plugin SHALL treat the user as signed out and offer sign-in again on that side.

#### Scenario: Rejected on the reader
- **WHEN** the reader's catalog request gets HTTP 401 or 403
- **THEN** the reader shows the sign-in screen

#### Scenario: Rejected in the web UI
- **WHEN** the web UI card's request for the current user gets HTTP 403
- **THEN** the card shows as signed out and offers sign-in

### Requirement: Registered OAuth client
Sign-in SHALL identify the plugin to Litres by an OAuth `client_id` read from the plugin settings, and SHALL NOT use a client secret or another application's `client_id`. Until Litres registers a client for the plugin, the default SHALL be a placeholder that only the fake API accepts.

#### Scenario: Placeholder against the fake
- **WHEN** the plugin uses the default settings pointed at the fake API
- **THEN** sign-in succeeds

#### Scenario: Placeholder against production
- **WHEN** the plugin uses the placeholder client against production
- **THEN** Litres refuses the device-code request and the reader and the web UI report that sign-in failed

### Requirement: A session file the web UI card can't read
When the web UI card can't read the session file, it SHALL try twice more, a second apart, and then say it couldn't read the session and offer to try again, rather than show as signed out. A missing session file, or one that isn't JSON, SHALL mean signed out, as on the reader.

#### Scenario: A read that keeps failing
- **WHEN** reading the session file fails three times in a row
- **THEN** the card says it couldn't read the session and offers to try again, and offers no sign-in

#### Scenario: A broken session file
- **WHEN** the session file isn't JSON
- **THEN** the card shows as signed out and offers sign-in
