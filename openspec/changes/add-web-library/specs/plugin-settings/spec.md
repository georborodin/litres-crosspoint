# Spec Delta

## ADDED Requirements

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
