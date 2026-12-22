# supported-firmware Specification

## Purpose

Which CrossPoint firmware the plugin supports, what its README tells users about it, and which CrossPoint the repository's checks model, so that the plugin is checked against firmware its users run.
## Requirements
### Requirement: Oldest supported firmware in the README
The plugin's README SHALL say that the plugin needs CrossPoint 2.0.0 or later, and where to check the reader's firmware version: in **Settings → System → About** on the reader, and on the home page of the CrossPoint web UI. It SHALL say that older releases have no plugin system, so they show neither the plugin on the reader nor its card in the web UI. It SHALL say that plugins have to be on in **Settings → Connectivity → Plugins**, which a reader set up fresh has off, and that the card is on the web UI's **Plugins** page.

#### Scenario: Reading the README
- **WHEN** a user reads the README before installing the plugin
- **THEN** it names CrossPoint 2.0.0 as the oldest firmware the plugin works on, says where to find the reader's firmware version, and what an older release does with the plugin

#### Scenario: Plugins turned off
- **WHEN** a user on CrossPoint 2.0.0 or later finds no **Plugins** on the reader's home screen
- **THEN** the README tells them to turn on **Settings → Connectivity → Plugins**

#### Scenario: Finding the card
- **WHEN** a user follows the README to the plugin's card in the web UI
- **THEN** it sends them to the **Plugins** page

### Requirement: Checks model a CrossPoint release
The `device.json` checker, the harness that runs `plugin.js` and the simulator SHALL model a CrossPoint release, pinned by the commit its tag points at, and no older than the oldest firmware the README names. `docs/development.md` and `docs/updating-dev-dependencies.md` SHALL name the release and its commit, and `npm test` SHALL fail when either names another commit than the pin.

#### Scenario: Pins named in the docs
- **WHEN** a developer runs `npm test`
- **THEN** a test fails unless "Checking device.json", "Running in the simulator" and `docs/updating-dev-dependencies.md` all name the pinned firmware commit, and the last two the pinned simulator commit

#### Scenario: Pin on a release
- **WHEN** a developer reads `test/harness/firmware.mjs`
- **THEN** the pinned commit is the one a CrossPoint release tag points at, and the file names that release

#### Scenario: Behaviour the plugin relies on
- **WHEN** the pinned release changes how it pages a list, signs in, downloads a book, or answers the card's requests
- **THEN** the harness models the release's behaviour, and the plugin's tests run against that model
