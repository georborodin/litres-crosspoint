## ADDED Requirements

### Requirement: Coverage of the art-type filter
The check SHALL send `GET /users/me/arts?art_types=maybe&limit=1` with a session and compare the responses, so that a run fails while production doesn't take `art_types`. Production refuses the value once it takes the filter. Before that, it ignores the parameter and answers 200. The reader's list requests alone can't show the difference: a list of every type has the same shape as a list of two.

#### Scenario: Production takes art_types
- **WHEN** the check sends the request to both servers
- **THEN** both answer 422 `ParamValidationError` with `error_descriptions`, and the shapes are compared

#### Scenario: Production ignores art_types
- **WHEN** production answers the request with 200
- **THEN** the request fails, naming both statuses

#### Scenario: Another site
- **WHEN** the developer names one of the plugin's other sites and this request
- **THEN** the check sends it to that site's API address, so each of the six hosts can be checked in turn

## MODIFIED Requirements

### Requirement: Coverage of the recent-books list
The check SHALL cover the request the reader's catalog sends for Recent's first page: `GET /users/me/arts` filtered to the reader's two book types, `art_types=0&art_types=24`, page 1 at the reader's page size with one book more, with and without a session.

#### Scenario: With a session
- **WHEN** the check sends the recent-books request to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses, including the item and pagination shapes

#### Scenario: Without a session
- **WHEN** the check sends the recent-books request without `Session-Id` to both servers
- **THEN** it compares the two error responses

### Requirement: Coverage of the reader's other lists
The check SHALL cover the requests the reader sends for the first page of its Reading now, Finished and Archive lists, each filtered to the reader's two book types, `art_types=0&art_types=24`, page 1 at the reader's page size with one book more, with and without a session.

#### Scenario: With a session
- **WHEN** the check sends each list's request to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses for each list

#### Scenario: Without a session
- **WHEN** the check sends each list's request without `Session-Id` to both servers
- **THEN** it compares the two error responses for each list

### Requirement: Coverage of a second page of the reader's lists
The check SHALL send page 2 of each of the reader's four lists, as the reader sends it, with a session, and compare the responses. When production's page 2 holds no books, the key paths of the fake's books SHALL be listed as not compared, as for any list production returned empty.

#### Scenario: Second pages
- **WHEN** the check sends page 2 of Recent, Reading now, Finished and Archive to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses for each list, including the item and pagination shapes

#### Scenario: Short list in production
- **WHEN** one of the developer's lists holds 16 books of the reader's two types or fewer
- **THEN** its page 2 is empty in production, its item paths are listed as not compared, and the request doesn't fail
