# Tasks

Two tasks talk to production, both the developer's to run: 6.3 runs the contract check with the developer's session, and 6.4 signs in on the simulator with the developer's test client. Neither sends a request with side effects. 6.4's optional download is the only step that uses one of a book's downloads.

## 1. The fake answers for a site

- [x] 1.1 In `dev/fake-litres/`, give each request a site from its `client-host` header: drop an `http://` or `https://` prefix, accept the six hosts of design §2, and fall back to `www.litres.ru` for anything else. Serve `GET /domains` without a session, in production's shape: `payload.data` as a list of `{domain, subdomains}` holding the six sites' domains and hosts. Verify with tests in `test/fake-litres.test.mjs`:
  - a request without the header and one with `client-host: www.litres.com` get the same answer as one with `www.litres.ru`;
  - `client-host: https://litres.pl` counts as litres.pl;
  - `/domains` answers in the success envelope without a session, and each of the six hosts is among the subdomains;
  - every existing fake test still passes unchanged.
- [x] 1.2 Add the Polish names of the seeded authors (design §8) and give them, in `full_name` and `full_rodit`, wherever the fake puts a book's persons into the four lists and the details, when the site is litres.pl. Verify with tests in `test/fake-litres-books.test.mjs` and `test/fake-litres-details.test.mjs`:
  - for litres.pl, every text book in "my books" has its author's Polish name, which differs from the name for `www.litres.ru`, and the same title;
  - the same holds in Reading now, Finished, the archive and a book's details;
  - generated books added by a test have Polish names for litres.pl too;
  - narrators keep their names, and a cover is the same image for every site.
- [x] 1.3 Describe the fake's sites in "Fake Litres API" in `docs/development.md`: the six hosts it knows, the fallback, litres.pl's names and `/domains`. Verify that the `curl` lines added there run as written against `npm run fake`.

## 2. The reader sends the site

- [x] 2.1 Add `"site": "www.litres.ru"` to `litres/config.json`, and `"Client-Host": "{cfg.site}"` to `browse.headers`, `download.headers`, `auth.request.headers` and `auth.poll.headers` in `litres/device.json` (design §3). Verify with tests in `test/litres-device-json.test.mjs`:
  - `config.json` holds exactly `api`, `client_id` and `site`, with `site` set to `www.litres.ru`, and stays within the reader's 2 KB;
  - with the shipped files, Recent, each other list, the file-link request, and sign-in's authorize and poll requests carry `client-host: www.litres.ru`, the file request carries no `client-host`, and `reader.issues` is empty;
  - with `site` set to `litres.pl`, the same requests carry `litres.pl`, and a downloaded book's file is named with its author's Polish name, such as `/Litres/Lew Tołstoj - War and Peace.epub`;
  - `device.json` stays under the reader's 8 KB limit.
- [x] 2.2 In "Downloading books" in `litres/README.md`, say that the author's name in a file name is the one the chosen Litres site gives. Verify with a test in `test/manifest.test.mjs` that the part on downloading books says so.

## 3. The card's site setting

- [x] 3.1 In `litres/plugin.js`, add `SITES` with each site's API address (design §2), and the card's site to its settings: the file's `site` when it is one of the six, otherwise `www.litres.ru`. Add `litresHeaders(extra)`, and use it for every `api.relay` to Litres and for `fetchPayload`'s `api.fetchToSd`, but not for the book's file. Map the other five API origins to `https://cdn.litres.ru` in `COVER_HOSTS`, in `plugin.js` and in the contract check's copy in `dev/contract-check/registry.mjs`, and update the exact-table test in `test/contract-check.test.mjs` (design §4). Update the card fixtures and existing assertions in `test/litres-plugin.test.mjs` and `test/litres-library.test.mjs` for the new key. Verify with tests:
  - after sign-in, a library load, a book's details, a send and sign-out against the fake, every request in its log carries `client-host` with the configured site, except the book's file, which carries none;
  - a `config.json` with an unknown site, or none, makes the card send `www.litres.ru`;
  - a book's cover address is on `https://cdn.litres.ru` for each of the six API addresses, and on the fake for the fake's address;
  - the test holding `plugin.js`'s `COVER_HOSTS` equal to the registry's still passes;
  - every existing card test passes once updated for `site`.
- [x] 3.2 Add the **Litres site** `<select>` above the API address part of the card, with the six labels in order and the card's site chosen. On a change to another site, write `/.crosspoint/litres-site.json` and then `config.json` with the site, keeping its other keys. While `config.json` holds one of production's addresses, the site's own API address goes in too, and a test address stays. Then drop the library, offer **Show my books** again when signed in, and show the warning of design §6. Disable the setting while the settings can't be read. Verify with tests:
  - the options are the six labels in order, with the configured site chosen, and litres.ru chosen for an unknown site;
  - signed out on `https://api.litres.ru/foundation/api`, so that no request goes to Litres, choosing litres.com writes `litres.com` and `https://api.litres.com/foundation/api`, and leaves the session file as it was;
  - on the fake's address, choosing litres.pl writes the kept file before `config.json`, keeps the fake's address and `client_id`, leaves the session file and the account as they were, and shows the warning;
  - after that, the library is dropped and offered again, and loading it sends `client-host: litres.pl` and shows the authors' Polish names;
  - choosing the current site writes nothing, shows no warning and keeps the library;
  - a refused write of the kept file changes nothing and says so;
  - a refused write of `config.json` says so and leaves the kept file holding the new site;
  - with the settings file unreadable three times, the setting is disabled.
