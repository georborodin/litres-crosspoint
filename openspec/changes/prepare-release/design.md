# Design

## Context

**The client.** Litres registered OAuth client `1334724024` for the plugin. Production answered on 2026-10-22, with `Client-Host: www.litres.ru` and `User-Agent: CrossPoint`:
- `GET /oauth/clients/1334724024`: 200, `{"id":1334724024,"title":"Crosspoint App","realm":null}`.
- `POST /oauth/authorize-device` with the form `client_id=1334724024`: 200, with a 36-character device code, a six-character user code, `verification_uri` `https://lit.to/connect`, `verification_uri_complete` `https://lit.to/connect?code=<user code>`, `expires_in` 900 and `interval` 5. So the client is active and has the device-code grant. The code expired unused.

A `--sign-in` run on 2026-10-22 then showed the token answer: `refresh_token` is `null`, so the client has refresh tokens off.

**How Litres treats such a client**, as of 2026-10-21:
- The device grant never checks a client secret, so a public client works as it is.
- The session (`sid`) the token answer carries is a full Litres session, valid on every site, tied to no client or device.
- The account's list of devices shows only clients that have refresh tokens on, and only while they hold a live refresh token. With refresh off, the reader is never listed.
- Removing a device from that list revokes only its refresh tokens. The reader's session stays valid.
- Litres keeps 20 sessions per account, and a new sign-in ends the least recently used ones beyond that. It also ends sessions not renewed for about a year. Only `GET /users/me` renews a session; the card sends it when it opens, and the reader never does.
- A user can't end the reader's session from their account. It ends through the plugin's sign-out, eviction, a year without renewal, or Litres support ending all of the user's sessions.

**What the plugin does now.**
- `config.json` and `DEFAULTS` in `litres/plugin.js` hold the placeholder `client_id` `"0"`. The fake registers it (`PLACEHOLDER_CLIENT_ID` in `dev/fake-litres/routes/oauth.mjs`), and about 35 test lines in 7 files use it.
- `device.json` reads the id as `{cfg.client_id}`, so the reader needs no change.
- The card says "The session may stay active on Litres until you revoke it from your Litres account" when sign-out can't reach Litres (`MAY_STAY_ACTIVE`). The README's "Signing out" tells users to revoke the device in their account. Both are untrue today.
- The README opens with "Sign-in doesn't work with Litres yet".
- `--production` in the simulator refuses to start without `--client-id` or `LITRES_CLIENT_ID`.

**Plugin Hub.** CrossPoint's installer for plugins, read on 2026-12-22 at `crosspoint-reader/crosspoint-plugin-hub` `d550060` and in the firmware at 2.1.0:
- Since 2.0.0 the reader offers to install the Hub under **Plugins**. Nothing has to be copied to the SD card by hand.
- It started as a pull request to `itsthisjustin/sd-plugins`, the older Plugin Store. The store's own plugins are in the Hub now, from repositories of their own, and the store's last new entry is from September.
- A workflow builds its catalog, with no pull request and no review. It is scheduled every four hours, and its runs on 2026-12-20 to 22 came 3 to 12 hours apart. `tools/build_catalog.py` takes a repository that:
  - is public, isn't archived, and has the topic `crosspoint-plugin`, or `crosspoint-plugin` in its name;
  - has a latest GitHub release that is neither a draft nor a pre-release, tagged `MAJOR.MINOR.PATCH` with an optional `v`;
  - at that tag, has exactly one top-level folder named `<name>.crosspoint-plugin`, whose `manifest.json` has that `name` and the tag's version.
- The entry's files come from the tag. They are the manifest's `files`, or, without one, only `manifest.json`, `device.json`, `plugin.js` and `README.md`. So `config.json` is left out unless `files` names it.
- Two repositories claiming one `name` are both left out. No plugin in its catalog of 59 was named `litres`. `ybx` (`jhdvp/ybx-crosspoint-plugin`) lists Litres books too, through its own server.
- The Hub installs to a folder named after `name`, and updates a plugin where it already is. The two ways to install differ on an update:
  - *On the reader*, the firmware downloads every file and then replaces each, `config.json` too.
  - *From the Hub's card in the web UI*, an existing `config.json` is kept.
- Removing a plugin, on the reader or on the Hub's card, deletes its folder and nothing else.
- Its publishing guide, `docs/BUILD_AND_PUBLISH_EXTENSIONS.md`, also asks for a rich description in `DETAILS.md`, an install-only ZIP on each release, plugins that name no firmware, and tests with buttons and touch before publishing. The catalog doesn't check the ZIP.

