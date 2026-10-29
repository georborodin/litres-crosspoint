## ADDED Requirements

### Requirement: Art-type filter on the book lists
`GET /users/me/arts`, `/users/me/arts/in-progress`, `/users/me/arts/finished` and `/users/me/arts/archive` SHALL take `art_types` as production does: a query parameter repeated once per value, each value an art type's number. With it, a list SHALL keep only books whose `art_type` is one of the values and that also match `art_groups`. Without it, every list SHALL answer as before. The filter SHALL apply before a page is cut, in both paging modes. Paging links SHALL keep every `art_types` value, in order. A filter that matches none of the user's books SHALL get 200 with no books.

#### Scenario: The reader's types
- **WHEN** a signed-in client requests a list with `art_types=0&art_types=24`
- **THEN** it gets the list's books in Litres' own format and its EPUB books, in the list's order, and no PDF book or audiobook

#### Scenario: Together with art_groups
- **WHEN** a client requests `art_groups=1&art_types=4`
- **THEN** it gets only the list's PDF books

#### Scenario: Matching nothing
- **WHEN** a client requests `art_groups=2&art_types=0`
- **THEN** the fake answers 200 with no books, no `next_page` and no `previous_page`

#### Scenario: Matching nothing on a later page
- **WHEN** a client requests `art_groups=2&art_types=0&page=2&page_size=16`
- **THEN** the fake answers 200 with no books, no `next_page`, and a `previous_page` to page 1

#### Scenario: Pages by number skip other types
- **WHEN** PDF books sit between a list's other books, and a client requests pages 1 and 2 with `art_types=0&art_types=24&page_size=2&limit=3`
- **THEN** each page holds only books of the two types, page 2 starts with the book page 1 held past its 2, and page 1's `next_page` keeps both `art_types` values with `page=2` last

#### Scenario: Pages by cursor skip other types
- **WHEN** a client requests `art_types=0&art_types=24&limit=1` and follows `next_page`
- **THEN** each page holds the next book of the two types, never a PDF book or an empty page while more such books follow, and each `next_page` keeps both `art_types` values

#### Scenario: Without art_types
- **WHEN** a client requests a list with `art_groups=1` and no `art_types`
- **THEN** it gets the same books and links as before the filter existed, PDF books included

### Requirement: Art-type errors
The fake SHALL refuse an `art_types` value as production does when it isn't the number of one of production's art types: 0, 1, 4, 10, 11, 12, 16, 17, 18, 19, 22, 23, 24, 25, 26, 27 or 28. It SHALL answer 422 `ParamValidationError` with the generic `detail` and one `error_descriptions` entry per refused value. Each entry SHALL have `loc` `["query", "art_types", "<index>"]`, where the index is the value's position among the `art_types` values, as a string, and production's `msg` and `type`. Page-number checks come first: when the same request has page-number parameter errors, the `art_types` entries SHALL follow theirs in one 422. When the page parameters are refused by one of the rules between them, that 422 SHALL be the answer, without `art_types` entries. Without a valid session, the fake SHALL answer 403 `PermissionMissing` whatever the `art_types` values.

#### Scenario: Not a number
- **WHEN** a signed-in client requests `GET /users/me/arts?art_types=maybe&limit=1`
- **THEN** the fake responds 422 `ParamValidationError` whose `error_descriptions` hold one entry with `loc` `["query", "art_types", "0"]`, `msg` "Input should be 0, 1, 4, 10, 11, 12, 16, 17, 18, 19, 22, 23, 24, 25, 26, 27 or 28" and `type` `enum`

#### Scenario: A number that isn't an art type
- **WHEN** a signed-in client requests a list with `art_types=2`
- **THEN** the fake responds 422 with the same entry

#### Scenario: The second value refused
- **WHEN** a signed-in client requests a list with `art_types=0&art_types=maybe`
- **THEN** the fake responds 422 with one entry, whose `loc` is `["query", "art_types", "1"]`

#### Scenario: With a refused page number
- **WHEN** a signed-in client requests a list with `page=0&page_size=16&art_types=maybe`
- **THEN** the fake responds 422 with two entries, `["query", "page"]` first and `["query", "art_types", "0"]` second

#### Scenario: Signed out
- **WHEN** a client requests a list with `art_types=maybe` without a valid session
- **THEN** the fake responds 403 `PermissionMissing`

## MODIFIED Requirements

### Requirement: Request log
The fake SHALL record each request it receives, with method, path, query and headers, so tests can assert what a client sent. The record SHALL keep every value of a repeated query parameter, in the order sent.

#### Scenario: Asserting a sent header
- **WHEN** a test inspects the request log after the plugin calls the fake
- **THEN** it can see that request's method, path, query and headers, including `Session-Id`

#### Scenario: Repeated parameter
- **WHEN** a client requests a list with `art_types=0&art_types=24`
- **THEN** the request log shows both values, 0 first
