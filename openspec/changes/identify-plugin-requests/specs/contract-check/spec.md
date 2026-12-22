# Spec Delta

## ADDED Requirements

### Requirement: Requests identified as the plugin's
The check SHALL send every API request to both servers with the `App-Id` and `Device-Type` the plugin sends, so production answers it as it answers the plugin. It SHALL keep its own `User-Agent`, which tells its runs from real use. It SHALL fetch files and covers without the two headers.

#### Scenario: Any run
- **WHEN** the developer runs the check, for any site or target
- **THEN** every API request to both servers carries `App-Id: 196`, `Device-Type: CROSSPOINT` and the check's own `User-Agent`, the requests that list books to pick from included

#### Scenario: Files and covers
- **WHEN** the check fetches a book's file or a cover
- **THEN** the request carries neither `App-Id` nor `Device-Type`

#### Scenario: The plugin's values and the check's
- **WHEN** the tests run
- **THEN** they fail if the values the check sends differ from the ones the plugin sends

### Requirement: Coverage of the plugin's app id
The check SHALL send `POST /oauth/token` with the device-code grant, a `client_id` neither server registers and a device code no server issued, and compare the responses. Production refuses an app id it doesn't know there before it looks at the client, so a run fails on a site where the plugin can't sign in. Each request SHALL use a new device code, so no run is refused for polling too often.

#### Scenario: Production knows the app id
- **WHEN** the check sends the request to both servers
- **THEN** both answer 401 `InvalidClientIdError`, and the shapes are compared

#### Scenario: Production doesn't know the app id
- **WHEN** production answers the request with 422
- **THEN** the request fails, naming both statuses

#### Scenario: Runs close together
- **WHEN** the developer runs the request twice within a few seconds
- **THEN** production answers 401 both times, not 429

#### Scenario: Each site in turn
- **WHEN** the developer names one of the plugin's other sites and this request
- **THEN** the check sends it to that site's API address, without reading the session file
