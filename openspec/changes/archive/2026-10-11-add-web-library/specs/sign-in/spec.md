# Spec Delta

## ADDED Requirements

### Requirement: A session file the web UI card can't read
When the web UI card can't read the session file, it SHALL try twice more, a second apart, and then say it couldn't read the session and offer to try again, rather than show as signed out. A missing session file, or one that isn't JSON, SHALL mean signed out, as on the reader.

#### Scenario: A read that keeps failing
- **WHEN** reading the session file fails three times in a row
- **THEN** the card says it couldn't read the session and offers to try again, and offers no sign-in

#### Scenario: A broken session file
- **WHEN** the session file isn't JSON
- **THEN** the card shows as signed out and offers sign-in
