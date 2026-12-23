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

### Requirement: A session file the web UI card can't read
When the web UI card can't read the session file, it SHALL try twice more, a second apart, and then say that the session could not be found and offer to try again, rather than show as signed out. A missing session file, or one that isn't JSON, SHALL mean signed out, as on the reader.

#### Scenario: A read that keeps failing
- **WHEN** reading the session file fails three times in a row
- **THEN** the card says that the session could not be found and offers to try again, and offers no sign-in

#### Scenario: A broken session file
- **WHEN** the session file isn't JSON
- **THEN** the card shows as signed out and offers sign-in
