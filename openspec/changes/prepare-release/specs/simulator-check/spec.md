# Spec Delta

## MODIFIED Requirements

### Requirement: Current plugin on the simulated SD card
Every simulator run SHALL install the plugin's current files from the repository on its simulated SD card, together with settings for the API it targets and the plugin's default Litres site, and SHALL keep the session file and the site choice the card already holds. It SHALL turn plugins on and hide Plugin Hub's install entry in the simulated reader's own settings before the reader starts, and keep the reader's other settings.

#### Scenario: Plugin edited between runs
- **WHEN** a developer edits a file under `litres.crosspoint-plugin/` and starts the simulator again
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

### Requirement: The reader's book types in the scripted check
The scripted check's reader-lists step SHALL pass only when each list request the reader sends carries `art_types=0` and `art_types=24`, in that order, and no `art_groups`, as `litres.crosspoint-plugin/device.json` asks for them.

#### Scenario: Lists filtered to the two types
- **WHEN** the check opens Recent, pages it to page 2 and back, and opens each other list
- **THEN** that step passes only when every one of those requests carries both `art_types` values, 0 first, and no `art_groups`

#### Scenario: Lists asked for text books
- **WHEN** the check runs with a plugin copy whose `device.json` still asks for its lists with `art_groups=1`
- **THEN** the reader-lists step fails, naming the lists that were asked for without the two types

## ADDED Requirements

### Requirement: Production run with the plugin's client
The command SHALL point the plugin at production instead of a fake when the developer asks for production. It SHALL sign in with the `client_id` the plugin ships unless the developer supplies another, which it SHALL write only to the simulated SD card outside the repository. It SHALL keep that card's session apart from the fake's.

#### Scenario: Production with the plugin's client
- **WHEN** the developer asks for production without supplying a client id
- **THEN** the simulated SD card's settings hold production's API and the `client_id` in `litres.crosspoint-plugin/config.json`

#### Scenario: Production with a test client
- **WHEN** the developer asks for production and supplies a client id
- **THEN** the simulated SD card's settings hold production's API and that client id, and nothing in the repository changes

#### Scenario: Separate sessions
- **WHEN** the developer signs in against production and later runs against the fake
- **THEN** the run against the fake starts from its own session, not from the production one

## REMOVED Requirements

### Requirement: Interactive run against production
**Reason**: The plugin ships the client Litres registered for it, so a run against production no longer needs a client id from the developer, and no longer refuses to start without one.
**Migration**: Replaced by "Production run with the plugin's client". A test client still works, with `--client-id` or `LITRES_CLIENT_ID`.
