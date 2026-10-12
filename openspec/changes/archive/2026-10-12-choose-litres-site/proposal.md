# Proposal

## Why

Litres runs several sites, among them litres.ru, litres.com, litres.pl, litres.az, litres.uz and litres-tr.com. Each has its own currency and catalog, and gives authors' names in its own language when Litres has them translated. The API picks the site from the `Client-Host` request header and answers as litres.ru without it, whichever `api.litres.<tld>` name the request goes to. The plugin sends no such header. So a reader who shops on litres.com sees Russian author names on the reader, on the web UI card and in the names of downloaded files, and gets litres.ru's catalog.

The card's only setting today is the API address. It exists so developers can point the plugin at the fake API. End users have no reason to change it, and a wrong value breaks the plugin. Once they have a site setting, the address can move out of their way.

## What Changes

- The web UI card gets a **Litres site** setting with six choices: litres.ru, litres.com, litres.pl, litres.az, litres.uz and litres-tr.com. The default is litres.ru. `config.json` holds the choice as the host name Litres expects, which is `www.litres.ru` for litres.ru, together with the site's API address. Litres treats a host it doesn't know as litres.ru without any error, so the card offers only these six.
- The reader and the card send the chosen site in the `Client-Host` header with every Litres request, and send the requests to the site's own API address, such as `https://api.litres.com/foundation/api` for litres.com. Production answers by the header alone today, whichever of these addresses it gets. Using both keeps the plugin working if Litres starts telling sites apart by address too.
- A plugin update replaces `config.json`, so the card also keeps the choice in `/.crosspoint/litres-site.json`. When the two differ, the card writes the kept choice, with its API address, back into `config.json` and says it did. Until the card is opened after an update, the reader uses litres.ru.
- Choosing another site keeps the session and drops the loaded library, so the next load asks Litres for the new site. The card warns that books already on the reader keep the file names they got under the old site. The card then no longer marks them as on the reader, and sending one again makes a second copy and uses another download.
- **BREAKING** for developers: the API address leaves the card's normal view. Its editor shows only when the Settings page is opened as `/settings#litres-dev`. Without that, an address other than the six sites' API addresses shows as a notice with **Restore default**, which goes back to the chosen site's address, so nobody stays on a test server without knowing it. Choosing a site keeps a test address, and plugin updates still reset the address.
- The fake API answers for the site in `Client-Host`, with other author names for litres.pl, and lists its sites at `/domains`. The contract check confirms that production still lists the six sites at `/domains`, and can run its requests for any of them, at that site's address. The simulator tooling writes the site setting, and the scripted check opens the card through `#litres-dev`.
- The README describes the site setting. It also says that author names, and so the names of downloaded files, follow the chosen site, so the site is best chosen before downloading. The API address moves to `docs/development.md`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `plugin-settings`: a site setting that both sides send with every Litres request, to the site's own API address, and that the card keeps across plugin updates. The API address becomes a developer setting, behind `#litres-dev`, with a notice when it isn't one of the six sites' addresses.
- `web-library`: choosing another site drops the loaded library and warns about the books already on the reader, and covers come from Litres for every site's API address.
- `reader-downloads`: a downloaded book's file name uses the author's name as the chosen site gives it, and the README says so.
- `fake-litres-api`: the fake answers for the site in `Client-Host` and lists its sites at `/domains`.
- `contract-check`: the check confirms that production still lists each site the plugin offers, and sends its requests for the plugin's default site or one the developer names, at that site's address.
- `simulator-check`: simulator runs write the site setting, and the check opens the card through the developer switch and confirms that the reader's requests carry the site.

## Impact

- Changes `litres/config.json`, `litres/device.json`, `litres/plugin.js`, `litres/README.md`, `litres/manifest.json` (the next minor version), their tests, `dev/fake-litres/`, `dev/contract-check/`, `dev/simulator/` and `docs/development.md`.
- No Litres API change. Production already picks the site from `Client-Host`, answers on every site's API address, lists the header in its CORS preflight, and lists its sites at `/domains` without a session.
- The reader sends the header through `device.json`'s `{cfg.site}`, so the firmware needs no change, and `device.json` stays well under its 8 KB limit.
- Covers exist only on `cdn.litres.ru`, so the card's cover hosts map all six API addresses there.
- The reader checks no TLS certificates at the pinned firmware. If a later firmware does, it needs GlobalSign's R6 root for the five other sites' addresses, as well as R46 for `api.litres.ru`.
- After a plugin update and before the card's next visit, books downloaded on the reader get litres.ru's author names.
- The card tells which books are on the reader by file name. After a site switch it misses the books named under the old site until `add-book-sidecar` lets it match by Litres id.
- Edits the same files as `refresh-library-after-download`, so the two land one after the other.

## Roadmap position

Step 5 of 6. Depends on `add-web-library`. Needs nothing from Litres, so it can start any time. `prepare-release` (step 6) depends on it, so that readers outside Russia get their own site from the first release.