**The session file.** The firmware reads a plugin's token only from a JSON file on the SD card, as plain text, in 2.0.0, 2.1.0 and `develop` at `8be00a4`. Its own Wi-Fi, OPDS and KOReader passwords are obfuscated with a device key, and the web server refuses to serve those files. A plugin's file gets neither. On 2026-12-22, with File Transfer open in the simulator, `GET /download?path=/.crosspoint/litres-session.json` without any credentials answered with the session. The session is a full Litres session.

The firmware does keep a random secret in its flash, `deviceSecret()`, but a plugin can't protect the session with it. In all three versions it has two uses: wrapping the keys of content-protected books, and the `deviceId` that `GET /api/status?plugin=<name>` derives from it, which the web server gives to anyone who asks. The reader has no way to decrypt a token file.

**Russian on the reader.** All the built-in fonts of 2.0.0 and 2.1.0 have Cyrillic letters, and the firmware has a Russian interface. On 2026-12-22 the simulated reader showed Russian titles in a list without an SD-card font.

**Since October.** This change was written on 2026-10-22 on top of 0.7.0, and rebased on 2026-12-22 onto `main` at 0.13.0, which had moved on:
- The repository is `georborodin/litres-crosspoint`.
- The plugin needs CrossPoint 2.0.0, where the web UI shows plugins' cards on its **Plugins** page instead of Settings, and plugins can be turned off. Plugin Hub's card mounts on `settings`, as Litres' does, so it is on that page too.
- The reader offers three lists, without the archive.
- Every Litres request identifies the plugin. `--sign-in` sends its requests the way the check sends the others, so they do too.
- `plugin-versioning` numbers the versions, so this change's own "Release version" requirement is gone.
- CI checks each pull request and `main`, so its `checks` job joins the release gate.
- The firmware has an installer of its own, Plugin Hub. On 2026-12-22 the developer chose it over the Plugin Store, and dropped the `catalog.json` and the sd-plugins pull request this change had planned.

## Goals / Non-Goals

**Goals:**
- The plugin signs in with Litres out of the box, with no secret anywhere.
- Every user-facing word about ending the session is true, and the parts not yet seen in production are checked before release.
- The fake keeps answering like production, now including the token answer, which nothing has compared so far.
- The repository is a package Plugin Hub accepts as it is, and tests keep it one, so publishing a version is one GitHub release.

**Non-Goals:**
- Any change on Litres' side. This includes letting the account end the reader's session, the RFC 8628 codes (`end-sign-in-on-denial`), and single-use device codes.
- Making the fake send `code: SESSION_INVALID`, or production's exact `detail` strings. The check lists production-only keys for information.
- Renewing the session from the reader.
- Making the repository public, setting its topic, or publishing the release. These are the developer's, after this change.
- The Plugin Store of `itsthisjustin/sd-plugins`, and a catalog of our own.
- Translating the plugin's own words. The card could follow the browser's language, in a change of its own. The reader shows `device.json`'s list titles as they are written, whatever its language.
- Protecting the session file. The firmware would have to, or Litres could give the client a session that does less. The guide says when to sign out, and to use a trusted Wi-Fi network.
- Guides in more languages than English and Russian. The developer expects readers of Litres' other sites to manage with English.

## Decisions

### 1. The client id in one place

`config.json` gets `"client_id": "1334724024"` and `DEFAULTS.client_id` in `plugin.js` follows. It stays a string, because the firmware's config values are strings.

The fake reads the shipped id from `config.json` when it loads, as `PLUGIN_CLIENT_ID` in `routes/oauth.mjs`. `DEFAULT_CLIENTS` registers that id with the device-code grant, and `PLACEHOLDER_CLIENT_ID` goes. Tests import `PLUGIN_CLIENT_ID` wherever they meant "the plugin's client", so a later client change touches one file. Tests that need a refused client keep `clients: {}`. Tests that write `'7'` or `'12345'` to check that settings round-trip keep them.

Alternative considered: keep `'0'` registered in the fake beside the real id. Fixtures would then sign in with a client production refuses, and nothing would show it.

### 2. The simulator defaults to the shipped client

`--production` uses the id in the repository's `config.json` when neither `--client-id` nor `LITRES_CLIENT_ID` is given. Either still overrides it, for a test client, and goes only to the simulated SD card. Fake runs use `PLUGIN_CLIENT_ID`.

### 3. The contract check covers the client and a real sign-in

