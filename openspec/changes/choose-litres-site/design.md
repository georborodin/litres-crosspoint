# Design

## Context

What production does, seen on 2026-10-12 with requests sent without a session:

- **The site.** Litres picks the site from the `Client-Host` request header. With `Client-Host: litres.com` a book's prices come in USD and its author's name in English. With `litres.pl` they come in PLN, with the name in Polish. Without the header, or with a host Litres doesn't have, such as `www.litres.com`, it answers as litres.ru. A host written with its scheme, `https://litres.com`, counts as the host. Titles are the same on every site. A book can be missing from one site's catalog: one answered 404 with `Client-Host: litres-tr.com` and 200 without.
- **The API's host names.** Every `api.litres.<tld>` name answers exactly as `api.litres.ru` does, and without the header they all answer as litres.ru. `api.litres.de` doesn't resolve.
- **The sites.** `GET /foundation/api/domains` lists the sites as domains with their hosts, with no session needed. The hosts the plugin offers appear there as `www.litres.ru`, `litres.com`, `litres.pl`, `litres.az`, `litres.uz` and `litres-tr.com`. The websites of litres.es, litres.ee and litres.eu redirect to litres.com, and litres.de doesn't answer.
- **Public API.** Production's CORS preflight lists `Client-Host` among the headers it allows.
- **The six API hosts compared.** For every site's `Client-Host`, each of the six sites' API hosts gave the same answer and the same response headers.
- **Covers** exist only on `cdn.litres.ru`. `cdn.litres.com` and `cdn.litres.pl` redirect there, and `api.litres.com` answers 404 for a cover path.
- **Certificates.** `api.litres.ru`'s certificate chains to GlobalSign's R46 root, and the other five hosts' to its R6 root.

What the plugin does now:

- **The reader** sends its requests from `device.json`. Recent and the other three lists share `browse.headers`, since the firmware uses the browse headers with each list's URL. The file-link request uses `download.headers`, and the file behind the link gets no headers at all. Sign-in uses `auth.request.headers` and `auth.poll.headers`.
- **The firmware's settings.** It reads one flat config file, `config.json` in the plugin folder, as `{cfg.KEY}` values in URLs, bodies and headers. A key the file lacks goes out as the literal `{cfg.KEY}`, and the `device.json` checker reports it. `device.json` is 1,846 bytes, against the reader's 8 KB limit.
- **The card's requests.** `litres/plugin.js` reaches Litres in two ways:
  - with `api.relay` for the session check, sign-in, sign-out and file links;
  - with `api.fetchToSd` and the session header for list pages, details and grouped files.

  It saves a book's file with `api.fetchToSd` and no headers. The browser loads covers itself.
- **Updates.** The Plugin Store installs every file listed in the plugin's catalog entry again on update, `config.json` included. `/.crosspoint/litres-session.json` sits outside the plugin folder and survives updates. The firmware rewrites it when the reader signs in, and the card empties it on sign-out.
- **Editing files on a real reader.** The web UI's Files page refuses to upload over a file that already exists. Neither the Settings page nor the plugin host reads the URL's hash.
- **TLS on the reader.** At the pin, plugin requests, downloads and the web server's fetch skip certificate checks (`setInsecure()` in `PluginHttp.cpp`, `HttpDownloader.cpp` and `CrossPointWebServer.cpp`). So today the reader accepts either root.

## Goals / Non-Goals

**Goals:**
- One site per reader, the same on the reader and on the card, from one setting.
- The choice survives plugin updates without a firmware change.
- End users never see an API address editor. Developers can still set the address in one step, on a real reader too.

**Non-Goals:**
- Working out the user's site from the account, the country or the network.
- Renaming books already on the reader after a switch, or matching them by Litres id. The id matching is `add-book-sidecar`'s.
- Keeping the site on the reader between an update and the card's next visit. That needs the firmware or the Plugin Store to keep a file in the plugin folder.
- Showing prices or anything else that depends on the site, beyond what the plugin shows today.

## Decisions

### 1. The site travels in both the API address and `Client-Host`

Each site has its own API address, `https://api.<site>/foundation/api`, with `api.litres.ru` for litres.ru (§2). The plugin sends every request there, with the site in `Client-Host`.

