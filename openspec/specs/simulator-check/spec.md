# simulator-check Specification

## Purpose

Runs the plugin on the CrossPoint simulator, built from the firmware the repository's checks are pinned to: by hand in a window, against the fake API or production, and as a scripted headless check of the device scenarios.
## Requirements
### Requirement: Simulator built from pinned sources
A setup command SHALL build the CrossPoint simulator from the CrossPoint release the `device.json` checker is pinned to and from a pinned simulator commit. It SHALL keep the sources and the build outside the repository, and apply the fixes those pinned sources need to build and to run headless. The pinned simulator SHALL run each web request's handler on the firmware's main loop, as the device does, without a fix of this repository's own.

#### Scenario: First setup
- **WHEN** a developer runs the setup on a machine with the prerequisites
- **THEN** the simulator is built from the pinned commits in a directory outside the repository, and the repository is unchanged

#### Scenario: Setup again
- **WHEN** the setup runs again and the pins haven't changed
- **THEN** it reuses the sources it already has and only rebuilds what changed

#### Scenario: Missing prerequisite
- **WHEN** a tool the setup needs is missing, such as SDL2 or `uv`
- **THEN** the setup stops before fetching or building anything and names the missing tool and how to install it

#### Scenario: Request handled on the main loop
- **WHEN** the simulated reader's web UI receives a request
- **THEN** its handler runs inside one of the firmware's calls to `handleClient()`, on the firmware's main loop, and the connection closes only once that handler has returned

#### Scenario: Request fields kept
- **WHEN** the card sends a request with query or form fields, right after a relay or a fetch that restarted the simulator's WebSocket server
- **THEN** the device answers from every field the request carried, not as if it carried none

### Requirement: Current plugin on the simulated SD card
Every simulator run SHALL install the plugin's current files from the repository on its simulated SD card, together with settings for the API it targets and the plugin's default Litres site, and SHALL keep the session file and the site choice the card already holds. It SHALL turn plugins on and hide Plugin Hub's install entry in the simulated reader's own settings before the reader starts, and keep the reader's other settings.

#### Scenario: Plugin edited between runs
- **WHEN** a developer edits a file under `litres/` and starts the simulator again
- **THEN** the simulated reader and web UI use the edited file

#### Scenario: Signed in from an earlier run
- **WHEN** a run ends signed in and a later run targets the same API
- **THEN** the later run starts signed in

#### Scenario: Site chosen in an earlier run
- **WHEN** an interactive run ends with litres.pl chosen on the card and a later run starts
- **THEN** the settings file holds the default site until the card opens, and `litres.pl` from then on, as after a plugin update

#### Scenario: Fresh simulated SD card
- **WHEN** a run starts on a simulated SD card that holds no reader settings yet
- **THEN** the reader starts with plugins on, its home screen offers **Plugins**, and Litres is the first plugin listed there

#### Scenario: Reader settings from an earlier run
- **WHEN** a run starts on a simulated SD card whose reader settings have plugins off and other settings changed
- **THEN** the reader starts with plugins on, Plugin Hub's install entry hidden, and the other settings as they were

### Requirement: Interactive run against the fake API
A command SHALL open the simulator in a window against a fake API it starts. It SHALL print each sign-in code the fake issues, with the approval link, and approve the newest code when the developer asks for it in the terminal or has asked for automatic approval. It SHALL accept a number of generated books for the fake's library.

#### Scenario: Sign in by hand
- **WHEN** the developer opens the plugin in the simulator while signed out and then asks the command to approve
- **THEN** the simulated reader signs in and offers the lists of the seeded user's books

#### Scenario: Automatic approval
- **WHEN** the command was started with automatic approval and the developer opens the plugin while signed out
- **THEN** the code is approved without further input

#### Scenario: Generated library
- **WHEN** the developer starts the command with a number of generated books and loads the library on the card
- **THEN** the card shows the seeded books and the generated ones

