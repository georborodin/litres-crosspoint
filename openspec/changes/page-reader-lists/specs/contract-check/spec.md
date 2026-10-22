## ADDED Requirements

### Requirement: Coverage of a second page of the reader's lists
The check SHALL send page 2 of each of the reader's four lists, as the reader sends it, with a session, and compare the responses. When production's page 2 holds no books, the key paths of the fake's books SHALL be listed as not compared, as for any list production returned empty.

#### Scenario: Second pages
- **WHEN** the check sends page 2 of Recent, Reading now, Finished and Archive to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses for each list, including the item and pagination shapes

#### Scenario: Short list in production
- **WHEN** one of the developer's lists holds 16 text books or fewer
- **THEN** its page 2 is empty in production, its item paths are listed as not compared, and the request doesn't fail

### Requirement: Coverage of a refused page number
The check SHALL send `GET /users/me/arts` filtered to text books with `page=0` and `page_size=16`, with a session, and compare the responses, so that a run fails when production no longer pages by page number.

#### Scenario: Production pages by page number
- **WHEN** the check sends the request to both servers
- **THEN** both answer 422 `ParamValidationError` with `error_descriptions`, and the shapes are compared

#### Scenario: Production ignores page numbers
- **WHEN** production answers the request with 200, as it did before it paged by page number
- **THEN** the request fails, naming both statuses

### Requirement: The reader's list requests follow device.json
The check's requests for the reader's four lists SHALL be the ones `litres/device.json` sends for pages 1 and 2, and a test SHALL hold them equal.

#### Scenario: device.json changes a list's URL
- **WHEN** a list's URL in `device.json` changes and the registry doesn't
- **THEN** the test fails, naming the list

## MODIFIED Requirements

### Requirement: Coverage of the recent-books list
The check SHALL cover the request the reader's catalog sends for Recent's first page, `GET /users/me/arts` filtered to text books, page 1 at the reader's page size with one book more, with and without a session.

#### Scenario: With a session
- **WHEN** the check sends the recent-books request to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses, including the item and pagination shapes

#### Scenario: Without a session
- **WHEN** the check sends the recent-books request without `Session-Id` to both servers
- **THEN** it compares the two error responses

### Requirement: Coverage of the reader's other lists
The check SHALL cover the requests the reader sends for the first page of its Reading now, Finished and Archive lists, each filtered to text books, page 1 at the reader's page size with one book more, with and without a session.

#### Scenario: With a session
- **WHEN** the check sends each list's request to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses for each list

#### Scenario: Without a session
- **WHEN** the check sends each list's request without `Session-Id` to both servers
- **THEN** it compares the two error responses for each list