Production decides by the header alone today and answers the same on every address. A client of a site would send both anyway, so sending both means the plugin doesn't depend on which of the two Litres reads, now or later.

Alternatives considered:
- A. The header alone, always to `api.litres.ru`. One production address and simpler rules, but it bets that the address never matters.
- B. The address alone. Production ignores it today, so every site would answer as litres.ru.

### 2. Six sites, stored as Litres' own host names

`plugin.js` gets a `SITES` list of `[host, label, api]` entries, in the order the card shows them:
- `['www.litres.ru', 'litres.ru', 'https://api.litres.ru/foundation/api']`
- `['litres.com', 'litres.com', 'https://api.litres.com/foundation/api']`
- `['litres.pl', 'litres.pl', 'https://api.litres.pl/foundation/api']`
- `['litres.az', 'litres.az', 'https://api.litres.az/foundation/api']`
- `['litres.uz', 'litres.uz', 'https://api.litres.uz/foundation/api']`
- `['litres-tr.com', 'litres-tr.com', 'https://api.litres-tr.com/foundation/api']`

The stored value is the host exactly as production's `/domains` gives it. The label is the name people see in their browser. The six API addresses are production's, and the card counts any other address as a test address.

A value the card doesn't offer counts as litres.ru on the card, and that's how Litres treats such a value anyway. The contract check keeps a copy of the list (`dev/contract-check/registry.mjs`), and a test holds the two equal, as for `COVER_HOSTS`.

The other sites aren't offered. litres.es, litres.ee and litres.eu redirect to litres.com. Neither litres.de nor `api.litres.de` answers. litres.ua was left out by choice.

Alternatives considered:
- A. Read `/domains` when the card loads. It lists the sites that redirect or don't answer, gives no labels, and the reader can't use it.
- B. A free-text host. A typo would silently mean litres.ru.

### 3. The reader: `{cfg.site}` in every Litres request

- `device.json` gets `"Client-Host": "{cfg.site}"` in four places:
  - `browse.headers`, which also covers the lists and the search a later change may add;
  - `download.headers`;
  - `auth.request.headers`;
  - `auth.poll.headers`.
- `config.json` gets `"site": "www.litres.ru"`.
- The card writes `api` and `site` together, because the reader can't work out one from the other.
- The file behind a link still gets no headers.
- `device.json` grows by about 140 bytes.

The plugin ships `config.json` with the key, and the card writes all of the file's keys when it saves, so the key is never missing. A test of the shipped files guards this through the `device.json` checker's placeholder report.

### 4. The card: the header, and covers for every address

A function `litresHeaders(extra)` returns `extra` with `Client-Host` set to the card's site. Every `api.relay` to Litres and `fetchPayload`'s `api.fetchToSd` use it.

The book's file transfer, `api.fetchToSd(link, ..., {})`, stays without it, and covers are `<img>` elements. A test goes over the fake's request log after a full session (sign-in, library, details, send, sign-out). Every request except files and covers must carry the header, so a call site added later can't miss it.

`COVER_HOSTS` maps all six API origins to `https://cdn.litres.ru`. Covers exist only there: the other sites' cover hosts redirect to it, and the API addresses serve none. A test address still serves its own covers. The contract check's copy follows, and the existing test holds the two equal.

### 5. The kept choice and how the card restores it

**The file.** The choice is kept in `/.crosspoint/litres-site.json` as `{"site": "<host>"}`, outside the plugin folder so updates leave it alone. It isn't kept in the session file, because the firmware rewrites that file on sign-in and the card empties it on sign-out.

**When the card starts:**
1. Read `config.json` as now.
2. Read the kept file with the same three tries, a second apart.
   - A missing file, a body that isn't JSON, or a host the card doesn't offer all mean no choice is kept.
   - A read that fails three times shows "Could not read the plugin's settings from the SD card." with **Try again**, and the card sends nothing to Litres.
3. If the address is valid and the kept site differs from `config.json`'s, write `config.json` with the kept site, keeping its other keys. While the file holds one of production's addresses, the site's own address goes in too, and a test address stays. The card then says: "Restored your Litres site, litres.com, after a plugin update set it back to litres.ru."
   - If that write fails, the card says so and uses `config.json`'s site and address, as the reader does. Both sides then agree on the site and on the names of downloaded files.
