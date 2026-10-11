# Spec Delta

## ADDED Requirements

### Requirement: Coverage of the reader's other lists
The check SHALL cover the requests the reader sends for its Reading now, Finished and Archive lists, each filtered to text books with the reader's page size, with and without a session.

#### Scenario: With a session
- **WHEN** the check sends each list's request to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses for each list

#### Scenario: Without a session
- **WHEN** the check sends each list's request without `Session-Id` to both servers
- **THEN** it compares the two error responses for each list

### Requirement: Coverage of the file-link endpoint without side effects
The check SHALL send the reader's file-link request without a session, once for a file id that neither server has and once for the first book in each server's Recent list, and compare the error responses. Without a session no download can be counted, so every default run checks the endpoint without using one up.

#### Scenario: Unknown file
- **WHEN** the check sends the file-link request for the unknown file id to both servers
- **THEN** it compares the two error responses

#### Scenario: A real book without a session
- **WHEN** the check sends the file-link request without a session for the first book in each server's Recent list
- **THEN** it compares the two error responses

#### Scenario: Recent list empty in production
- **WHEN** the developer's Recent list is empty
- **THEN** the request for a real book is reported as not compared, and doesn't fail the run

### Requirement: File link for one of the developer's books
The check SHALL register the reader's file-link request for a real book as a request with side effects. When it is named, the check SHALL take a book from each server's Recent list, request its EPUB link once from that server, fetch the file the way the reader does, and pass only when the link responses match and both files are EPUBs.

#### Scenario: Default run
- **WHEN** the check runs without the developer naming this request
- **THEN** it requests no file link for any of the developer's books

#### Scenario: Named
- **WHEN** the developer names this request
- **THEN** the check requests exactly one link from production and one from the fake, fetches each file without a session, and reports the link responses' shapes and whether each file is an EPUB

#### Scenario: Choosing the book
- **WHEN** the check takes a book from the developer's Recent list
- **THEN** it takes the first one that is a text book in Litres' own format and not DRM-protected

#### Scenario: No suitable book
- **WHEN** the developer's Recent list holds no such book
- **THEN** the check says so, requests no file link, and exits with a non-zero status

#### Scenario: Nothing from the book in the output
- **WHEN** the check reports on the file link
- **THEN** its output holds no file id, link or file content

## MODIFIED Requirements

### Requirement: Shape-only comparison
For each checked request, the check SHALL compare production's response with the fake API's response to the same request by HTTP status, key paths and value types, and SHALL NOT compare values. Key paths below a list that production returned empty SHALL be listed as not compared, since production gives nothing to compare them with.

#### Scenario: Matching shapes
- **WHEN** both responses have the same HTTP status, key paths and value types
- **THEN** the request is reported as matching

#### Scenario: Key the fake has but production lacks
- **WHEN** the fake's response has a key path that production's lacks
- **THEN** the request is reported as failing, naming that key path

#### Scenario: Type mismatch
- **WHEN** a key path holds incompatible value types in the two responses
- **THEN** the request is reported as failing, naming the key path and both types

#### Scenario: Null on one side
- **WHEN** a key path is null in one response and holds a value in the other
- **THEN** it is not reported as a failure

#### Scenario: Extra keys in production
- **WHEN** production's response has key paths the fake's lacks
- **THEN** they are listed for information and don't fail the request

#### Scenario: Different HTTP status
- **WHEN** the two responses have different HTTP statuses
- **THEN** the request is reported as failing, naming both statuses

#### Scenario: List empty in production
- **WHEN** production returns an empty list where the fake's list has elements
- **THEN** the key paths of the fake's elements are listed as not compared, and don't fail the request
