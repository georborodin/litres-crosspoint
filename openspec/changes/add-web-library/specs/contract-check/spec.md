# Spec Delta

## ADDED Requirements

### Requirement: Coverage of the card's library pages
The check SHALL cover the requests the web UI card sends to load the library: Litres' "my books" list and its archive list, each filtered to text books with the card's page size and sent with a session.

#### Scenario: With a session
- **WHEN** the check sends each of the two requests to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses for each

### Requirement: Coverage of a next page
The check SHALL follow a next page of each server's "my books" list the way the card does. It asks each server for the list's first text book alone, takes the `after` cursor from that page's next page, and sends the card's request with that cursor and a session. When production's first page has no next page, the request SHALL be reported as not compared.

#### Scenario: Next page
- **WHEN** the developer's "my books" list holds more than one text book
- **THEN** the check sends the card's request with each server's own cursor, and compares the two responses

#### Scenario: One book or none in production
- **WHEN** the developer's "my books" list holds one text book or none
- **THEN** the next-page request is reported as not compared, and doesn't fail the run

#### Scenario: No cursor in the output
- **WHEN** the check reports on the next page
- **THEN** its output holds no cursor
