# Proposal

## Why

Litres' main site is in Russian, and the plugin has a Russian guide, but its card in the CrossPoint web UI speaks only English. So the Russian guide has to name every button in English, with a translation in brackets. The card runs in the user's browser, which knows the languages its user reads, so it can answer in the right one by itself.

## What Changes

- The card shows its text in Russian or in English, whichever the browser prefers, and in English when the browser prefers neither. There is nothing to set.
- All 103 texts of the card get a Russian version: headings, buttons, hints, shelves, sort orders, messages and errors. The design lists each with its translation, for the developer to read before the change is built.
- In Russian, counts take the right form of the noun («1 книга», «3 книги», «12 книг»), and sizes and percents are written the Russian way («1,5 МБ», «43 %»).
- An error says in the card's language what failed, and keeps the HTTP status and the device's own English text, so a user can still look them up or report them.
- Tests fail when a text has no translation, loses a value or a plural form, or is written into the card past the table of texts.
- The Russian guide names the card's buttons in Russian. The reader's lists keep their English names, and the guide says which shelf each one matches. The check that holds the two guides together follows.
- `npm run simulator:check` sets its browser to English, whatever the computer's language, and gets a step that opens the card in Russian.
- The card and the guides no longer say how long a session lasts on Litres. When sign-out can't reach Litres, the card says only "Signed out on this reader.", and both guides lose the section "How long you stay signed in" (design §10).
- The card's three messages about a session it can't read, save or remove get shorter, and no longer mention the SD card. "Removing" in both guides no longer says where the session stays (design §10).
- The card fits a phone's screen: its two text fields made it wider than that, in 0.14.0 too (design §11).
- Both guides say how to install and update the plugin by hand, without Plugin Hub (design §12).
- The plugin goes to 1.0.0, the first public release.

The rest of the card's English text stays as it is in 0.14.0.

## Not in this change

- CrossPoint's own web pages, which are in English in the firmware. The Russian card stands on an English page.
- The names of the reader's lists. `device.json` gives each list one title, and the reader shows it as written, in every language.
- Other languages. The developer chose English and Russian for the guides, expecting users of Litres' other sites to manage with English. This change assumes the same for the card.
- A language setting on the card (design §1).

## Capabilities

### New Capabilities

- `card-language`: which language the card speaks, what stays as it is, how numbers and errors read, and what catches a missing translation.

### Modified Capabilities

- `plugin-distribution`: the Russian guide names the card's text in Russian, and neither guide says how long a session lasts. The capability comes with `prepare-release`, which has to be archived first.
- `sign-in`: what the card says when sign-out can't reach Litres, and when it can't read the session. `prepare-release` modifies the first of these requirements too, and is archived first.
- `simulator-check`: the check sets its browser's language, and opens the card once in Russian.

`web-library`, `sign-in` and `plugin-settings` name the card's text in English, and keep doing so: `card-language` says what those names mean for the Russian card.

## Impact

- Changes `litres.crosspoint-plugin/plugin.js`, both READMEs and `manifest.json`; `test/harness/sandbox.mjs`, `test/readme.test.mjs`, `test/manifest.test.mjs`, `test/litres-plugin.test.mjs` and a new `test/card-language.test.mjs`; `dev/simulator/browser.mjs` and `check.mjs`; and `docs/development.md`.
- `plugin.js` grows from 58 KB to about 70 KB. The firmware sets no limit on it, and Plugin Hub's is 8 MB a file. The plugin gets no new file.
- Nothing new is sent to Litres or asked of the reader, and nothing new is stored on the SD card.
- A user whose browser prefers Russian sees the card in Russian without having asked for it. No earlier version was published, so nobody's card changes language.
- The open changes that add text to the card, such as `show-litres-position`, `explain-download-again` and `support-protected-books`, need both languages once this lands.

## Roadmap position

Comes after `prepare-release` (#37), which moves the plugin's folder and adds the Russian guide. Proposed by the developer on 2026-12-22, for the first public release.
