# plugin-settings Specification

## Purpose

Plugin settings stored on the SD card and shared by the reader and the web UI: which Litres API the plugin talks to and which OAuth client it signs in as.

## Requirements

### Requirement: Settings file with defaults
The plugin SHALL ship a settings file in its own folder holding the API base URL and the OAuth `client_id`. The defaults SHALL be production's API, `https://api.litres.ru/foundation/api`, and the placeholder client.

#### Scenario: Fresh install
- **WHEN** the plugin is installed and nobody has changed its settings
- **THEN** the reader and the web UI send their Litres requests to `https://api.litres.ru/foundation/api`

### Requirement: Both sides use the configured API
The reader and the web UI SHALL build every Litres API request from the configured base URL, so pointing the plugin at another server changes only that setting.

#### Scenario: Pointed at the fake API on a LAN
- **WHEN** the API base URL is set to a fake API address printed by `npm run fake`
- **THEN** sign-in, the catalog and sign-out on both sides go to that address

### Requirement: Changing the API address from the web UI
The web UI card SHALL let the user view and change the API base URL and restore the default. Changing it SHALL clear the stored session, because a session from one server is meaningless on another.

#### Scenario: Change the address
- **WHEN** the user saves a different API base URL on the card
- **THEN** the settings file holds the new URL, the session file is cleared, and both sides show as signed out

#### Scenario: Restore the default
- **WHEN** the user restores the default API address
- **THEN** the settings file holds `https://api.litres.ru/foundation/api` again

#### Scenario: Invalid address
- **WHEN** the user enters a value that is not an absolute `http` or `https` URL
- **THEN** the card refuses it and keeps the current setting

### Requirement: Plugin updates reset the settings
Installing a new version of the plugin SHALL restore the default settings. The README SHALL say so, so that a developer pointing a reader at the fake API knows to set the address again after an update.

#### Scenario: Update after changing the address
- **WHEN** the API address was changed and a new plugin version is installed
- **THEN** the plugin uses production's API again

### Requirement: No address the settings file lacks
The web UI card SHALL send Litres requests only to an address the settings file holds. When the card can't read the settings file, it SHALL try twice more, a second apart, and then say it couldn't read its settings, offer to try again, and leave the settings file as it is. When the settings file is missing, isn't JSON, isn't an object, or holds no valid API address, the card SHALL say so and let the user save an address or restore the default.

#### Scenario: A read that fails once
- **WHEN** reading the settings file fails once and then succeeds
- **THEN** the card uses the address the file holds

#### Scenario: A read that keeps failing
- **WHEN** reading the settings file fails three times in a row
- **THEN** the card says it couldn't read its settings and offers to try again, sends no Litres request, and doesn't let the user save an address

#### Scenario: No valid address in the file
- **WHEN** the settings file is missing, isn't JSON, isn't an object, or holds no valid API address
- **THEN** the card sends no Litres request and says the settings hold no valid address, and Restore default writes production's address to the file