- [x] 3.3 At start, read `/.crosspoint/litres-site.json` after `config.json`, with the same tries and waits, and restore the kept site as design §5 describes, before any Litres request. Verify with tests:
  - with `config.json` at its defaults, signed out, and `litres.com` kept, `config.json` holds `litres.com` and `https://api.litres.com/foundation/api`, and the card shows the "Restored" message;
  - with the fake's address and `litres.com` kept, `config.json` holds `litres.com` and still the fake's address before the first request to the fake, and that first request carries `client-host: litres.com`;
  - a missing kept file, one that isn't JSON, or one holding a host the card doesn't offer leads to no write;
  - a kept file that fails once and then reads is restored;
  - one that fails three times shows "Could not read the plugin's settings from the SD card." with **Try again**, and sends no request to the fake;
  - a refused restore write says so, and the card sends `www.litres.ru`;
  - with `config.json` missing and `litres.com` kept, the card shows the no-address state, and **Restore default** writes `https://api.litres.com/foundation/api` with `site` `litres.com`.
- [x] 3.4 Give the card sandbox (`test/harness/sandbox.mjs`) a `location` with a settable `hash` and a way to fire `hashchange` on `window`. Then show the API address editor only while `location.hash` is `#litres-dev`. Without it, show the test-address notice with **Restore default** for an address other than production's six, and nothing for theirs. **Restore default** writes the chosen site's API address. Saving an address clears the session only when it moves between production and a test address, or between two test addresses. Word the no-address state per view (design §7). Verify with tests:
  - without the hash, the card has no address field;
  - each of production's six addresses shows nothing, and so does `https://api.litres-tr.com/foundation/api`;
  - a fake's address, and `https://api.litres.de/foundation/api`, show the notice with the address and **Restore default**;
  - **Restore default** from the notice, with litres.com chosen, writes `https://api.litres.com/foundation/api`, clears the session file and shows signed out;
  - with `#litres-dev`, saving `https://api.litres.com/foundation/api` over `https://api.litres.ru/foundation/api` keeps the session file, and saving a fake's address over production's clears it;
  - with `#litres-dev`, the existing tests for saving, restoring and refusing an address pass as before;
  - adding or removing the hash shows or hides the editor without another request to the fake or the SD card.
- [x] 3.5 Write "Your Litres site" in `litres/README.md`, after "Signing in", and replace "API address" with a pointer to `docs/development.md`. Give `docs/development.md` an "API address" section covering:
  - the six sites' addresses;
  - `#litres-dev` and the notice;
  - that choosing a site keeps a test address;
  - the reset on update;
  - the kept site winning over a hand-edited `config.json`.

  Point "On a real reader (LAN mode)" at `/settings#litres-dev`. Add to "Re-checking against newer firmware" whether plugin requests verify TLS certificates, and if they do, that the firmware needs the roots of all six API hosts (GlobalSign R46 and R6). Bump `litres/manifest.json` to the next minor version. Verify with tests in `test/manifest.test.mjs`:
  - the README's site section names the six sites and the API address the plugin talks to for a site;
  - it says the site decides the catalog and the authors' names, and so the file names;
  - it says to choose the site before downloading, and what a plugin update does to the choice;
  - the README no longer tells users to change the API address;
  - `npm test` passes, the manifest contract test included.

## 4. The contract check

- [x] 4.1 Add a copy of the six hosts to `dev/contract-check/registry.mjs`, and a `domains` request: `GET /domains`, no session, side-effect-free, with a `lists` option naming the hosts. Have the runner count how many of them production's subdomains include, and fail the request when it falls short, printing only the count (design §9). Verify with tests in `test/contract-check.test.mjs`:
  - against the fake, `domains` matches;
  - against a fake whose `/domains` lacks a host, it fails with "5 of 6", and the output holds no host from the response;
  - a test holds the registry's hosts equal to `SITES` in `litres/plugin.js`.
- [x] 4.2 Add `--site <host>`: every request to both servers carries `Client-Host` for that site, and the default is `www.litres.ru`. Production's side defaults to that site's API address, and `--target` still overrides it. A host outside the six ends the run before the session file is read (design §9). Verify with tests:
  - the target resolves to `https://api.litres.com/foundation/api` for `--site litres.com`, to the given URL when `--target` is passed too, and to `https://api.litres.ru/foundation/api` without either, all without contacting production;
  - with `--target` set to a fake, the fake's log shows the header on every request, for the default and for `--site litres.com`;
  - `--site litres.de` exits non-zero, the fake records no request, and the session file isn't read.
- [x] 4.3 Document `domains` and `--site` in "Contract check" in `docs/development.md`. Verify that the documented commands run as written against the fake.

## 5. The simulator

