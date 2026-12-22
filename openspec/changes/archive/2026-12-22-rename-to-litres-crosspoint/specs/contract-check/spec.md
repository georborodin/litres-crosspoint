## MODIFIED Requirements

### Requirement: Session file outside the repository
The check SHALL read the developer's Litres session id from a file outside the repository. The default is `~/.config/litres-crosspoint/sid`, overridable by a command-line option or an environment variable.

#### Scenario: Default location
- **WHEN** no session file is specified and `~/.config/litres-crosspoint/sid` exists
- **THEN** the check uses the session id from that file

#### Scenario: File inside the repository
- **WHEN** the configured session file is inside the repository
- **THEN** the check refuses to run and sends no request

#### Scenario: Missing file
- **WHEN** a selected check needs a session and the session file doesn't exist
- **THEN** the check exits with instructions for creating the file, and sends no request
