# Spec Delta

## MODIFIED Requirements

### Requirement: Sign-out from the web UI
The web UI card SHALL offer sign-out when a session is stored. Signing out SHALL end the session on Litres and then clear the stored session, so both sides show as signed out.

#### Scenario: Sign out
- **WHEN** the user signs out on the web UI card
- **THEN** the plugin asks Litres to end the session, clears the session file, and the card offers sign-in again

#### Scenario: Litres unreachable during sign-out
- **WHEN** the request to end the session on Litres fails
- **THEN** the session file is still cleared, and the card says that the user is signed out on this reader, without saying how long the session lasts on Litres or telling the user to end it from their Litres account

#### Scenario: Reader after sign-out
- **WHEN** the user opens the plugin on the reader after signing out on the web UI
- **THEN** the reader starts sign-in and shows a new code, without requesting a book list
