## MODIFIED Requirements

### Requirement: Changing the API address from the web UI
On the web UI's Plugins page opened as `/plugins#litres-dev`, the web UI card SHALL let a developer view and change the API base URL and restore the default, the chosen site's API address. Without `#litres-dev`, the card SHALL offer no way to enter an address. Moving between production and a test address, or between two test addresses, SHALL clear the stored session, because a session from one server is meaningless on another. Moving between production's addresses SHALL keep it.

#### Scenario: Change the address
- **WHEN** a developer saves a different API base URL on the card at `/plugins#litres-dev`
- **THEN** the settings file holds the new URL, the session file is cleared, and both sides show as signed out

#### Scenario: Restore the default
- **WHEN** the user restores the default API address
- **THEN** the settings file holds the chosen site's API address, `https://api.litres.ru/foundation/api` for litres.ru

#### Scenario: Invalid address
- **WHEN** a developer enters a value that is not an absolute `http` or `https` URL
- **THEN** the card refuses it and keeps the current setting

#### Scenario: Between production's addresses
- **WHEN** a developer saves `https://api.litres.com/foundation/api` while the settings file holds `https://api.litres.ru/foundation/api`
- **THEN** the settings file holds the new address, and the session file is unchanged

#### Scenario: Without the developer switch
- **WHEN** the Plugins page is opened without `#litres-dev`
- **THEN** the card shows no field for the API address

#### Scenario: Switch added to an open page
- **WHEN** the Plugins page is open without `#litres-dev` and the developer adds `#litres-dev` to its address
- **THEN** the card shows the field for the API address without the page being reloaded

### Requirement: No address the settings file lacks
The web UI card SHALL send Litres requests only to an address the settings file holds. When the card can't read the settings file, it SHALL try twice more, a second apart, and then say it couldn't read its settings, offer to try again, and leave the settings file as it is. When the settings file is missing, isn't JSON, isn't an object, or holds no valid API address, the card SHALL say so and offer to restore the default, and at `/plugins#litres-dev` also to save an address.

#### Scenario: A read that fails once
- **WHEN** reading the settings file fails once and then succeeds
- **THEN** the card uses the address the file holds

#### Scenario: A read that keeps failing
- **WHEN** reading the settings file fails three times in a row
- **THEN** the card says it couldn't read its settings and offers to try again, sends no Litres request, and doesn't let the user save an address or choose a site

#### Scenario: No valid address in the file
- **WHEN** the settings file is missing, isn't JSON, isn't an object, or holds no valid API address
- **THEN** the card sends no Litres request and says the settings hold no valid address, and Restore default writes the chosen site's API address to the file

### Requirement: Test address shown
When the settings file holds an API address other than production's six, the card SHALL show that address, say that the plugin is using a test server, and offer **Restore default**, which goes back to the chosen site's API address, also when the page has no `#litres-dev`.

#### Scenario: Test address in the settings
- **WHEN** the settings file holds a fake API's address and the Plugins page is opened without `#litres-dev`
- **THEN** the card shows that address with **Restore default**, and no field to change it

#### Scenario: Production address
- **WHEN** the settings file holds one of production's addresses and the page is opened without `#litres-dev`
- **THEN** the card shows nothing about the API address

#### Scenario: Back to production
- **WHEN** the user presses **Restore default** next to a test address
- **THEN** the settings file holds the chosen site's API address, the session file is cleared, and both sides show as signed out

### Requirement: Site explained in the README
The README SHALL describe the **Litres site** setting: the six sites, that the plugin talks to the chosen site's own API address, that the site decides the catalog and the language of authors' names, and so the names of downloaded files, that it is best chosen before downloading, and that after a plugin update the card restores it the next time it opens, the reader using litres.ru until then. Changing the API address SHALL be left to `docs/development.md`.

#### Scenario: Reading the README
- **WHEN** a user reads the README
- **THEN** it says how to choose their Litres site, which API address the plugin then talks to, what changes with the site, and what happens to the choice when the plugin is updated, and it points developers to `docs/development.md` for changing the API address

#### Scenario: Reading the developer docs
- **WHEN** a developer reads `docs/development.md`
- **THEN** it lists the six sites' API addresses, says how to change the API address at `/plugins#litres-dev`, and says that a plugin update resets the address
