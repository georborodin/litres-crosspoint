# Spec Delta

## ADDED Requirements

### Requirement: Coverage of a cover
The check SHALL fetch the cover of the first book with a cover address in each server's Recent list, at the address the web UI card builds for it, with no session or other header of the plugin's. It SHALL pass when both answers are 200 and hold an image. It sends nothing to either server unless both lists have such a book.

#### Scenario: Both covers are images
- **WHEN** both servers answer the cover request with 200 and an image
- **THEN** the request is reported as matching

#### Scenario: Not an image
- **WHEN** either server answers with another status, or with something that isn't an image
- **THEN** the request is reported as failing, with both statuses and whether each answer was an image

#### Scenario: No cover in production
- **WHEN** no book in the developer's Recent list has a cover address
- **THEN** the request is reported as not compared, and doesn't fail the run

#### Scenario: No address in the output
- **WHEN** the check reports on the cover
- **THEN** its output holds no cover address, book id or image content

### Requirement: Coverage of the card's reading lists
The check SHALL send the web UI card's requests for the Reading now and Finished lists, `GET /users/me/arts/in-progress` and `GET /users/me/arts/finished` with `art_groups=1` and `limit=100`, with a session, and compare the responses. Both SHALL be side-effect-free.

#### Scenario: Default run
- **WHEN** the check runs without named requests
- **THEN** it sends both list requests at 100 per page to each server with the session, and compares the responses

### Requirement: Coverage of book details
The check SHALL send the card's details request and its files request for the first book in each server's Recent list, with a session, and compare each pair of responses. Neither request issues a file link, so both SHALL be side-effect-free.

#### Scenario: Default run
- **WHEN** the check runs without named requests
- **THEN** it sends both requests to each server with the session, compares the responses, and requests no file link

#### Scenario: Recent list empty in production
- **WHEN** the developer's Recent list is empty
- **THEN** both requests are reported as not compared, and don't fail the run

#### Scenario: No book in the output
- **WHEN** the check reports on the two requests
- **THEN** its output holds no book id