**`oauth.authorize-device`** is a new default request: the reader's device-code request with `PLUGIN_CLIENT_ID`, without a session. It is side-effect-free:
- the code isn't tied to an account until someone approves it, and expires after 15 minutes;
- a reader asks for one each time it opens signed out.

A test holds the request's body equal to `client_id=` plus the id in `config.json`. `oauth.authorize-device.unknown-client` stays.

**`--sign-in`** makes the run sign in the way the reader does:
1. It requests a code from production with the plugin's id and the run's site, and one from the fake.
2. It prints `Approve the sign-in at <verification_uri_complete> (code <user_code>) within <n> minutes.`
3. It polls production every `interval` seconds, waiting out `Retry-After` on a 429. It stops on the session, on `AccessDeniedError`, on `ExpiredTokenError`, or when `expires_in` has passed.
4. The first pending answer is compared with the fake's pending answer. Once production gives the session, the check approves the fake's code through `fake.oauth.approve`, polls the fake once, and compares the two session answers as `oauth.token`.
5. The run's requests that need a session go out with each server's new session. The session file is never read.
6. In a `finally`: `auth.logout` with each new session, then `users.me.ended-session`, `GET /users/me` with it, to both servers.

Denied, expired or a transport error fails `oauth.token` with that reason, skips every request that needs a session, and exits 1.

Shapes are compared as for any request. A `null` on one side matches, so the shapes alone hide `refresh_token`'s type. A line under `oauth.token` therefore gives the type each server sent, such as `refresh_token: production null, fake null`, which answers whether the client has refresh on without printing a token. Production's extra `error.code` on the ended session shows "only in production, for information".

The output's one exception is the line in step 2. It prints no device code, token or session id. `auth.logout` with a session stays unregistered, because it would end the session from the session file. `--sign-in` signs out only the session it created.

Alternative considered: leave the check alone and let the real-reader sign-in stand for it. The reader would show that sign-in works, but not whether the fake's token answer, sign-out with a session, or an ended session still look like production's. The fake has never been compared with those.

### 4. What the plugin says about ending the session

**The card**, when sign-out can't reach Litres: "Signed out on this reader. The session may stay active on Litres for up to a year. Litres support can end it sooner." This holds whatever the device list shows. A year bounds it, because the card's last `GET /users/me` was the session's last renewal.

**The README's "Signing out"** keeps its first paragraph. The second paragraph becomes:

> If Litres can't be reached at that moment, the plugin still forgets the session, and the card warns you that the session may stay active on Litres. Your Litres account can't end it: your account's list of devices may show the reader as an unknown device, but removing it there doesn't sign the reader out. The session ends by itself, as below, and Litres support can end it sooner by ending all of your account's sessions, which signs you out everywhere.

**A new section, "How long you stay signed in":**
- Litres keeps up to 20 sessions per account. Signing in elsewhere many times can end the reader's, the least recently used.
- Litres ends a session no one has renewed for a year. Opening the Litres card renews the reader's session; the reader's own requests don't. So open the card now and then.
- When the session has ended, the reader shows the sign-in screen at the next list, and the card offers **Sign in**.

The device-list clause is a draft. The real-reader sign-in (task 8.2) looks at the account's devices before and after, and task 8.3 replaces "may show the reader as an unknown device" with what was seen. With refresh tokens off, that is most likely "doesn't list the reader". The clause that removing it doesn't sign the reader out stays either way.

### 5. Version and package

- `manifest.json` goes to `0.14.0`, the next MINOR after `main`'s 0.13.0. This change first set `1.0.0`. On 2026-12-22 the developer decided that the first public release also gets the web UI card in Russian, which `localize-web-card` adds after this. The version check takes only the next version after `main`'s, so with 1.0.0 here that change would be 1.1.0, and the first public release has to be 1.0.0. So `localize-web-card` sets `1.0.0`, and group 8's checks run on it.
- The manifest's description stays "Download your Litres books to the reader." On 2026-12-22 the developer dropped the wording this change had added, that the plugin is unofficial: Litres has no other plugin, and this one may become its own. Nothing says that it is official either.
- `litres/` moves to `litres.crosspoint-plugin/`, the folder the Hub looks for. The developer chose this over publishing from a second repository, knowing that this one goes public with its history. The reader's folder stays `litres`, so nothing the plugin reads or writes there moves.
- The manifest gains what the Hub reads:

  ```json
  {
    "name": "litres",
    "title": "Litres",
    "mount": "settings",
    "description": "Download your Litres books to the reader.",
    "author": "georborodin",
    "version": "0.14.0",
    "compatibility": { "plugin_api_min": 1, "requires": ["catalog.lists"] },
    "files": ["manifest.json", "device.json", "plugin.js", "config.json", "README.md", "README.ru.md", "DETAILS.md"]
  }
  ```
  `compatibility` names what the plugin uses, the plugin API and its lists, and no firmware, as the publishing guide asks. CrossPoint 2.0.0 and 2.1.0 report both. The Hub hides the plugin from firmware that doesn't.
