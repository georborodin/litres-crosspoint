# fake-litres-api Specification

## Purpose

A local stand-in for the parts of the Litres API the plugin uses, so plugin behaviour can be tested in-process and on a real reader over the LAN without a Litres account.

## Requirements

### Requirement: Runs with Node alone
The fake API SHALL run using only Node built-in modules, with no third-party packages and no network access to Litres.

#### Scenario: Fresh checkout
- **WHEN** a developer starts the fake API on a fresh checkout without installing any packages
- **THEN** it starts and serves requests

### Requirement: In-process use from tests
The fake API SHALL be startable from test code on a free local port, report its base URL, and shut down cleanly when the test finishes.

#### Scenario: Ephemeral port
- **WHEN** a test starts the fake API without choosing a port
- **THEN** the fake listens on a free local port and returns its base URL

#### Scenario: Shutdown
- **WHEN** a test stops the fake API
- **THEN** the port is released and nothing left open keeps the test process alive

### Requirement: LAN mode for real readers
The fake API SHALL provide a command that listens on all network interfaces at a chosen port and prints the base URLs a reader on the same network can use, together with a session id for the seeded test user.

#### Scenario: Start for device testing
- **WHEN** a developer starts the fake API in LAN mode
- **THEN** it prints at least one base URL built from the machine's LAN address, and a session id the plugin can use as its token

### Requirement: Production base path
The fake API SHALL serve its endpoints under the same path prefix as production, `/foundation/api`, so pointing the plugin at the fake only changes the origin.

#### Scenario: Same path, different origin
- **WHEN** a client sends a request whose path works against production to the fake's origin
- **THEN** the request reaches the fake's equivalent endpoint

### Requirement: Success envelope
Successful responses SHALL be JSON objects of the form `{"status": <code>, "error": null, "payload": {...}}`, where `status` equals the HTTP status code.

#### Scenario: Successful request
- **WHEN** an endpoint succeeds
- **THEN** the body's `status` equals the HTTP status, `error` is null, and the result is under `payload`

### Requirement: Error envelope
Error responses SHALL be JSON objects of the form `{"status": <code>, "error": {"type": "<name>", ...}}` with no `payload` key. They SHALL use production's error `type` names and include `title`, `detail` or `code` only where production does.

#### Scenario: Error body shape
- **WHEN** an endpoint fails
- **THEN** the body's `status` equals the HTTP status, `error` is an object with a string `type`, and there is no `payload` key

### Requirement: Unknown routes
Requests to paths the fake doesn't serve SHALL get HTTP 404 with an empty body, the way production's gateway answers them.

#### Scenario: Unknown path
- **WHEN** a client requests a path that no endpoint serves
- **THEN** the fake responds 404 with an empty body

### Requirement: Session header
The fake SHALL identify the user from the `Session-Id` request header, accepting only session ids it issued and hasn't revoked.

#### Scenario: Valid session
- **WHEN** a request to a user endpoint carries a session id the fake issued
- **THEN** the fake handles the request as that session's user

### Requirement: Missing or invalid session
User endpoints SHALL answer a request with no `Session-Id` header, or with an unknown or revoked session id, with HTTP 403 and error type `PermissionMissing`, titled "Permission required for this endpoint is missing", as production does.

#### Scenario: No session header
- **WHEN** a request to a user endpoint has no `Session-Id` header
- **THEN** the fake responds 403 with error type `PermissionMissing`

#### Scenario: Unknown session id
- **WHEN** a request carries a `Session-Id` the fake never issued
- **THEN** the fake responds 403 with error type `PermissionMissing`

#### Scenario: Revoked session
- **WHEN** a test revokes a session and a request then uses it
- **THEN** the fake responds 403 with error type `PermissionMissing`

### Requirement: Current user endpoint
`GET /users/me` SHALL return the signed-in user's profile in the success envelope, with the same key paths and value types as production's response.

#### Scenario: Signed in
- **WHEN** a request with a valid session calls `GET /users/me`
- **THEN** the fake responds 200 with the user's profile under `payload.data`

#### Scenario: Not signed in
- **WHEN** `GET /users/me` is called without a valid session
- **THEN** the fake responds 403 with error type `PermissionMissing`

### Requirement: Deterministic seeded data
Given the same seed, the fake SHALL serve the same users and data and issue the same session id for the seeded user, so tests are repeatable.

#### Scenario: Same seed
- **WHEN** two fake instances start with the same seed
- **THEN** they serve identical data and issue the same session id for the seeded user

### Requirement: Synthetic data only
Everything the fake serves SHALL be invented test data: no real Litres user data and no copyrighted text.

#### Scenario: Seeded profile
- **WHEN** the fake serves the seeded user's profile
- **THEN** every value in it is invented for testing

### Requirement: Request log
The fake SHALL record each request it receives, with method, path, query and headers, so tests can assert what a client sent.

#### Scenario: Asserting a sent header
- **WHEN** a test inspects the request log after the plugin calls the fake
- **THEN** it can see that request's method, path, query and headers, including `Session-Id`
