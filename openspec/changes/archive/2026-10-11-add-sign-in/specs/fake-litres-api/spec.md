# Spec Delta

## ADDED Requirements

### Requirement: Registered OAuth clients
The fake SHALL know a set of OAuth clients, each with the grant types it may use. By default it SHALL register the plugin's placeholder `client_id` with the device-code grant.

#### Scenario: Placeholder client
- **WHEN** a device-code request uses the plugin's placeholder `client_id`
- **THEN** the fake accepts it

#### Scenario: Unknown client
- **WHEN** a device-code or token request uses a `client_id` the fake doesn't know
- **THEN** the fake responds 401 with error type `InvalidClientIdError`

#### Scenario: Client without the device-code grant
- **WHEN** a device-code request uses a known client that lacks the device-code grant
- **THEN** the fake responds 400 with error type `UnauthorizedClientAPIError`

### Requirement: Device authorization endpoint
`POST /oauth/authorize-device` SHALL accept a form-encoded `client_id` and optional `scope`, and return in the success envelope, under `payload.data`, a `device_code`, a `user_code`, a `verification_uri`, a `verification_uri_complete` that carries the user code, `expires_in` and `interval`, with production's key paths and value types.

#### Scenario: New device code
- **WHEN** a client posts a registered `client_id` to `POST /oauth/authorize-device`
- **THEN** the fake responds 200 with a new device code and user code under `payload.data`

#### Scenario: Verification link reachable from a reader
- **WHEN** the request reached the fake through a LAN address
- **THEN** `verification_uri` and `verification_uri_complete` point to the fake's approval page at that same address

### Requirement: Approval page
The fake SHALL serve an HTML approval page standing in for Litres' device-connect page. It SHALL pre-fill the user code from the `code` query parameter and let the person approve or deny the code as the seeded user, without a password.

#### Scenario: Approve from a phone
- **WHEN** someone opens `verification_uri_complete` in a browser and approves
- **THEN** the code is marked approved for the seeded user

#### Scenario: Deny
- **WHEN** someone denies the code on the approval page
- **THEN** the code is marked denied

#### Scenario: Unknown code
- **WHEN** someone submits a code the fake never issued or that has expired
- **THEN** the page says the code is invalid and nothing changes

### Requirement: Device token endpoint
`POST /oauth/token` with form fields `grant_type=urn:ietf:params:oauth:grant-type:device_code`, `device_code` and `client_id` SHALL answer each poll as production does, in the error envelope until the code is approved, and with a new session in the success envelope after.

#### Scenario: Pending
- **WHEN** a client polls a code nobody has approved yet
- **THEN** the fake responds 403 with error type `AuthorizationPendingError`

#### Scenario: Approved
- **WHEN** a client polls a code that was approved
- **THEN** the fake responds 200 with `access_token`, `token_type`, `expires_in`, `refresh_token`, `scope` and `sid` under `payload.data`, where `sid` is a new session id for the approving user that the fake's user endpoints accept

#### Scenario: Denied
- **WHEN** a client polls a code that was denied
- **THEN** the fake responds 403 with error type `AccessDeniedError`

#### Scenario: Expired
- **WHEN** a client polls a code whose lifetime has passed
- **THEN** the fake responds 403 with error type `ExpiredTokenError`

#### Scenario: Unknown device code
- **WHEN** a client polls a device code the fake never issued, or one issued to another client
- **THEN** the fake responds 400 with error type `InvalidAuthCodeError`

### Requirement: Poll rate limit
The fake SHALL accept at most one poll per device code per `interval`, answering faster polls with HTTP 429, error type `TooManyRequests` and a `Retry-After` header, as production does. Tests SHALL be able to set the interval and code lifetime.

#### Scenario: Polling too fast
- **WHEN** a client polls the same device code twice within one interval
- **THEN** the second poll gets 429 with error type `TooManyRequests` and a `Retry-After` header

#### Scenario: Short interval for tests
- **WHEN** a test starts the fake with a shorter interval and lifetime
- **THEN** device codes report and enforce those values

### Requirement: Approval from tests
Tests SHALL be able to approve or deny an issued user code directly, without loading the approval page.

#### Scenario: Approve in a test
- **WHEN** a test approves the user code the plugin displayed
- **THEN** the plugin's next poll receives a session

### Requirement: Sign-out endpoint
`POST /auth/logout` SHALL end the session given in `Session-Id` and return a new anonymous session id under `payload.data.sid`, as production does.

#### Scenario: Sign out
- **WHEN** a client posts to `POST /auth/logout` with a valid session
- **THEN** the fake responds 200, and later requests with that session get 403 `PermissionMissing`

#### Scenario: Sign out without a session
- **WHEN** a client posts to `POST /auth/logout` without a valid session
- **THEN** the fake responds 403 with error type `PermissionMissing`

### Requirement: My books list
`GET /users/me/arts` SHALL return the session user's books, most recently acquired first, in the success envelope with the items under `payload.data` and `next_page` and `previous_page` under `payload.pagination`, with production's key paths and value types. It SHALL honour the `art_groups` filter, `limit` (at most 100) and the `after` cursor.

#### Scenario: Text books only
- **WHEN** a client requests `GET /users/me/arts?art_groups=1`
- **THEN** only text books are returned

#### Scenario: Limit and next page
- **WHEN** a client requests fewer books than the user owns
- **THEN** the fake returns that many and a `next_page` whose `after` cursor returns the following books

#### Scenario: Not signed in
- **WHEN** the list is requested without a valid session
- **THEN** the fake responds 403 with error type `PermissionMissing`

### Requirement: Seeded library
The seeded user SHALL own a deterministic library of invented book records with public-domain titles and authors, including both text books and audiobooks, and more than 16 text books so that the reader's one-page limit is exercised.

#### Scenario: Seeded books
- **WHEN** the seeded user's books are listed
- **THEN** the list holds more than 16 text books and at least one audiobook, each with a public-domain title and author