- `test/package.test.mjs` replaces `test/catalog.test.mjs`. It holds the repository to the Hub's rules: one folder, its name, the manifest's `name` and version, and `files` equal to the folder's files, `config.json` among them.
- `PLUGIN_DIR` in `dev/ci/plugin-version.mjs` and `TOP_LEVEL` in `dev/ci/tracked-paths.mjs` take the new name. `dev/simulator/lib.mjs`, `dev/fake-litres/routes/oauth.mjs` and the tests read the folder under its new name.
- **CI's version check.** It reads the base branch's version from the manifest at the new path, which `main` doesn't have until this change lands. A base without that manifest accepts any version, and the check says so. The check doesn't look at the old path: after this lands, nothing has it.

- **`DETAILS.md`** is what the Hub shows under **Details** before an install: what the plugin does, how to start, what a download costs and when to sign out, in English and then in Russian. The Hub allows 16 KB of headings, one-line list items and bold text, and drops links, so the page names the repository's address in words. It is fixed for each version, so a change to it needs a new version, unlike a change to a README.
- **A ZIP on each release**, `litres-<version>.crosspoint-plugin.zip`, holds the folder as the tag has it. `git archive` makes it from the tag's commit, so it can't hold anything else. It serves people who copy the plugin by hand; the Hub installs from the tag.

Alternatives considered for the session file:
- Encrypt it on the card. The reader reads the file itself, for its lists and downloads, and couldn't.
- Give it a name that starts with a dot, which the web server refuses to serve. The card couldn't read it either: it would need a sign-in of its own, and nothing could end the reader's session, since the reader has no sign-out. Whoever has the SD card could still read it.

  Of the 59 plugins in the Hub on 2026-12-22, two do this: Leaf (`leaf`) and Readest (`readest`). It works for them because their cards write the token once and never need it again. Readest's server also gives each reader a key of its own, which works only for that plugin and is revoked on sign-out. `ybx` keeps its token in its folder, but the token is for the plugin alone, lasts 90 days, and can be ended from the account. All three rest on a server that issues a narrower token, which Litres doesn't do today.

Alternatives considered for the package:
- A. A second public repository that holds only the plugin, so this one stays private with its history. It needs a publishing step and splits issues from the code. The developer decided against it.
- B. Keep `litres/` on `main` and tag a commit with the folder renamed. The tag then isn't on `main`, and what CI checked isn't what users get.
- C. An entry in the Hub's `whitelist.json`, which can name any address. It needs a pull request, and the Hub's contract says not to use it to avoid the folder.

### 6. Publishing (the developer's, after the gate)

`docs/development.md` gets a "Releasing" section:
1. The release gate (§8) passes at the commit that sets the version.
2. Once: make `georborodin/litres-crosspoint` public, and give it the topic `crosspoint-plugin`. Going public shows the whole history: every commit with its author's email address, the pull requests, and this directory's notes. `gitleaks` found no secrets in it on 2026-12-22.
3. Make the ZIP with `git archive`, and publish a GitHub release tagged `v<version>` on the commit on `main` with the ZIP attached, not as a draft or a pre-release.
4. Wait for the Hub's next catalog, up to half a day. Then, on a real reader, install Litres from the Hub, check the installed files against the tag, and sign in once.

Each later release repeats steps 1, 3 and 4.

A later release can't rely on a new default in `config.json`: readers updated from the Hub's card keep the old file. If the `client_id` or the API address ever changes, `plugin.js` has to write it to the installed `config.json`, as it does with the site. "Releasing" says so.

### 7. The guide in English and Russian

`README.md` stays in English, and `README.ru.md` beside it is the same guide in Russian. Each links to the other at the top, and both ship with the plugin. The repository's own `README.md` links to both.

- The Russian guide names the reader's menus as the firmware's Russian interface does, such as **Настройки → Подключения → Плагины**. The plugin's lists and card are in English, so it gives those names in English, with a translation.
- `test/readme.test.mjs` holds the two together: the same headings and lists in the same order, the same files, addresses and links, and every name from the card or the reader's lists that the English guide has. It can't tell whether a sentence was translated, so `docs/development.md` says to change both.
- The version check exempts both READMEs.

