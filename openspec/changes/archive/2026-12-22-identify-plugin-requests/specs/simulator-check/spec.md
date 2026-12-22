# Spec Delta

## ADDED Requirements

### Requirement: The plugin's identity in the scripted check
The scripted check SHALL end with a step that looks at every request the fake received during the run. The step SHALL pass only when each Litres API request carried `App-Id: 196` and `Device-Type: CROSSPOINT`, and no other request, such as for a file or a cover, carried either header.

#### Scenario: Every request identified
- **WHEN** the earlier steps have passed with the plugin's current files
- **THEN** the last step passes, having seen API requests from the reader and from the card, a file request and a cover request

#### Scenario: A request without the identity
- **WHEN** the check runs with a plugin copy whose `device.json` leaves the two headers out of its download request
- **THEN** the last step fails, naming the file-link path that came without them

#### Scenario: Reader steps only
- **WHEN** the developer runs the check with the reader steps only
- **THEN** the last step runs too, over the reader's requests alone