### Requirement: Interactive run against production
With a client id the developer supplies, the command SHALL point the plugin at production instead of a fake. It SHALL write the client id only to the simulated SD card outside the repository, and keep that card's session apart from the fake's.

#### Scenario: Production with a test client
- **WHEN** the developer asks for production and supplies a client id
- **THEN** the simulated SD card's settings hold production's API and that client id, and nothing in the repository changes

#### Scenario: Production without a client id
- **WHEN** the developer asks for production without a client id
- **THEN** the command refuses before starting the simulator and says how to supply one

#### Scenario: Separate sessions
- **WHEN** the developer signs in against production and later runs against the fake
- **THEN** the run against the fake starts from its own session, not from the production one

### Requirement: Scripted device check
A check command SHALL run the simulator without a window against a fake API it starts, and drive the device scenarios of sign-in, of the reader's library and of the card's library: reader sign-in, opening each of the three lists, paging Recent to its second page and back, downloading a book, sign-out and sign-in on the web UI card in a headless browser, the reader after each, and loading the library on the card and sending a book from it. It SHALL save screenshots and exit non-zero, naming the step, if any step fails.

#### Scenario: Every step passes
- **WHEN** the developer runs the check on a machine set up for the simulator
- **THEN** it reports each step as passing, lists the screenshots it saved, and exits with status 0

#### Scenario: A step fails
- **WHEN** a step doesn't produce its expected result, such as the reader never requesting a file link after a book is selected
- **THEN** the check names that step and exits with a non-zero status

#### Scenario: No browser
- **WHEN** no supported browser is found for the web UI steps
- **THEN** the check says so before starting, unless the developer asked to run the reader steps only

#### Scenario: Paging a list
- **WHEN** the check opens Recent, chooses the next page, and then the previous page
- **THEN** that step passes only when the reader requested Recent's pages 1, 2 and 1 by page number, each at 16 books with one more and with the session, and then Reading now's and Finished's page 1, and no other list

#### Scenario: Book downloaded
- **WHEN** the check selects a book in the Recent list
- **THEN** that step passes only when the reader requested one file link and the simulated SD card holds the book in `/Litres` with the bytes the fake served

#### Scenario: Library on the card
- **WHEN** the check loads the library on the card, against a fake whose "my books" spans more than one page and whose archive holds text books
- **THEN** that step passes only when the card requested every page of "my books", Reading now and Finished with the session and nothing from the archive, showed every text book of "my books" once and no archived book, showed four shelves, marked the book the reader downloaded, offered no Send for the books it can't send, requested no file link, and left no file of its own on the simulated SD card

#### Scenario: Book sent from the card
- **WHEN** the check sends a book from the card
- **THEN** that step passes only when the card requested one file link with the session, the file request carried no `Session-Id`, and the simulated SD card holds the book in `/Litres` with the bytes the fake served

#### Scenario: Sending a book again
- **WHEN** the check sends the book the reader downloaded, and then cancels
- **THEN** that step passes only when the card asked first and requested no file link

### Requirement: Kept out of the test suite
The simulator commands SHALL NOT run as part of `npm test`, which stays offline and needs no native build.

#### Scenario: Running the tests
- **WHEN** a developer runs `npm test` without having set up the simulator
- **THEN** the tests pass, and nothing is fetched or built

### Requirement: Library in the scripted check
The scripted check SHALL open CrossPoint's Library on the simulated reader before the reader's download, with one other book on the simulated SD card, so that Library has built its index before the plugin puts a book on the card. It SHALL open Library again after the download and after the card's send, and check the Library marker and Library's index on the simulated SD card around each.

#### Scenario: Index in place
- **WHEN** the check opens Library before the reader's download
- **THEN** that step passes only when Library's index is on the simulated SD card and lists the other book, and the card holds no `/.crosspoint/library.dirty`

