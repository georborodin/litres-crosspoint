# Spec Delta

## MODIFIED Requirements

### Requirement: Three numbers, nothing else
The version in `litres.crosspoint-plugin/manifest.json` SHALL be MAJOR.MINOR.PATCH: three numbers without leading zeros, with no prefix or suffix. The plugin SHALL have no pre-release versions, since the firmware never offers an update to one.

#### Scenario: Pre-release suffix
- **WHEN** `litres.crosspoint-plugin/manifest.json` has the version `1.1.0-rc.1`
- **THEN** `npm test` fails

#### Scenario: Leading zero
- **WHEN** `litres.crosspoint-plugin/manifest.json` has the version `0.07.0`
- **THEN** `npm test` fails
