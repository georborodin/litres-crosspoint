## MODIFIED Requirements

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