4. Show the account as now.

With no valid address, the card skips step 3 and uses the kept site in memory. **Restore default** then writes it to `config.json` together with that site's API address.

**When the user chooses a site:** the card writes the kept file first, then `config.json`. While the file holds one of production's addresses, the site's own address goes into `config.json` too.
- The order makes the user's latest choice win. A choice saved only in `config.json` would be undone at the next visit, because the card treats the kept file as the master. A choice saved only in the kept file is copied into `config.json` at the next visit.
- If the first write fails, nothing has changed, and the card says so.
- If the second write fails, the card says so, and the next visit applies the choice with the "Restored" message.

**Alternative considered:** restore only when `config.json` holds the default site. That would also respect a developer's hand edit. But it adds a case, and it would keep a stale site whenever someone edits the file by hand. The kept file being the master matches the order of the writes. `docs/development.md` tells developers to change the site on the card.

### 6. Switching sites

A change of the `<select id="litres-site">`:
1. Does nothing if the chosen site is the current one.
2. Otherwise saves the choice as in §5.
3. Drops the loaded library with `dropLibrary()`. This bumps `libraryRun`, as sign-out does, so sends that haven't started stop and late answers are ignored.
4. Offers **Show my books** again when a session is confirmed.
5. Shows the warning under the setting: "Books already on the reader keep the names they got on litres.ru, so this page won't mark them as on the reader, and sending one again makes a second copy and uses another download."

The session is kept and not checked again, although the address changes on production. All six addresses lead to the same Litres, so a switch between them isn't a new server (§7), and the session doesn't depend on the site. Task 6.3 confirms this in production, for every site.

### 7. The developer switch

The card shows the API address editor only while `location.hash === '#litres-dev'`. The editor is today's field with **Save** and **Restore default**. A `hashchange` listener shows or hides it without reloading the page.

Without the switch:
- An address other than production's six shows as "This plugin is using a test server at `<address>`, not Litres." with **Restore default**.
- Production's addresses show nothing.
- The no-address state says to press **Restore default**, and mentions saving an address only under the switch.

**Restore default**, in the editor and in the notice, writes the chosen site's API address. Saving an address clears the session only when it moves between production and a test address, or between two test addresses. A move between production's addresses keeps it.

A hash needs no state and no request, and nothing else on the Settings page uses it.

Alternatives considered:
- A. Tap the heading five times. Hard to script, and hard to explain in the docs.
- B. A `developer` key in `config.json`. On a real reader the file can't be edited from the Files page, as Context says.
- C. No editor at all. Same problem as B.

### 8. The fake

- **The site of a request.** The fake reads it from `client-host`, removes an `http://` or `https://` prefix, and falls back to `www.litres.ru` for a missing or unknown host, as production does. It knows the six sites.
- **Author names for litres.pl.** The fake keeps a table of Polish names for the seeded authors: Lew Tołstoj, Fiodor Dostojewski, Aleksander Puszkin, Mikołaj Gogol, Michaił Lermontow, Iwan Turgieniew, Iwan Gonczarow, Aleksander Gribojedow, Anton Czechow, Mikołaj Czernyszewski and Michaił Sałtykow-Szczedrin.
  - It applies the table to `full_name` and `full_rodit` wherever it puts a book's persons into a list or the details. Generated books reuse the seeded authors, so they follow.
  - Narrators keep their names, and so do covers, because the browser sends no header for them.
  - litres.pl rather than litres.com, because the fake's default names are already English, to suit the reader's font. Every Polish name differs from them.
- **`GET /domains`** lists the six sites' domains, each with its hosts, in production's shape: `payload.data` is a list of `{domain, subdomains}`.

### 9. The contract check

- **`domains`.** A new side-effect-free request, sent without a session and compared by shape like the others. It gets a `lists` option naming the plugin's six hosts. The runner counts how many of them production's subdomains include, and fails the request with "N of 6 of the plugin's sites listed" when that falls short. No host from the response is printed.
- **`--site <host>`.** It sets `Client-Host` on every request to both servers. It also makes production's side default to that site's API address, which `--target` still overrides. The default site is `www.litres.ru`, as the plugin sends it. A host outside the list ends the run before it reads the session file or contacts a server. Working out the target is a small function, tested without contacting production.

