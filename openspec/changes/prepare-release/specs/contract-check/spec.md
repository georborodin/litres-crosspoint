# Spec Delta

## MODIFIED Requirements

### Requirement: No values in output
The check SHALL NOT print, log or write response values, response headers, the session id or signed URLs. Its output SHALL contain only request names, HTTP statuses, key paths, value types and counts. The one exception is a run with `--sign-in`, which SHALL print the user code and the verification link from production's device-code answer, so the developer can approve the sign-in, and nothing else from that answer.

#### Scenario: Output contents
- **WHEN** the check runs against a server whose responses contain known values, using a known session id
- **THEN** none of those values, and not the session id, appear in its output

#### Scenario: Output of a sign-in
- **WHEN** the check runs with `--sign-in` and the sign-in completes
- **THEN** its output holds the user code and the verification link, and no device code, access token, refresh token or session id

### Requirement: Coverage of sign-out without a session
The check SHALL send `POST /auth/logout` without a session to both servers and compare the error responses. It SHALL NOT send sign-out with the session from the session file, because that would end the developer's own Litres session.

#### Scenario: Default run
- **WHEN** the check runs without named requests
- **THEN** it sends `POST /auth/logout` without `Session-Id` to both servers, and never with the session from the session file

### Requirement: Coverage of the device-code error for an unregistered client
The check SHALL send `POST /oauth/authorize-device` with a `client_id` that neither server registers and compare the error responses, so the device-code endpoint's error shape is checked alongside its answer for the plugin's client.

#### Scenario: Unregistered client
- **WHEN** the check sends the device-code request with the unregistered `client_id` to both servers
- **THEN** it compares the two error responses

### Requirement: The reader's list requests follow device.json
The check's requests for the reader's three lists SHALL be the ones `litres.crosspoint-plugin/device.json` sends for pages 1 and 2, and a test SHALL hold them equal.

#### Scenario: device.json changes a list's URL
- **WHEN** a list's URL in `device.json` changes and the registry doesn't
- **THEN** the test fails, naming the list

## ADDED Requirements

### Requirement: Coverage of the plugin's OAuth client
The check SHALL send the reader's device-code request, `POST /oauth/authorize-device` with the `client_id` in `litres.crosspoint-plugin/config.json` and no session, to both servers and compare the responses. The request SHALL be side-effect-free: it changes nothing on any account, and the code it gets expires unused.

#### Scenario: Default run
- **WHEN** the check runs without named requests
- **THEN** it sends the device-code request with the plugin's `client_id` to both servers and compares the two success responses

#### Scenario: The plugin's client and the check's
- **WHEN** the tests run
- **THEN** they fail if the `client_id` the check sends differs from the one in `litres.crosspoint-plugin/config.json`

### Requirement: Sign-in with the plugin's client
With `--sign-in`, the check SHALL first sign in to production with the plugin's `client_id` the way the reader does, and compare each step with the fake's. It SHALL then send the run's requests that need a session with the session that sign-in issued, without reading the session file. It SHALL end by signing that session out and checking that the server rejects it, so a run leaves no session behind.

#### Scenario: Approved
- **WHEN** the developer approves the code the check prints
- **THEN** the check compares production's first "authorization pending" answer and its answer with the session against the fake's answers to the same polls, and sends the run's requests that need a session with the new session

#### Scenario: Approved before the first poll
- **WHEN** production's first poll already returns the session
- **THEN** the "authorization pending" comparison is reported as not compared, and doesn't fail the run

#### Scenario: Polling too fast
- **WHEN** production answers a poll with HTTP 429
- **THEN** the check waits at least as long as `Retry-After` says before polling again, and keeps the sign-in going

#### Scenario: Denied or expired
- **WHEN** the developer denies the code, or it expires before approval
- **THEN** the check says so, sends no request that needs a session, and exits with a non-zero status

#### Scenario: Session file not read
- **WHEN** the check runs with `--sign-in`
- **THEN** it doesn't read the session file, even where one exists

#### Scenario: Sign-out at the end
- **WHEN** the run's other requests are done, or one of them fails
- **THEN** the check sends `POST /auth/logout` with the signed-in session to both servers and compares the responses, then sends `GET /users/me` with that session to both and compares the error responses
