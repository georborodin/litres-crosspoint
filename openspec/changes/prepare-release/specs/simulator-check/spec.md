# Spec Delta

## ADDED Requirements

### Requirement: Production run with the plugin's client
The command SHALL point the plugin at production instead of a fake when the developer asks for production. It SHALL sign in with the `client_id` the plugin ships unless the developer supplies another, which it SHALL write only to the simulated SD card outside the repository. It SHALL keep that card's session apart from the fake's.

#### Scenario: Production with the plugin's client
- **WHEN** the developer asks for production without supplying a client id
- **THEN** the simulated SD card's settings hold production's API and the `client_id` in `litres/config.json`

#### Scenario: Production with a test client
- **WHEN** the developer asks for production and supplies a client id
- **THEN** the simulated SD card's settings hold production's API and that client id, and nothing in the repository changes

#### Scenario: Separate sessions
- **WHEN** the developer signs in against production and later runs against the fake
- **THEN** the run against the fake starts from its own session, not from the production one

## REMOVED Requirements

### Requirement: Interactive run against production
**Reason**: The plugin ships the client Litres registered for it, so a run against production no longer needs a client id from the developer, and no longer refuses to start without one.
**Migration**: Replaced by "Production run with the plugin's client". A test client still works, with `--client-id` or `LITRES_CLIENT_ID`.
