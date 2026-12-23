# Spec Delta

## MODIFIED Requirements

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
