# Spec Delta

## MODIFIED Requirements

### Requirement: Settings file with defaults
The plugin SHALL ship a settings file in its own folder holding the API base URL, the OAuth `client_id` and the Litres site. The defaults SHALL be production's API, `https://api.litres.ru/foundation/api`, the placeholder client, and litres.ru, held as `www.litres.ru`.

#### Scenario: Fresh install
- **WHEN** the plugin is installed and nobody has changed its settings
- **THEN** the reader and the web UI send their Litres requests to `https://api.litres.ru/foundation/api` with `Client-Host: www.litres.ru`

### Requirement: Changing the API address from the web UI
On the Settings page opened as `/settings#litres-dev`, the web UI card SHALL let a developer view and change the API base URL and restore the default. Without `#litres-dev`, the card SHALL offer no way to enter an address. Changing it SHALL clear the stored session, because a session from one server is meaningless on another.

#### Scenario: Change the address
- **WHEN** a developer saves a different API base URL on the card at `/settings#litres-dev`
- **THEN** the settings file holds the new URL, the session file is cleared, and both sides show as signed out

#### Scenario: Restore the default
- **WHEN** the user restores the default API address
- **THEN** the settings file holds `https://api.litres.ru/foundation/api` again

#### Scenario: Invalid address
- **WHEN** a developer enters a value that is not an absolute `http` or `https` URL
- **THEN** the card refuses it and keeps the current setting

#### Scenario: Without the developer switch
- **WHEN** the Settings page is opened without `#litres-dev`
- **THEN** the card shows no field for the API address

#### Scenario: Switch added to an open page
- **WHEN** the Settings page is open without `#litres-dev` and the developer adds `#litres-dev` to its address
- **THEN** the card shows the field for the API address without the page being reloaded

### Requirement: Plugin updates reset the settings
Installing a new version of the plugin SHALL restore the settings file's defaults. `docs/development.md` SHALL say so, so that a developer pointing a reader at the fake API knows to set the address again after an update. Only the Litres site comes back, from the copy the card keeps outside the plugin folder.

#### Scenario: Update after changing the address
- **WHEN** the API address was changed and a new plugin version is installed
- **THEN** the plugin uses production's API again

#### Scenario: Update after choosing a site
- **WHEN** the user chose litres.com and a new plugin version is installed
- **THEN** the settings file holds `www.litres.ru` until the card is next opened, and `litres.com` from then on

### Requirement: No address the settings file lacks
The web UI card SHALL send Litres requests only to an address the settings file holds. When the card can't read the settings file, it SHALL try twice more, a second apart, and then say it couldn't read its settings, offer to try again, and leave the settings file as it is. When the settings file is missing, isn't JSON, isn't an object, or holds no valid API address, the card SHALL say so and offer to restore the default, and at `/settings#litres-dev` also to save an address.

#### Scenario: A read that fails once
- **WHEN** reading the settings file fails once and then succeeds
- **THEN** the card uses the address the file holds

#### Scenario: A read that keeps failing
- **WHEN** reading the settings file fails three times in a row
- **THEN** the card says it couldn't read its settings and offers to try again, sends no Litres request, and doesn't let the user save an address or choose a site

#### Scenario: No valid address in the file
- **WHEN** the settings file is missing, isn't JSON, isn't an object, or holds no valid API address
- **THEN** the card sends no Litres request and says the settings hold no valid address, and Restore default writes production's address to the file

## ADDED Requirements

### Requirement: Litres site setting
The web UI card SHALL offer a **Litres site** setting with six choices, in this order: litres.ru, litres.com, litres.pl, litres.az, litres.uz and litres-tr.com. Choosing one SHALL write its host to the settings file, `www.litres.ru` for litres.ru and the name shown for the others, and SHALL keep the session. A site the card doesn't offer, or none, SHALL count as litres.ru.

