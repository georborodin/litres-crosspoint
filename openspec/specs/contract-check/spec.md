# contract-check Specification

## Purpose

An opt-in developer tool that compares the shape of production Litres API responses with the fake API's, so drift is caught before users hit it. It records no personal data, and has no side effects on the developer's Litres account unless the developer names a request that has one, such as a file link that uses up one of a book's downloads.
## Requirements
### Requirement: Manual invocation only
The check SHALL run only when a developer starts it explicitly, and SHALL NOT run as part of the test suite.

#### Scenario: Running the tests
- **WHEN** a developer runs `npm test`
- **THEN** no request is sent to production

### Requirement: Refuses to run in CI
When the `CI` environment variable is set, the check SHALL exit with a non-zero status before reading the session file or contacting any server.

#### Scenario: CI environment
- **WHEN** the check starts with `CI` set
- **THEN** it exits with an error saying it is local-only, and sends no request

### Requirement: Session file outside the repository
The check SHALL read the developer's Litres session id from a file outside the repository. The default is `~/.config/litres-crosspoint/sid`, overridable by a command-line option or an environment variable.

#### Scenario: Default location
- **WHEN** no session file is specified and `~/.config/litres-crosspoint/sid` exists
- **THEN** the check uses the session id from that file

#### Scenario: File inside the repository
- **WHEN** the configured session file is inside the repository
- **THEN** the check refuses to run and sends no request

#### Scenario: Missing file
- **WHEN** a selected check needs a session and the session file doesn't exist
- **THEN** the check exits with instructions for creating the file, and sends no request

### Requirement: Private session file
The check SHALL refuse a session file that other users on the machine can read or write.

#### Scenario: Permissive file mode
- **WHEN** the session file is readable or writable by its group or by others
- **THEN** the check refuses to run, suggests `chmod 600`, and sends no request

### Requirement: Shape-only comparison
For each checked request, the check SHALL compare production's response with the fake API's response to the same request by HTTP status, key paths and value types, and SHALL NOT compare values. Key paths below a list that production returned empty SHALL be listed as not compared, since production gives nothing to compare them with. Key paths only production has below a list that the fake returned empty SHALL be counted as not compared on one line, rather than listed one by one.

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
- **WHEN** production's response has key paths the fake's lacks, outside any list the fake returned empty
- **THEN** they are listed for information and don't fail the request

#### Scenario: Different HTTP status
- **WHEN** the two responses have different HTTP statuses
- **THEN** the request is reported as failing, naming both statuses

#### Scenario: List empty in production
- **WHEN** production returns an empty list where the fake's list has elements
- **THEN** the key paths of the fake's elements are listed as not compared, and don't fail the request

#### Scenario: List empty in the fake
- **WHEN** the fake returns an empty list where production's list has elements, such as page 2 of a list longer in production than in the fake
- **THEN** the key paths of production's elements are counted as not compared on one line, and don't fail the request

### Requirement: No values in output
The check SHALL NOT print, log or write response values, response headers, the session id or signed URLs. Its output SHALL contain only request names, HTTP statuses, key paths, value types and counts.

#### Scenario: Output contents
- **WHEN** the check runs against a server whose responses contain known values, using a known session id
- **THEN** none of those values, and not the session id, appear in its output

### Requirement: Exit status
The check SHALL exit with status zero only when every checked request matches.

#### Scenario: A failing request
- **WHEN** at least one checked request fails the comparison
- **THEN** the check exits with a non-zero status

### Requirement: Side-effect-free by default
Every checked request SHALL be marked as side-effect-free or not. The check SHALL send a request with side effects only when the developer names it explicitly for that run.

#### Scenario: Default run
- **WHEN** the check runs without the developer naming any request with side effects
- **THEN** it sends only side-effect-free requests

#### Scenario: Explicit opt-in
- **WHEN** the developer names a request with side effects for a run
- **THEN** the check sends that request once and reports that it did

### Requirement: Coverage of shared behaviour
The check SHALL cover the behaviour every endpoint shares: `GET /users/me` sent without a session, and sent with a session.

#### Scenario: Without a session
- **WHEN** the check sends `GET /users/me` without `Session-Id` to both servers
- **THEN** it compares the two error responses

#### Scenario: With a session
- **WHEN** the check sends `GET /users/me` to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses

### Requirement: Configurable target
The check SHALL target production at `https://api.litres.ru/foundation/api` by default and accept another base URL, so it can be exercised against the fake API in tests.

#### Scenario: Custom target
- **WHEN** the developer passes a different base URL
- **THEN** the check sends the requests it would send to production to that URL instead

### Requirement: Coverage of the recent-books list
The check SHALL cover the request the reader's catalog sends for Recent's first page: `GET /users/me/arts` filtered to the reader's two book types, `art_types=0&art_types=24`, page 1 at the reader's page size with one book more, with and without a session.

#### Scenario: With a session
- **WHEN** the check sends the recent-books request to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses, including the item and pagination shapes

#### Scenario: Without a session
- **WHEN** the check sends the recent-books request without `Session-Id` to both servers
- **THEN** it compares the two error responses

### Requirement: Coverage of sign-out without a session
The check SHALL send `POST /auth/logout` without a session to both servers and compare the error responses. It SHALL NOT send sign-out with the developer's session, because that would end the developer's own Litres session.

#### Scenario: Default run
- **WHEN** the check runs without named requests
- **THEN** it sends `POST /auth/logout` without `Session-Id` to both servers, and never with the developer's session

