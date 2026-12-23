# Tasks

Tasks 1.1 and 7.1 are the developer's. No task needs production, except that 7.1 uses one download of one book.

## 1. The Russian text

- [x] 1.1 The developer reads the Russian column of design "The card's text" and corrects it there. Verify that every row has been read, and record it here with the date.
  - 2026-12-23: the developer had the texts to read in #38, had four about the session shortened (design §10), and merged it with the rest as they are. That also settled following the browser's language.

## 2. The card

- [x] 2.1 Give `loadPlugin()` in `test/harness/sandbox.mjs` a `languages` option, which the sandbox's `navigator.languages` holds, `['en-US']` by default (design §6). Describe it under "Testing plugin.js" in `docs/development.md`. Verify with a test in `test/harness.test.mjs` that a plugin sees the languages a test gives and the default without them, and that `npm test` passes.
- [x] 2.2 In `plugin.js`, move every text into `STRINGS.en` and read it through `t()`, with whole sentences in place of joined pieces (design §2). In `test/manifest.test.mjs`, check the English guide against `STRINGS.en`. Verify:
  - `test/litres-plugin.test.mjs` and `test/litres-library.test.mjs` pass unchanged, but for the messages of 2.5;
  - a name, a title and an address with `<`, `&`, `{n}` and `$&` in them show as they are, in every message that takes one;
  - a signed-in user without a name gets "Signed in as your Litres account."
  - Only the checks of 2.5's messages changed in `test/litres-plugin.test.mjs`, and nothing in `test/litres-library.test.mjs`. The values are tested in both languages in `test/card-language.test.mjs`.
- [x] 2.3 Add `STRINGS.ru` from the table of 1.1, the choice of language, the plural forms, the sizes and `lang` (design §1, §3 to §5). Verify with tests in a new `test/card-language.test.mjs`:
  - the card's language for each scenario of the spec's "Language from the browser", and for an empty list, with the same requests as before;
  - counts of 0, 1, 3, 12, 21 and 141 books, and a search's count, in Russian;
  - sizes of 1 byte, 300 KB and 1,572,864 bytes in both languages, the English ones as in 0.14.0;
  - the steps of the spec's "Russian card" scenario, each showing its Russian text, with titles and authors as the fake gives them;
  - a failed sign-in with HTTP 500, and a site the device refuses to save, each with its technical part, and no title or detail from the fake's errors;
  - the same steps in both languages send the fake the same requests, and leave the same files on the SD card;
  - the card's element has `lang` `ru` in Russian and none in English.
  - The run through the Russian card also fails on any Latin word that isn't a name, an address or a book's own.
- [x] 2.4 Add the table's checks and the scan for text outside it to `test/card-language.test.mjs` (design §6), and a section "The card's text" to `docs/development.md`: where the texts are, that each needs both languages, how values and plurals go in, and what the tests catch. Verify:
  - the shipped `plugin.js` passes;
  - a copy with a key in one language only, a dropped value, a missing plural form, markup, an untranslated Russian entry, an unused key, or a button's label written into the markup fails, naming it.
  - The checks are in `test/harness/card-text.mjs`. The scan finds 124 texts in 0.14.0's `plugin.js` and none now.
- [x] 2.5 Shorten the message for a sign-out that can't reach Litres to `signedOutHere`, and remove `MAY_STAY_ACTIVE` with its comment. Shorten `sessionUnreadable`, `signInNotSaved` and `signOutNotSaved` (design §10). In `test/litres-plugin.test.mjs` and `dev/simulator/check.mjs`, have the checks for "may stay active" look for "on this reader". Verify with tests:
  - when Litres can't be reached, and when it answers sign-out with HTTP 500, the card says "Signed out on this reader." or «Вы вышли из аккаунта на этом ридере.» and nothing more about the session, and the session file is cleared;
  - when Litres ends the session, or no longer knows it, the card says "Signed out." and not "on this reader";
  - when the session file can't be read, saved or emptied, the card shows the short message in either language, with the same buttons as in 0.14.0;
  - no entry of `STRINGS` says how long a session lasts, and none that names the session mentions the SD card.
- [x] 2.6 Give the card's two text fields the card's width, at most about the width they had (design §11). It came out of 6.4. Verify with a test in `test/card-language.test.mjs`, and by measuring the page at 375 px in the simulator.
  - 0.14.0's page was 435 px wide at 375 px with the API address on the card, and is 375 px now.

## 3. The guides

- [x] 3.1 Rewrite the card's names in `README.ru.md` in Russian, and say in both guides what the card's language follows (design §8). Update "The user guide" in `docs/development.md`. Have `test/readme.test.mjs` compare the names through the table. Verify with tests in that file:
  - the guides pass, with each name of the card in Russian and the three lists in English;
  - a Russian guide with **Show my books** left in it, one with **Скрыть** renamed, and one without **Recent** each fail, naming it;
  - both guides say what the card's language follows and how to change it, and the Russian one names the shelf for Reading now and for Finished;
  - `rg "Show my books|Send|Refresh|Sign in|Sign out|% read" litres.crosspoint-plugin/README.ru.md` finds nothing.
  - The test also looks up the texts that the guides quote, such as the question before sending again.
  - After 6.4, both guides also say that in Safari Russian has to come first, and the test looks for it.
- [x] 3.2 In both guides, remove the section "How long you stay signed in", replace the last paragraph of "Signing out", and shorten the reason in "Removing" (design §10). Verify in `test/manifest.test.mjs` that:
  - "Signing out" says that the Litres account can't end the session, that removing the reader from the list of devices doesn't sign it out, that Litres support can end all of the account's sessions, and to sign out before handing the reader over;
  - "Removing" says to sign out on the card first and that removing the plugin doesn't sign the user out, and mentions neither the session's file nor the session on Litres, in either language;
  - neither guide nor `DETAILS.md` has the section, the 20 sessions or the year, in either language, and a guide with one of them put back fails.