### 10. The simulator

- **Installing the plugin.** `installPlugin` writes the repository's `litres/config.json` with the run's `api` and `client_id` over it, so `site` and any later default come along.
- **Interactive runs** keep the kept file, as they keep the session, so restarting the simulator behaves like a plugin update. In a `--production` run, choosing a site moves the address to that site's API address, as on a real reader.
- **The scripted check:**
  - It deletes `fs_/.crosspoint/litres-site.json` before its first step, so a failed earlier run can't leak into this one.
  - It opens the card at `/settings#litres-dev`, and goes on only once the address field shows the fake's address, as it waits now.
  - "reader lists" also asserts `client-host: www.litres.ru`.
  - A new step, "web UI site", runs after "web UI send". It:
    - chooses litres.pl;
    - checks `config.json`, which keeps the fake's address, and the kept file;
    - loads the library, requiring `client-host: litres.pl` on every page request and Polish names on the rows.
  - "reader opens to the lists" then asserts `client-host: litres.pl` on Recent.
  - `--reader-only` only gains the default-site assertion.

### 11. The documents

**`litres/README.md`:**
- A section "Your Litres site", after "Signing in", per the README requirement. It names the API address the plugin then talks to.
- "Downloading books" says the author's name follows the site.
- "API address" becomes one sentence pointing developers to `docs/development.md`.

**`docs/development.md`:**
- An "API address" section. It covers:
  - the six sites' addresses;
  - `#litres-dev` and the test-address notice;
  - that choosing a site keeps a test address;
  - the reset on update;
  - that the card restores the kept site over a hand-edited `config.json`.
- "Re-checking against newer firmware" says to check whether plugin requests verify TLS certificates. If they do, the firmware's bundle needs the roots of all six API hosts, GlobalSign R46 and R6.
- "On a real reader (LAN mode)" says to set the address at `/settings#litres-dev`.
- The scripted check's step table gains "web UI site" and the new assertions.
- The contract check's section gains `domains` and `--site`.

## Risks / Trade-offs

- [Litres stops reading `Client-Host`, or retires a host] → The contract check's `domains` request fails for a retired host. A stopped header would show as Russian names again, and the README tells users what the setting should change.
- [A mistyped host falls back to litres.ru silently] → The hosts are constants, held equal between the card and the check by a test, and confirmed against production's `/domains`.
- [The reader uses litres.ru between an update and the card's next visit] → The README says so. Fixing it is outside the plugin.
- [Second copies after a switch] → The card warns, and `add-book-sidecar` brings matching by id.
- [The kept choice overrides a hand-edited `config.json`] → Documented for developers. The card is the way to change the site.
- [One more file read at card start] → The read is tried three times, like the settings read. The simulator's request race (`fix-simulator-request-race`) can hit it like any read.
- [`#litres-dev` is easy to find] → It only offers what `config.json` already allows. A user who points their reader elsewhere sees the notice and **Restore default** without the switch.
- [A site's API address stops resolving, as `api.litres.de` already has] → Task 6.3 runs the contract check for every site, each at its own address. A site whose address fails can leave `SITES`.
- [A later firmware checks TLS certificates] → The five other addresses chain to GlobalSign's R6 root, and `api.litres.ru` to R46. "Re-checking against newer firmware" in `docs/development.md` names both.
- [Sessions across sites unconfirmed in production] → Before archiving, the developer runs the contract check with their session for each of the six sites, each at its own address, and every request must match.

## Migration Plan

- **An update** installs `config.json` with `"site": "www.litres.ru"` and `api.litres.ru`'s address. No kept file exists yet, so the plugin keeps using litres.ru as before, and nothing else migrates. After later updates, the card's restore brings back both the site and its address.
- **Rolling back:** an older version ignores `site` and the kept file. The kept file stays on the card and applies again after the next upgrade.
- **Landing order:** this change and `refresh-library-after-download` both edit `plugin.js`, `check.mjs`, the README and `docs/development.md`. Whichever lands second rebases onto the other and takes the next minor version.
