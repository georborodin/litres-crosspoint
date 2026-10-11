# Spec Delta

## ADDED Requirements

### Requirement: Coverage of the recent-books list
The check SHALL cover the request the reader's catalog sends, `GET /users/me/arts` filtered to text books with the reader's page size, with and without a session.

#### Scenario: With a session
- **WHEN** the check sends the recent-books request to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses, including the item and pagination shapes

#### Scenario: Without a session
- **WHEN** the check sends the recent-books request without `Session-Id` to both servers
- **THEN** it compares the two error responses

### Requirement: Coverage of sign-out without a session
The check SHALL send `POST /auth/logout` without a session to both servers and compare the error responses. It SHALL NOT send sign-out with the developer's session, because that would end the developer's own Litres session.

#### Scenario: Default run
- **WHEN** the check runs without named requests
- **THEN** it sends `POST /auth/logout` without `Session-Id` to both servers, and never with the developer's session

### Requirement: Coverage of the device-code error for an unregistered client
The check SHALL send `POST /oauth/authorize-device` with a `client_id` that neither server registers and compare the error responses, so the device-code endpoint's error shape is checked before the plugin has a real client.

#### Scenario: Unregistered client
- **WHEN** the check sends the device-code request with the unregistered `client_id` to both servers
- **THEN** it compares the two error responses