#### Scenario: Marker after the download
- **WHEN** the check selects a book in the Recent list
- **THEN** "reader download" passes only when the simulated SD card then holds `/.crosspoint/library.dirty`, and Library's index still doesn't list the downloaded book

#### Scenario: Library after the download
- **WHEN** the check opens Library after the reader's download
- **THEN** that step passes only when Library's index lists both the downloaded book and the other book, and the simulated SD card no longer holds `/.crosspoint/library.dirty`

#### Scenario: Marker after the send
- **WHEN** the check sends a book from the card
- **THEN** "web UI send" passes only when the simulated SD card held no `/.crosspoint/library.dirty` before the send and holds it afterwards, and Library's index doesn't list the sent book yet

#### Scenario: Library after the send
- **WHEN** the check opens Library after the card's send
- **THEN** that step passes only when Library's index lists the sent book, and the simulated SD card no longer holds `/.crosspoint/library.dirty`

#### Scenario: Reader steps only
- **WHEN** the developer runs the check with the reader steps only
- **THEN** it opens Library before and after the download, and not after a send

### Requirement: Litres site in the scripted check
The scripted check SHALL start with no site choice kept on the simulated SD card, and SHALL open the card at `/plugins#litres-dev`, loading the page once in each step that opens it and going on only once the card shows the fake's address. After the card's send, it SHALL choose litres.pl on the card, and pass only when the card's and then the reader's Litres requests carry `Client-Host: litres.pl`.

#### Scenario: Card opened through the developer switch
- **WHEN** the check opens the card
- **THEN** it opens `/plugins#litres-dev` once, and goes on only when the card shows the fake's API address

#### Scenario: Card not ready
- **WHEN** the card doesn't show the fake's API address within 20 seconds of the page loading
- **THEN** the step fails, naming what the card shows, without loading the page again

#### Scenario: Before any site is chosen
- **WHEN** the reader opens its lists before the card has chosen a site
- **THEN** that step passes only when the reader's requests carry `Client-Host: www.litres.ru`

#### Scenario: Site chosen on the card
- **WHEN** the check chooses litres.pl on the card and loads the library again
- **THEN** that step passes only when the settings file holds `litres.pl` and still the fake's address, `/.crosspoint/litres-site.json` holds `litres.pl`, the session is kept, and every request of the load goes to the fake and carries `Client-Host: litres.pl`

#### Scenario: Reader after the switch
- **WHEN** the reader opens its lists after the switch
- **THEN** that step passes only when its Recent request carries `Client-Host: litres.pl`

### Requirement: The reader's book types in the scripted check
The scripted check's reader-lists step SHALL pass only when each list request the reader sends carries `art_types=0` and `art_types=24`, in that order, and no `art_groups`, as `litres/device.json` asks for them.

#### Scenario: Lists filtered to the two types
- **WHEN** the check opens Recent, pages it to page 2 and back, and opens each other list
- **THEN** that step passes only when every one of those requests carries both `art_types` values, 0 first, and no `art_groups`

#### Scenario: Lists asked for text books
- **WHEN** the check runs with a plugin copy whose `device.json` still asks for its lists with `art_groups=1`
- **THEN** the reader-lists step fails, naming the lists that were asked for without the two types

### Requirement: The plugin's identity in the scripted check
The scripted check SHALL end with a step that looks at every request the fake received during the run. The step SHALL pass only when each Litres API request carried `App-Id: 196` and `Device-Type: CROSSPOINT`, and no other request, such as for a file or a cover, carried either header.

#### Scenario: Every request identified
- **WHEN** the earlier steps have passed with the plugin's current files
- **THEN** the last step passes, having seen API requests from the reader and from the card, a file request and a cover request

#### Scenario: A request without the identity
- **WHEN** the check runs with a plugin copy whose `device.json` leaves the two headers out of its download request
- **THEN** the last step fails, naming the file-link path that came without them

#### Scenario: Reader steps only
- **WHEN** the developer runs the check with the reader steps only
- **THEN** the last step runs too, over the reader's requests alone

