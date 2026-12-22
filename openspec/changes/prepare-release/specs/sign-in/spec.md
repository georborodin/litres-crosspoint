# Spec Delta

## MODIFIED Requirements

### Requirement: Sign-out from the web UI
The web UI card SHALL offer sign-out when a session is stored. Signing out SHALL end the session on Litres and then clear the stored session, so both sides show as signed out.

#### Scenario: Sign out
- **WHEN** the user signs out on the web UI card
- **THEN** the plugin asks Litres to end the session, clears the session file, and the card offers sign-in again

#### Scenario: Litres unreachable during sign-out
- **WHEN** the request to end the session on Litres fails
- **THEN** the session file is still cleared, and the card says the session may stay active on Litres for up to a year and that Litres support can end it sooner, without telling the user to end it from their Litres account

#### Scenario: Reader after sign-out
- **WHEN** the user opens the plugin on the reader after signing out on the web UI
- **THEN** the reader starts sign-in and shows a new code, without requesting a book list

## ADDED Requirements

### Requirement: The plugin's own OAuth client
Sign-in SHALL identify the plugin to Litres by an OAuth `client_id` read from the plugin settings, and SHALL NOT use a client secret or another application's `client_id`. The default SHALL be the client Litres registered for the plugin, `1334724024`. It is a public client: the plugin ships, sends and needs no secret for it.

#### Scenario: Registered client against production
- **WHEN** the plugin uses the default settings against production
- **THEN** Litres answers the device-code request with a code, and the reader and the web UI show it

#### Scenario: Default settings against the fake
- **WHEN** the plugin uses the default settings pointed at the fake API
- **THEN** sign-in succeeds

#### Scenario: No secret sent
- **WHEN** the reader or the web UI requests a device code or polls for the session
- **THEN** the request's form fields are exactly those of the device-code grant, with the configured `client_id` and no `client_secret`

#### Scenario: A client the server refuses
- **WHEN** the plugin's `client_id` is one the server doesn't register for the device-code grant
- **THEN** the server refuses the device-code request, and the reader and the web UI report that sign-in failed

## REMOVED Requirements

### Requirement: Registered OAuth client
**Reason**: Litres registered a client for the plugin, so the default is no longer a placeholder that production refuses.
**Migration**: Replaced by "The plugin's own OAuth client". An update brings the new `client_id` with the plugin's `config.json`.
