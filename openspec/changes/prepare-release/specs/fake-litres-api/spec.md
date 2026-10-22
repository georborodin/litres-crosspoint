## MODIFIED Requirements

### Requirement: Registered OAuth clients
The fake SHALL know a set of OAuth clients, each with the grant types it may use. By default it SHALL register the `client_id` the plugin ships in `litres/config.json` with the device-code grant, read from that file, so the plugin's defaults sign in against the fake.

#### Scenario: The plugin's client
- **WHEN** a device-code request uses the `client_id` in `litres/config.json`
- **THEN** the fake accepts it

#### Scenario: Unknown client
- **WHEN** a device-code or token request uses a `client_id` the fake doesn't know
- **THEN** the fake responds 401 with error type `InvalidClientIdError`

#### Scenario: Client without the device-code grant
- **WHEN** a device-code request uses a known client that lacks the device-code grant
- **THEN** the fake responds 400 with error type `UnauthorizedClientAPIError`