### Requirement: Coverage of the device-code error for an unregistered client
The check SHALL send `POST /oauth/authorize-device` with a `client_id` that neither server registers and compare the error responses, so the device-code endpoint's error shape is checked before the plugin has a real client.

#### Scenario: Unregistered client
- **WHEN** the check sends the device-code request with the unregistered `client_id` to both servers
- **THEN** it compares the two error responses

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

### Requirement: Coverage of a refused page number
The check SHALL send `GET /users/me/arts` filtered to text books with `page=0` and `page_size=16`, with a session, and compare the responses, so that a run fails when production no longer pages by page number.

#### Scenario: Production pages by page number
- **WHEN** the check sends the request to both servers
- **THEN** both answer 422 `ParamValidationError` with `error_descriptions`, and the shapes are compared

#### Scenario: Production ignores page numbers
- **WHEN** production answers the request with 200, as it did before it paged by page number
- **THEN** the request fails, naming both statuses

### Requirement: The reader's list requests follow device.json
The check's requests for the reader's three lists SHALL be the ones `litres/device.json` sends for pages 1 and 2, and a test SHALL hold them equal.

#### Scenario: device.json changes a list's URL
- **WHEN** a list's URL in `device.json` changes and the registry doesn't
- **THEN** the test fails, naming the list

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

### Requirement: Coverage of the card's library pages
The check SHALL cover the request the web UI card sends to load the library: Litres' "my books" list, filtered to text books with the card's page size and sent with a session. Since neither the reader nor the card asks for Litres' archive list, the check SHALL NOT send it.

#### Scenario: With a session
- **WHEN** the check sends the request to production with the developer's session and to the fake with its seeded session
- **THEN** it compares the two success responses

#### Scenario: No archive
- **WHEN** the check runs without named requests
- **THEN** it sends no request for Litres' archive list to either server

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

### Requirement: Coverage of the sites the plugin offers
The check SHALL send `GET /domains` without a session to both servers and compare the responses. It SHALL also confirm that production lists every host the plugin offers as a Litres site among its subdomains, and SHALL report the request as failing otherwise, saying how many of the plugin's sites it found. It SHALL print no host that production lists.

#### Scenario: Every site listed
- **WHEN** production's `/domains` lists each of the plugin's six hosts among its subdomains, and the two responses have the same shape
- **THEN** the request is reported as matching

#### Scenario: A site no longer listed
- **WHEN** production's `/domains` lacks one of the plugin's six hosts
- **THEN** the request is reported as failing with the count of the plugin's sites found, five of six, and the check exits with a non-zero status

#### Scenario: The plugin's list and the check's
- **WHEN** the tests run
- **THEN** they fail if the hosts the check confirms differ from the hosts the web UI card offers

### Requirement: Requests for a chosen site
The check SHALL send every request to both servers with `Client-Host` set to the plugin's default site, `www.litres.ru`, unless the developer names another of the plugin's six sites for the run. With a site named, it SHALL target that site's API address instead of `https://api.litres.ru/foundation/api`, unless the developer passes another target. It SHALL refuse a site the plugin doesn't offer before contacting any server.

#### Scenario: Default site
- **WHEN** the developer runs the check without naming a site
- **THEN** production's requests go to `https://api.litres.ru/foundation/api`, and every request to both servers carries `Client-Host: www.litres.ru`

#### Scenario: Another site
- **WHEN** the developer names litres.com for a run
- **THEN** production's requests go to `https://api.litres.com/foundation/api`, and every request to both servers carries `Client-Host: litres.com`, the developer's session included

#### Scenario: A site and a target
- **WHEN** the developer names litres.com and passes the fake's base URL as the target
- **THEN** the requests go to that URL and carry `Client-Host: litres.com`

#### Scenario: A site the plugin doesn't offer
- **WHEN** the developer names `litres.de`
- **THEN** the check says it isn't one of the plugin's sites and exits with a non-zero status before contacting any server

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

### Requirement: Requests identified as the plugin's
The check SHALL send every API request to both servers with the `App-Id` and `Device-Type` the plugin sends, so production answers it as it answers the plugin. It SHALL keep its own `User-Agent`, which tells its runs from real use. It SHALL fetch files and covers without the two headers.

#### Scenario: Any run
- **WHEN** the developer runs the check, for any site or target
- **THEN** every API request to both servers carries `App-Id: 196`, `Device-Type: CROSSPOINT` and the check's own `User-Agent`, the requests that list books to pick from included

#### Scenario: Files and covers
- **WHEN** the check fetches a book's file or a cover
- **THEN** the request carries neither `App-Id` nor `Device-Type`

#### Scenario: The plugin's values and the check's
- **WHEN** the tests run
- **THEN** they fail if the values the check sends differ from the ones the plugin sends

### Requirement: Coverage of the plugin's app id
The check SHALL send `POST /oauth/token` with the device-code grant, a `client_id` neither server registers and a device code no server issued, and compare the responses. Production refuses an app id it doesn't know there before it looks at the client, so a run fails on a site where the plugin can't sign in. Each request SHALL use a new device code, so no run is refused for polling too often.

#### Scenario: Production knows the app id
- **WHEN** the check sends the request to both servers
- **THEN** both answer 401 `InvalidClientIdError`, and the shapes are compared

#### Scenario: Production doesn't know the app id
- **WHEN** production answers the request with 422
- **THEN** the request fails, naming both statuses

#### Scenario: Runs close together
- **WHEN** the developer runs the request twice within a few seconds
- **THEN** production answers 401 both times, not 429

#### Scenario: Each site in turn
- **WHEN** the developer names one of the plugin's other sites and this request
- **THEN** the check sends it to that site's API address, without reading the session file