Both guides change in three more places:
- "Russian titles" goes, since the reader shows them with its own fonts.
- "Signing out" says to sign out before handing the reader or its SD card over to someone else. It doesn't say how the session is stored: the developer chose this on 2026-12-22 over a paragraph on who can read the file. Where the guides open the web UI, they say to use a Wi-Fi network you trust, since anyone else on it can open the web UI too.
- Opening Plugin Hub leads straight to its notice about community plugins, the first time only. There is no list to open first.

### 8. The release gate

The gate is listed in "Releasing", each check with who runs it and what it costs:
- The CI workflow's `checks`, green on the commit once it is on `main`.
- `npm test`, offline (with `NODE_USE_ENV_PROXY=1` and every proxy at `127.0.0.1:9`).
- `npm run simulator:check`.
- `npm run contract-check -- --sign-in`: the developer approves on their phone, and every request must match. Then one run with `--site` for each of the six sites, with the session file. Neither costs a download.
- A real reader with the release's files copied to its SD card through the web UI's Files page, since the Hub can't install before the release. A reader with a touch screen, if there is one, does it by touch too. The developer then:
  - scans the QR code and notes where `lit.to/connect` leads;
  - approves, and sees the three lists;
  - downloads one book, which uses one of its downloads;
  - opens the card and sees who is signed in;
  - looks at the account's devices;
  - signs out on the card;
  - looks at the devices again;
  - opens Litres on the reader, which must ask to sign in.

## Risks / Trade-offs

- [The client might have had refresh on] → Settled on 2026-10-22: `--sign-in` showed `refresh_token` `null`. A reader sign-in uses up none of the account's refresh tokens, and the account's list of devices gets no entry for it. The fake now sends `null` too.
- [`realm` null, as `GET /oauth/clients` reports] → With refresh off it changes nothing the plugin relies on. Only the README's draft clause touches the device list, and task 8.3 settles that clause against what 8.2 sees.
- [Litres disables the client] → Sign-in fails on both sides with "Sign-in failed", and sessions already issued keep working. The default `oauth.authorize-device` request catches it at the next contract check.
- [The repository stays private] → The Hub doesn't find it. Step 2 of publishing is a precondition, and the gate's real-reader check installs by hand.
- [The Hub changes its rules, or leaves the plugin out] → The catalog's workflow log says why it skipped a repository. The plugin can still be copied to the SD card by hand.
- [Someone else publishes a plugin named `litres` first] → The Hub leaves both out until its maintainers settle it. `name` was free on 2026-12-22; look again before the release.
- [A user removes the plugin while signed in] → `/.crosspoint/litres-session.json` stays on the SD card, and the session stays active on Litres for up to a year. The README says to sign out first.
- [Someone else reads the session file, from the SD card or over the network while File Transfer is open] → They can use the whole Litres account until the user signs out. The plugin can't prevent it. The guide and `DETAILS.md` say to sign out before handing the reader or the card over, and the guide says to use a trusted Wi-Fi network. A later contribution to CrossPoint could give plugins protected storage for secrets.
- [A user's session lapses unseen] → The README says how sessions end, and the reader asks to sign in again as it already does for a rejected session.
- [`--sign-in` prints a live user code] → It is the same code the reader shows, useful only to someone signed in to Litres within 15 minutes, and the approver's account is the one signed in. No device code or session is printed.
- [Each default contract check asks production for a device code] → One short-lived, unused code per run, as a reader opening the plugin gets.

## Migration Plan

- **An update** installs `config.json` with the new id, the same as any update. Sessions on the card survive it: they live outside the plugin folder and aren't tied to a client. Before this change no one could sign in to production with the shipped plugin, so no production users exist to migrate.
- **Rollback:** revert `config.json`, or publish a release with the next version and the old code: the Hub offers only the latest release, and the firmware only newer versions. On Litres' side, disabling the client stops new sign-ins, and sessions already issued keep working.
- **Landing order:** group 1 can merge alone. `move-library-refresh-upstream` and the other open changes also bump the minor version and edit `plugin.js`, the README and `docs/development.md`. Whichever lands later rebases. This change lands before `localize-web-card`, which sets `1.0.0`. Nothing is published in between.

## Open Questions

- Does `1334724024` have refresh on? No: task 5.3's `--sign-in` run showed `refresh_token` `null`.
- When to make the repository public: the developer's call, after this change. Whether to rewrite the history's author addresses first is too. It changes every commit's id, including the ones these documents name, so it's only worth doing before going public.