#### Scenario: Choices offered
- **WHEN** the card shows its settings
- **THEN** the Litres site setting offers exactly litres.ru, litres.com, litres.pl, litres.az, litres.uz and litres-tr.com, in that order, with the configured one chosen

#### Scenario: Choose a site
- **WHEN** a signed-in user chooses litres.com
- **THEN** the settings file holds `litres.com` as the site, its other values are unchanged, and the user stays signed in on both sides

#### Scenario: Site the card doesn't offer
- **WHEN** the settings file holds a site that isn't one of the six, or none
- **THEN** the card shows litres.ru as chosen and sends `Client-Host: www.litres.ru` with its requests

### Requirement: Both sides send the site
The reader SHALL send the site the settings file holds in the `Client-Host` header with every Litres API request, sign-in and sign-out included, and the web UI card SHALL send the site it shows as chosen. Neither SHALL send it with a book's file or a cover, which come from other hosts.

#### Scenario: Site chosen
- **WHEN** the user has chosen litres.com
- **THEN** the reader's list and file-link requests, sign-in and sign-out on both sides, and the card's library, details and file-link requests carry `Client-Host: litres.com`

#### Scenario: Files and covers
- **WHEN** a book's file is fetched from its link, or the browser loads a cover
- **THEN** that request carries no `Client-Host`

### Requirement: Site kept across updates
The card SHALL also keep the chosen site in `/.crosspoint/litres-site.json`, outside the plugin folder. When the card opens and that file holds one of the six sites, different from the settings file's, the card SHALL write it into the settings file, keeping the file's other values, and say that it restored the user's site, before it sends any Litres request.

#### Scenario: After a plugin update
- **WHEN** the user chose litres.com, a new plugin version is installed, and the card is opened
- **THEN** the settings file holds `litres.com` again, and the card says it restored the user's Litres site

#### Scenario: Never chosen
- **WHEN** `/.crosspoint/litres-site.json` doesn't exist, or doesn't hold one of the six sites
- **THEN** the card writes nothing and uses the site the settings file holds

#### Scenario: Kept choice can't be read
- **WHEN** reading `/.crosspoint/litres-site.json` fails three times in a row, a second apart
- **THEN** the card says it couldn't read its settings and offers to try again, and sends no Litres request

#### Scenario: Restore can't be written
- **WHEN** the device refuses to write the restored site into the settings file
- **THEN** the card says it couldn't restore the user's site, and uses the site the settings file holds, as the reader does

### Requirement: Test address shown
When the settings file holds an API address other than production's, the card SHALL show that address, say that the plugin is using a test server, and offer **Restore default**, also when the page has no `#litres-dev`.

#### Scenario: Test address in the settings
- **WHEN** the settings file holds a fake API's address and the Settings page is opened without `#litres-dev`
- **THEN** the card shows that address with **Restore default**, and no field to change it

#### Scenario: Production address
- **WHEN** the settings file holds production's address and the page is opened without `#litres-dev`
- **THEN** the card shows nothing about the API address

#### Scenario: Back to production
- **WHEN** the user presses **Restore default** next to a test address
- **THEN** the settings file holds production's address, the session file is cleared, and both sides show as signed out

### Requirement: Site explained in the README
The README SHALL describe the **Litres site** setting: the six sites, that the site decides the catalog and the language of authors' names, and so the names of downloaded files, that it is best chosen before downloading, and that after a plugin update the card restores it the next time it opens, the reader using litres.ru until then. The README SHALL leave the API address to `docs/development.md`.

#### Scenario: Reading the README
- **WHEN** a user reads the README
- **THEN** it says how to choose their Litres site, what changes with it, and what happens to the choice when the plugin is updated, and it points developers to `docs/development.md` for the API address

#### Scenario: Reading the developer docs
- **WHEN** a developer reads `docs/development.md`
- **THEN** it says how to change the API address at `/settings#litres-dev`, and that a plugin update resets the address
