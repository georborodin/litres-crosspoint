# Spec Delta

## MODIFIED Requirements

### Requirement: Current plugin on the simulated SD card
Every simulator run SHALL install the plugin's current files from the repository on its simulated SD card, together with settings for the API it targets and the plugin's default Litres site, and SHALL keep the session file and the site choice the card already holds.

#### Scenario: Plugin edited between runs
- **WHEN** a developer edits a file under `litres/` and starts the simulator again
- **THEN** the simulated reader and web UI use the edited file

#### Scenario: Signed in from an earlier run
- **WHEN** a run ends signed in and a later run targets the same API
- **THEN** the later run starts signed in

#### Scenario: Site chosen in an earlier run
- **WHEN** an interactive run ends with litres.pl chosen on the card and a later run starts
- **THEN** the settings file holds the default site until the card opens, and `litres.pl` from then on, as after a plugin update

## ADDED Requirements

### Requirement: Litres site in the scripted check
The scripted check SHALL start with no site choice kept on the simulated SD card, and SHALL open the card at `/settings#litres-dev`, going on only once the card shows the fake's address. After the card's send, it SHALL choose litres.pl on the card, and pass only when the card's and then the reader's Litres requests carry `Client-Host: litres.pl`.

#### Scenario: Card opened through the developer switch
- **WHEN** the check opens the card
- **THEN** it opens `/settings#litres-dev`, and goes on only when the card shows the fake's API address

#### Scenario: Before any site is chosen
- **WHEN** the reader opens its lists before the card has chosen a site
- **THEN** that step passes only when the reader's requests carry `Client-Host: www.litres.ru`

#### Scenario: Site chosen on the card
- **WHEN** the check chooses litres.pl on the card and loads the library again
- **THEN** that step passes only when the settings file holds `litres.pl` and still the fake's address, `/.crosspoint/litres-site.json` holds `litres.pl`, the session is kept, and every request of the load goes to the fake and carries `Client-Host: litres.pl`

#### Scenario: Reader after the switch
- **WHEN** the reader opens its lists after the switch
- **THEN** that step passes only when its Recent request carries `Client-Host: litres.pl`
