## ADDED Requirements

### Requirement: Page-number paging on the book lists
`GET /users/me/arts`, `/users/me/arts/in-progress`, `/users/me/arts/finished` and `/users/me/arts/archive` SHALL also page by page number, as production does. A request with `page` or `page_size` SHALL get page `page` of `page_size` books: the list's books after the `art_groups` filter, in the list's order, from position (`page` − 1) × `page_size`, `limit` of them or as many as are left, where `limit` defaults to `page_size`. `next_page` SHALL be the request's path and query with `page` set to the next page and moved to the end, only while more books exist past the page, and `previous_page` the same with the page before, from page 2 on. A request with neither parameter SHALL page by cursor as before.

#### Scenario: Page with a look-ahead
- **WHEN** a client requests `page=1&page_size=16&limit=17` of a list holding more than 17 books
- **THEN** it gets the list's first 17 books, a `next_page` ending in `page=2`, and no `previous_page`

#### Scenario: The next page starts after the page
- **WHEN** the client then requests `page=2` with the same `page_size` and `limit`
- **THEN** the books start with the 17th, the one page 1 held past its 16

#### Scenario: Last page and past the end
- **WHEN** a client requests the page holding the list's last book, and then the page after it
- **THEN** the first has no `next_page`, and the second answers 200 with no books, no `next_page`, and a `previous_page` to the page before

#### Scenario: Limit left out
- **WHEN** a client requests `page=1&page_size=5` without `limit`
- **THEN** it gets 5 books

#### Scenario: Links keep the query
- **WHEN** a client requests a page with `art_groups` repeated
- **THEN** `next_page` and `previous_page` keep every other parameter in order, repeats included, with `page` last

### Requirement: Page-number errors
The fake SHALL refuse page-number requests as production does, with 422 `ParamValidationError`. A `page` outside 1–10 000, or a `page_size` or `limit` outside 1–100, or any of them not a whole number, SHALL get the generic `detail` and an `error_descriptions` entry for each such parameter, with its `loc`, `msg` and `type`. Then, in this order, each with production's `detail` and no `error_descriptions`: page parameters with an `after` or `before` cursor, `page` without `page_size` or the reverse, and `limit` below `page_size`. Without a valid session, the fake SHALL answer 403 `PermissionMissing` whatever the page parameters.

#### Scenario: Out of range
- **WHEN** a client requests `page=0&page_size=16` with a session
- **THEN** the fake responds 422 `ParamValidationError` whose `error_descriptions` hold one entry with `loc` `["query", "page"]`

#### Scenario: Mixed with a cursor
- **WHEN** a client requests `page=1&page_size=16` with an `after` cursor
- **THEN** the fake responds 422 `ParamValidationError` with the detail "Unable to determine pagination type. Use either page pagination params or cursor pagination params, not both"

#### Scenario: Not paired
- **WHEN** a client requests `page=1` without `page_size`, or `page_size=16` without `page`
- **THEN** the fake responds 422 `ParamValidationError` with the detail "page and page_size must be passed together"

#### Scenario: Limit below the page size
- **WHEN** a client requests `page=1&page_size=16&limit=15`
- **THEN** the fake responds 422 `ParamValidationError` with the detail "limit must be greater than or equal to page_size"

#### Scenario: Signed out
- **WHEN** a client requests `page=0&page_size=16` without a valid session
- **THEN** the fake responds 403 `PermissionMissing`

## MODIFIED Requirements

### Requirement: Seeded library
The seeded user SHALL own a deterministic library of invented book records with public-domain titles and authors, including both text books and audiobooks, and more than 16 text books so that Recent on the reader spans a second page.

#### Scenario: Seeded books
- **WHEN** the seeded user's books are listed
- **THEN** the list holds more than 16 text books and at least one audiobook, each with a public-domain title and author
