# Spec Delta

## MODIFIED Requirements

### Requirement: User README
The plugin's `README.md` SHALL tell users how to install, update and remove the plugin with Plugin Hub, how to install and update it by hand, how to sign in, what the per-book download limit costs, how to sign out, and what their Litres account can and can't do about the reader's session. It SHALL NOT say how long a session lasts, and neither SHALL the Russian guide. It SHALL also cover the known gaps. It SHALL NOT say that sign-in doesn't work with Litres.

#### Scenario: Installing
- **WHEN** a user reads the README before installing
- **THEN** it says how to get Plugin Hub, how to install Litres from it on the reader and in the web UI, and what an update keeps and resets each way

#### Scenario: Installing by hand
- **WHEN** a user without Plugin Hub follows either guide with the ZIP of the latest release, on a computer or in the web UI
- **THEN** the plugin's files are in `/plugins/litres/` on the SD card, and the reader offers Litres under Plugins

#### Scenario: Plugin Hub after installing by hand
- **WHEN** a user who installed Litres by hand updates it from Plugin Hub on the reader
- **THEN** the Hub updates the files in `/plugins/litres/`, as both guides say, and makes no second copy

#### Scenario: Removing
- **WHEN** a user reads how to remove the plugin
- **THEN** the README says to sign out on the card first, because removing the plugin doesn't sign them out. It doesn't say where the session is kept

#### Scenario: Ending the reader's session
- **WHEN** a user reads how to sign the reader out
- **THEN** the README says to sign out on the card, that removing the reader from their Litres account doesn't sign it out, and that Litres support can end all of the account's sessions

#### Scenario: How long a session lasts
- **WHEN** a user reads either guide
- **THEN** it doesn't say how long Litres keeps the reader's session, how many sessions an account can have, or what renews one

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
The plugin's folder SHALL hold its user guide in English, `README.md`, and in Russian, `README.ru.md`, each linking to the other. The two SHALL have the same sections and lists in the same order, and the same files, addresses and links. The Russian guide SHALL name the reader's menus as CrossPoint's Russian interface does, the card's text as the card shows it in Russian, and the reader's lists as they appear, in English. The repository's `README.md` SHALL link to both.

#### Scenario: Reading in Russian
- **WHEN** a user whose reader is set to Russian follows `README.ru.md` to install Litres
- **THEN** each menu entry it names is on the reader's screen under that name

#### Scenario: One guide changed alone
- **WHEN** a section, a list item, a link or a name from the card is added to one guide and not to the other
- **THEN** the tests fail

#### Scenario: Names from the card
- **WHEN** a user whose browser prefers Russian follows `README.ru.md` on the card
- **THEN** each button, shelf and message it names is on the card under that name

#### Scenario: English name left in the Russian guide
- **WHEN** the Russian guide names a button of the card in English, or by other words than the card's Russian ones
- **THEN** the tests fail and name the button
