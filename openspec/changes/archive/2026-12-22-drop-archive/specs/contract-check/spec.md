## MODIFIED Requirements

### Requirement: Coverage of the reader's other lists
The check SHALL cover the requests the reader sends for the first page of its Reading now and Finished lists, each filtered to the reader's two book types, `art_types=0&art_types=24`, page 1 at the reader's page size with one book more, with and without a session.

#### Scenario: With a session
- **WHEN** the check sends each list's request to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses for each list

#### Scenario: Without a session
- **WHEN** the check sends each list's request without `Session-Id` to both servers
- **THEN** it compares the two error responses for each list

### Requirement: Coverage of a second page of the reader's lists
The check SHALL send page 2 of each of the reader's three lists, as the reader sends it, with a session, and compare the responses. When production's page 2 holds no books, the key paths of the fake's books SHALL be listed as not compared, as for any list production returned empty.

#### Scenario: Second pages
- **WHEN** the check sends page 2 of Recent, Reading now and Finished to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses for each list, including the item and pagination shapes

#### Scenario: Short list in production
- **WHEN** one of the developer's lists holds 16 books of the reader's two types or fewer
- **THEN** its page 2 is empty in production, its item paths are listed as not compared, and the request doesn't fail

### Requirement: The reader's list requests follow device.json
The check's requests for the reader's three lists SHALL be the ones `litres/device.json` sends for pages 1 and 2, and a test SHALL hold them equal.

#### Scenario: device.json changes a list's URL
- **WHEN** a list's URL in `device.json` changes and the registry doesn't
- **THEN** the test fails, naming the list

### Requirement: Coverage of the card's library pages
The check SHALL cover the request the web UI card sends to load the library: Litres' "my books" list, filtered to text books with the card's page size and sent with a session. Since neither the reader nor the card asks for Litres' archive list, the check SHALL NOT send it.

#### Scenario: With a session
- **WHEN** the check sends the request to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses

#### Scenario: No archive
- **WHEN** the check runs without named requests
- **THEN** it sends no request for Litres' archive list to either server
