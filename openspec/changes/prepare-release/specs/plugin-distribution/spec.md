## ADDED Requirements

### Requirement: Release version
`litres/manifest.json` SHALL give the plugin's version as MAJOR.MINOR.PATCH. The first version published to the Plugin Store SHALL be `1.0.0`, and every later release SHALL take a higher version than the one before.

#### Scenario: First release
- **WHEN** the plugin is first published to the Plugin Store
- **THEN** its manifest and its catalog entry both give version `1.0.0`

### Requirement: Catalog entry
The repository SHALL hold a Plugin Store catalog, `catalog.json` at its root, in the format of sd-plugins' `CATALOG.md`, with one entry for the plugin. The entry SHALL hold `name` `litres`, the manifest's title, description, author and version, a `base` at the raw files of `litres/` under the release's tag `v<version>` in this repository, and `files` naming every file in `litres/` and nothing else.

#### Scenario: Entry follows the manifest
- **WHEN** the tests run
- **THEN** they fail if the entry's title, description, author or version differs from `litres/manifest.json`

#### Scenario: Every shipped file listed
- **WHEN** a file is added to or removed from `litres/`
- **THEN** the tests fail until the entry's `files` lists exactly the files in `litres/`

#### Scenario: Base pinned to the release
- **WHEN** the tests run
- **THEN** they fail unless `base` is `https://raw.githubusercontent.com/georborodin/litres-sd-plugin/refs/tags/v<version>/litres/` for the manifest's version

### Requirement: Installable from the Plugin Store
Installing Litres from a Plugin Store catalog that holds the entry SHALL put the release's files in `/.crosspoint/plugins/litres/`. The reader then offers Litres under Plugins, and the web UI shows the Litres card.

#### Scenario: Install from this repository's catalog
- **WHEN** a user adds this repository's `catalog.json` as a store in the Plugin Store and installs Litres
- **THEN** the SD card holds every file of the release under `/.crosspoint/plugins/litres/`, as the release's tag has them, and the plugin signs in with Litres

### Requirement: Marked unofficial
The plugin SHALL say that it is unofficial and not a Litres product in the README's opening paragraph, in the manifest's description, and in the catalog entry's description, which the store shows in its list.

#### Scenario: Store listing
- **WHEN** a user browses a store that lists the plugin
- **THEN** the plugin's description says that it is unofficial

#### Scenario: README
- **WHEN** a user opens the plugin's README
- **THEN** its opening paragraph says that the plugin is unofficial and not a Litres product

### Requirement: User README
`litres/README.md` SHALL tell users how to install and update the plugin from the Plugin Store, how to sign in, what the per-book download limit costs, how to sign out, how the reader's session otherwise ends, and what their Litres account can and can't do about that session. It SHALL also cover the font Russian titles need and the known gaps. It SHALL NOT say that sign-in doesn't work with Litres.

#### Scenario: Installing
- **WHEN** a user reads the README before installing
- **THEN** it says how to install Litres from the Plugin Store, how to add this repository's catalog as a store, and what an update keeps and resets

#### Scenario: Ending the reader's session
- **WHEN** a user reads how to sign the reader out
- **THEN** the README says to sign out on the card, that removing the reader from their Litres account doesn't sign it out, and that Litres support can end all of the account's sessions

#### Scenario: How long a session lasts
- **WHEN** a user reads how long the reader stays signed in
- **THEN** the README says that Litres keeps 20 sessions per account and ends the least recently used, that it ends a session not renewed for a year, that opening the card renews the session and the reader's own requests don't, and that the reader then asks to sign in again

#### Scenario: No placeholder notice
- **WHEN** the plugin ships the client Litres registered for it
- **THEN** the README no longer says that sign-in doesn't work with Litres

### Requirement: Release gate
A version SHALL be published, by tagging it, only after these checks pass for it, each recorded in the change that releases it:
- `npm test`, offline;
- `npm run simulator:check`;
- the contract check against production, once with `--sign-in` and once for each of the six sites;
- a sign-in on a real reader with the shipped settings: the QR code scanned with a phone, the code approved on Litres, the lists shown, one book downloaded, then sign-out on the card and the reader asking to sign in again.

`docs/development.md` SHALL describe these checks, and the steps that publish a version once they pass.

#### Scenario: Documented
- **WHEN** a developer prepares a release
- **THEN** `docs/development.md` lists each check, who runs it, what it costs on the developer's Litres account, and the publishing steps after it

#### Scenario: A failing check
- **WHEN** one of the checks fails for a version
- **THEN** that version isn't tagged, and no catalog points at it
