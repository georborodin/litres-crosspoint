# plugin-identity Specification

## Purpose

How the plugin's requests tell Litres which client sent them, so Litres can tell the plugin from its own website and apps.
## Requirements
### Requirement: Both sides identify the plugin
The reader and the web UI card SHALL send `App-Id: 196` and `Device-Type: CROSSPOINT` with every Litres API request, sign-in and sign-out included, whichever Litres site is chosen and whichever API address is set.

#### Scenario: Signing in on the reader
- **WHEN** the reader requests a sign-in code and polls until the user approves it
- **THEN** the code request and every poll carry both headers

#### Scenario: Browsing and downloading on the reader
- **WHEN** the reader opens each of its lists, pages one, and downloads a book
- **THEN** every list request and the file-link request carry both headers

#### Scenario: A session on the card
- **WHEN** the user signs in on the card, loads the library, opens a book's details, sends the book, and signs out
- **THEN** every request the card sends to the Litres API carries both headers

#### Scenario: Another site
- **WHEN** the user has chosen litres.pl
- **THEN** the requests of both sides carry the same two headers with the same values as for litres.ru

#### Scenario: A request added later
- **WHEN** the tests run and `device.json` holds a request to the configured API without the two headers
- **THEN** they fail, naming that request

### Requirement: Files and covers carry no identity
Neither side SHALL send `App-Id` or `Device-Type` with a book's file or a cover, which come from other hosts.

#### Scenario: A book's file
- **WHEN** the reader or the card fetches a book's file from its link
- **THEN** the request carries neither header

#### Scenario: A cover
- **WHEN** the browser loads a cover for the card
- **THEN** the request carries neither header

### Requirement: The identity is not a setting
The two values SHALL be fixed in the plugin's own files. Neither side SHALL read them from the settings file, so an old, edited or incomplete settings file can't change or break them.

#### Scenario: Settings file with other values
- **WHEN** the settings file holds keys such as `app_id` or `device_type` with other values
- **THEN** both sides still send `App-Id: 196` and `Device-Type: CROSSPOINT`

#### Scenario: The two sides agree
- **WHEN** the tests run
- **THEN** they fail if the values in `device.json` differ from the card's
