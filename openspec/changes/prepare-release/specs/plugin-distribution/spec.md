# Spec Delta

## ADDED Requirements

### Requirement: Plugin Hub package
The repository SHALL keep the plugin in one top-level folder, `litres.crosspoint-plugin/`, the only one whose name ends in `.crosspoint-plugin`. Its `manifest.json` SHALL hold the `name` `litres`, a title, a description, an author, a version, and `files`, which names every file in the folder and nothing else. CrossPoint's Plugin Hub can then list a release of the plugin by itself, without a pull request.

#### Scenario: Folder and name agree
- **WHEN** the tests run
- **THEN** they fail unless exactly one top-level folder ends in `.crosspoint-plugin`, and the part before that is the manifest's `name`

#### Scenario: Every shipped file listed
- **WHEN** a file is added to or removed from `litres.crosspoint-plugin/`
- **THEN** the tests fail until the manifest's `files` lists exactly the folder's files

#### Scenario: Settings file listed
- **WHEN** Plugin Hub reads the manifest
- **THEN** `files` holds `config.json`, which the Hub would leave out of a package that doesn't list its files, and without which the plugin can't sign in

### Requirement: Installable from Plugin Hub
Installing a release of Litres from Plugin Hub, on the reader or from the Hub's card in the web UI, SHALL put the release's files in a folder named `litres` in one of the firmware's plugin folders. An update SHALL keep the session and the Litres site the user chose on the card, which the plugin keeps outside its own folder.

#### Scenario: Install on the reader
- **WHEN** a user installs Litres from Plugin Hub on the reader
- **THEN** the SD card holds every file of the release under `/.crosspoint/plugins/litres/`, as the release's tag has them, and the reader offers Litres under Plugins

#### Scenario: Update on the reader
- **WHEN** a user who is signed in and chose litres.pl updates Litres on the reader
- **THEN** the reader stays signed in, uses litres.ru until the card opens, and litres.pl from then on

#### Scenario: Update from the web UI
- **WHEN** the same user updates Litres from Plugin Hub's card instead
- **THEN** the reader stays signed in and keeps using litres.pl, since the Hub's card leaves the installed `config.json` alone

### Requirement: User README
The plugin's `README.md` SHALL tell users how to install, update and remove the plugin with Plugin Hub, how to sign in, what the per-book download limit costs, how to sign out, how the reader's session otherwise ends, and what their Litres account can and can't do about that session. It SHALL also cover the known gaps. It SHALL NOT say that sign-in doesn't work with Litres.

#### Scenario: Installing
- **WHEN** a user reads the README before installing
- **THEN** it says how to get Plugin Hub, how to install Litres from it on the reader and in the web UI, and what an update keeps and resets each way

#### Scenario: Removing
- **WHEN** a user reads how to remove the plugin
- **THEN** the README says to sign out on the card first, because removing the plugin leaves its session file on the SD card and the session active on Litres

#### Scenario: Ending the reader's session
- **WHEN** a user reads how to sign the reader out
- **THEN** the README says to sign out on the card, that removing the reader from their Litres account doesn't sign it out, and that Litres support can end all of the account's sessions

#### Scenario: How long a session lasts
- **WHEN** a user reads how long the reader stays signed in
- **THEN** the README says that Litres keeps 20 sessions per account and ends the least recently used, that it ends a session not renewed for a year, that opening the card renews the session and the reader's own requests don't, and that the reader then asks to sign in again

#### Scenario: Handing the reader over
- **WHEN** a user reads how to sign out
- **THEN** the README says to sign out before handing the reader or its SD card over to someone else

#### Scenario: Opening the web UI
- **WHEN** a user reads how to open the card in the web UI
- **THEN** the README says to use a Wi-Fi network they trust, because anyone else on it can open the web UI too

#### Scenario: No placeholder notice
- **WHEN** the plugin ships the client Litres registered for it
- **THEN** the README no longer says that sign-in doesn't work with Litres

### Requirement: Guide in English and Russian
The plugin's folder SHALL hold its user guide in English, `README.md`, and in Russian, `README.ru.md`, each linking to the other. The two SHALL have the same sections and lists in the same order, and the same files, addresses and links. The Russian guide SHALL name the reader's menus as CrossPoint's Russian interface does, and the plugin's lists and card as they appear, in English. The repository's `README.md` SHALL link to both.

#### Scenario: Reading in Russian
- **WHEN** a user whose reader is set to Russian follows `README.ru.md` to install Litres
- **THEN** each menu entry it names is on the reader's screen under that name

#### Scenario: One guide changed alone
- **WHEN** a section, a list item, a link or a name from the card is added to one guide and not to the other
- **THEN** the tests fail

### Requirement: Details page
The plugin's folder SHALL hold `DETAILS.md`, which Plugin Hub shows before an install, in English and then in Russian. It SHALL say what the plugin does and needs, that each download uses one of the book's downloads on Litres, and to sign out before handing the reader or its SD card over. It SHALL use only what the Hub shows: at most 16 KB of headings, one-line list items, paragraphs and bold text.

#### Scenario: Reading before an install
- **WHEN** a user opens the details of Litres in Plugin Hub
- **THEN** the page reads as written, with no Markdown left in it

### Requirement: Any firmware with the plugin API
The manifest's `compatibility` SHALL name the plugin API version and the capabilities the plugin uses, and no firmware, so that Plugin Hub offers the plugin on any firmware that has them.

#### Scenario: Oldest supported firmware
- **WHEN** a reader with CrossPoint 2.0.0 opens Plugin Hub
- **THEN** the Hub offers Litres

### Requirement: Release ZIP
Each GitHub release SHALL carry `litres-<version>.crosspoint-plugin.zip`, which holds the plugin's folder as the release's tag has it and nothing else, for users who copy the plugin by hand.

#### Scenario: Installing by hand
- **WHEN** a user unpacks the release's ZIP
- **THEN** they get `litres.crosspoint-plugin/` with exactly the files the manifest lists

### Requirement: Release gate
A version SHALL be published, as a GitHub release tagged `v<version>`, only after these have passed for it, each recorded in the change that releases it: the CI workflow's `checks`, `npm test` offline, `npm run simulator:check`, the contract check against production, and a sign-in on a real reader. `docs/development.md` SHALL describe each check and the steps that publish a version once they pass.

#### Scenario: Contract check
- **WHEN** the gate's contract check runs
- **THEN** it runs against production once with `--sign-in` and once for each of the six sites, and every request matches

#### Scenario: Real reader
- **WHEN** the gate's sign-in runs on a real reader, with the shipped settings
- **THEN** the QR code is scanned with a phone and the code approved on Litres, the lists show, one book downloads, and after sign-out on the card the reader asks to sign in again

#### Scenario: Documented
- **WHEN** a developer prepares a release
- **THEN** `docs/development.md` lists each check, who runs it, what it costs on the developer's Litres account, and the publishing steps after it

#### Scenario: A failing check
- **WHEN** one of the checks fails for a version
- **THEN** that version gets no tag and no GitHub release, so Plugin Hub doesn't offer it