- [x] 3.3 Add "Installing by hand" to both guides (design §12), and name it in the repository's `README.md`. Say in "Publishing" in `docs/development.md` that every release needs the ZIP. Verify:
  - with a test in `test/manifest.test.mjs`, and with `test/readme.test.mjs`;
  - by following the guide in the simulator on CrossPoint 2.0.0 and 2.1.0 with the ZIP made by the documented command: through the web UI's File Manager, then signing in on the reader, opening the card, choosing a site and removing the plugin;
  - by updating a copy of 0.14.0 in `/plugins/litres/` from Plugin Hub on both versions.
  - Outcome on 2026-12-23: all of it worked on both versions. The files on the card equalled the ZIP's, the site was saved in `/plugins/litres/config.json`, and the Hub updated the copy to 1.0.0 in its folder, with no second one. The simulator's web server reads no multipart form without a file, which is what File Manager sends to create a folder, so the check sent those two requests urlencoded.

## 4. The simulator check

- [x] 4.1 Have `launchBrowser()` in `dev/simulator/browser.mjs` set the browser's languages, English by default, and add the step "web UI in Russian" to `dev/simulator/check.mjs` (design §7). Update "The scripted check" in `docs/development.md`: the language, the step's row, the screenshots and how long the check takes. Verify:
  - a test in `test/simulator.test.mjs` finds the languages among Chrome's arguments, by default and when given;
  - `npm run simulator:check` passes;
  - it fails naming "web UI in Russian" for a plugin copy (`--plugin`) whose card is always in English;
  - with `launchBrowser()`'s default changed to `ru-RU,ru` for one run, the first English step fails, so the flag decides the language;
  - `--reader-only` passes with `$CHROME` pointing at nothing.
  - Outcome on 2026-12-23: the check passes (6.2). With a card that is always in English it fails at "web UI in Russian", as the card says "Signed in as". With `ru-RU,ru` as the default it fails at "web UI sign-out", the first step that looks for the card's English text. `--reader-only` passes without Chrome.

## 5. The version

- [x] 5.1 Set `litres.crosspoint-plugin/manifest.json` to 1.0.0 (design §9). Verify that `npm run ci` passes, with 0.14.0 on `main`.

## 6. Integration

- [x] 6.1 Run `npm test` offline, as "The release gate" in `docs/development.md` describes. Record the outcome here.
  - Outcome on 2026-12-23: all 585 tests passed, 3.3's included.
- [x] 6.2 Run `npm run simulator:check` three times in a row. Record the outcome here.
  - Outcome on 2026-12-23, on CrossPoint 2.1.0: 3 of 3 runs passed all fifteen steps, in about two and a half minutes each. They ran at the same time, five seconds apart, on ports 18180, 18190 and 18200.
- [x] 6.3 Run `openspec validate localize-web-card --strict` and `npm run ci`. Record the outcome here.
  - Outcome on 2026-12-23: the change is valid, with the note that `prepare-release` has to be archived first, and `npm run ci` passed its three checks with OpenSpec 1.14.1.
- [x] 6.4 Run `npm run simulator` with generated books, and open the card in a browser that prefers Russian, at 375 px and at full width: signed out, the code, the library, a row that asks before sending again, one that can't be sent, details, the site's warning, and `#litres-dev`. Verify that nothing is cut off or runs out of the card. Do the same in Safari or Firefox at one width, to see its list of languages work. Record what was seen here.
  - Outcome on 2026-12-23, with 150 generated books on CrossPoint 2.1.0, in Chrome set to `ru-RU,ru`, at 375 px and at 1200 px, each state measured and its screenshot looked at:
    - The first pass found the page 435 px wide at 375 px wherever the card had one of its two text fields (2.6). After that, in all seven states at both widths, the page is as wide as the screen, and nothing is cut off or runs out of the card.
    - WebKit, Safari's engine, in a window 375 px wide with its own languages: for Russian, then English, the card is in Russian and fits. For English, then Russian, it is in English.
    - For Kazakh, then Russian, WebKit gave the page `["kk"]` alone, so the card is in English. Safari lists only the first language, and the spec, the design (§1) and both guides now say so.
- [x] 6.5 Check the package at 1.0.0 as 7.10 of `prepare-release` did: Plugin Hub's `build_entry`, installing it from the Hub in the simulator on CrossPoint 2.0.0 and 2.1.0, `markdown_details_to_html`, and `inspect_release_asset` on the ZIP. Record the outcome here.
  - Outcome on 2026-12-23, at the commit that sets 1.0.0; `build_entry` and the ZIP again after 3.3, which changed only the two guides in the package:
    - `build_entry` accepted the package as 1.0.0 with all seven files, and skipped a tag that differs from the manifest.
    - The simulated reader installed 1.0.0 from the Hub on CrossPoint 2.0.0 and 2.1.0, equal to the folder both times.
    - `markdown_details_to_html` left no Markdown in `DETAILS.md`. `inspect_release_asset` accepted the ZIP, made by the documented command, and its files equal the folder's.

## 7. On a real reader

- [ ] 7.1 The developer opens the card on a real reader from a phone that prefers Russian, signs in, loads the library and sends one book, which uses one of its downloads. Verify that the card is in Russian throughout. Record it here with the reader's firmware version. This can be the same sitting as 8.2 of `prepare-release`, and its one download.

## Workflow follow-up

- The developer runs 8.1 to 8.3 of `prepare-release` on this change's commit, then publishes 1.0.0 as "Publishing" in `docs/development.md` describes.
- Archive `prepare-release` before this change, which modifies the `plugin-distribution` spec that it creates.