- [x] 5.1 Have `installPlugin` in `dev/simulator/lib.mjs` write the repository's `litres/config.json` with the run's `api` and `client_id` over it, and leave `/.crosspoint/litres-site.json` alone. Verify with tests in `test/simulator.test.mjs`:
  - the installed `config.json` equals the shipped one with `api` and `client_id` replaced, `site` included;
  - an existing kept file is unchanged after an install.
- [x] 5.2 In `dev/simulator/check.mjs`, apply design §10:
  - delete `fs_/.crosspoint/litres-site.json` before the first step;
  - open the card at `/settings#litres-dev`;
  - assert `client-host: www.litres.ru` in "reader lists";
  - add the step "web UI site" after "web UI send", which also checks that `config.json` keeps the fake's address;
  - assert `client-host: litres.pl` in "reader opens to the lists".

  Verify:
  - `npm run simulator:check` passes;
  - it fails naming "web UI site" for a plugin copy (`--plugin`) whose `plugin.js` sends no `Client-Host`, and naming "reader lists" for one whose `device.json` sends none;
  - `--reader-only` passes with `$CHROME` pointing at nothing.
  - Outcome on 2026-10-12: the check passed. A plugin copy whose `plugin.js` sends no `Client-Host` failed naming "web UI site", for the library's requests carrying none, and one whose `device.json` sends none failed naming "reader lists". `--reader-only` passed with `$CHROME` pointing at nothing. The first run found that loading the card again at `/settings#litres-dev` from the same address doesn't reload it, so the check's second load now goes through `about:blank`. How often the check passes is under task 6.2.
- [x] 5.3 Update "Running in the simulator" in `docs/development.md`:
  - the step table with "web UI site" and the new assertions;
  - that the check opens the card at `/settings#litres-dev`;
  - that interactive runs keep the chosen site, so a restart behaves like a plugin update.

  Verify the documented commands as written.

## 6. Integration

- [x] 6.1 Run `npm test` and confirm it passes offline, with `NODE_USE_ENV_PROXY=1` and every proxy set to `127.0.0.1:9`. Record the outcome here.
  - Outcome on 2026-10-12: all 391 tests passed in about 1.9 s, with `NODE_USE_ENV_PROXY=1`, every proxy set to `127.0.0.1:9`, and `NO_PROXY` covering `127.0.0.1` and `localhost` only.
- [x] 6.2 Run `npm run simulator:check` five times. Record how many runs pass, and for each failure its step and whether it was a lost request. In a passing run's "web UI site" screenshot, confirm that the rows show the authors' Polish names. Record the outcome here.
  - Outcome on 2026-10-12, firmware `26ccbe2` and simulator `1915ee0`: all 5 runs passed all ten steps, in about 1 minute 55 seconds each, and "web UI site" took about 7 s. In one run, on the first load of "web UI library", the card's script never arrived, a request the simulator's web server mishandled before any request of this change; the check loaded the page again and the step passed. No relay lost its body in these five runs.
  - Of the earlier runs while the check was being written, three lost the body of one relay to the simulator's request race: the card's session check on a first load in "web UI sign-out" and in "web UI send", and its session check right after signing in, in "web UI sign-in". The first showed that loading the card again at the same address with a hash doesn't reload it, fixed under 5.2. The reload recovered the second, and the third failed the run, in a step this change doesn't touch.
  - The fifth run's "web UI site" screenshot shows the rows with the authors' litres.pl names, such as Aleksander Puszkin, Mikołaj Gogol and Fiodor Dostojewski, and the card with litres.pl chosen, the warning under it, and the API address field.
- [x] 6.3 The developer runs `NODE_USE_ENV_PROXY=1 npm run contract-check` against production with their session, once for each of the six sites with `--site`, each at its own address. Every request must match each time, and `domains` must report 6 of 6. Matches for the five other sites show that the session works on each of them, and that every site's address answers. Record the verdicts here, without values.
  - Outcome on 2026-10-12: the developer ran the contract check against production with their session, as above, and reported it all good.
- [x] 6.4 The developer runs `LITRES_CLIENT_ID=<test client id> npm run simulator -- --production`, chooses litres.com on the card, and checks at `/settings#litres-dev` that the address became `https://api.litres.com/foundation/api`. The developer then signs in on the reader and opens Recent and Finished. The authors' names must be in English. The developer then loads the library on the card, checks that its rows agree, and says whether the Finished shelf holds the same number of books for litres.ru and litres.com. A download, to see the English name in the file name, is optional and uses one of that book's downloads. Sign out at the end. Record what was seen here, without book titles or counts.
  - Outcome on 2026-10-12: the developer chose litres.com on the card in the production simulator and reported all good. The Finished shelf held the same number of books for litres.ru and litres.com, so the README needs no note about it. The developer was reminded to sign out on the card.

## Workflow follow-up

- Open a PR for the implementation that references #24.
- Archive `choose-litres-site` after review, close #24, and tick it off in #11's "Waits on".
- On archiving, update the Purpose of `openspec/specs/plugin-settings/spec.md` to include the Litres site. Deltas can't change a Purpose.
- If 6.4 shows the Finished shelf differs between sites, add that to the README's site section in a follow-up.
