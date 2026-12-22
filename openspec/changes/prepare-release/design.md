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
- `litres/config.json` and `DEFAULTS` in `litres/plugin.js` hold the placeholder `client_id` `"0"`. The fake registers it (`PLACEHOLDER_CLIENT_ID` in `dev/fake-litres/routes/oauth.mjs`), and about 35 test lines in 7 files use it.
- `device.json` reads the id as `{cfg.client_id}`, so the reader needs no change.
- The card says "The session may stay active on Litres until you revoke it from your Litres account" when sign-out can't reach Litres (`MAY_STAY_ACTIVE`). The README's "Signing out" tells users to revoke the device in their account. Both are untrue today.
- The README opens with "Sign-in doesn't work with Litres yet".
- `--production` in the simulator refuses to start without `--client-id` or `LITRES_CLIENT_ID`.

**The Plugin Store.** `itsthisjustin/sd-plugins`, read at `389a89f`, is the store:
- Its `catalog.json` lists entries `{name, title, description, author, version, base, files}`. `CATALOG.md` specifies the format.
- The store installs each file from `base + file` into `/.crosspoint/plugins/<name>/`, overwriting.
- It offers an update when the catalog's version is newer than the installed `manifest.json`'s.
- `base` may be any `http(s)` address. `monthwallpaper` already points at another repository.
- Users can add catalogs of their own as more stores.
- `georborodin/litres-crosspoint` is private, so its raw files answer 404 to anonymous requests and can't be fetched yet.

**Since October.** This change was written on 2026-10-22 on top of 0.7.0, and rebased on 2026-12-22 onto `main` at 0.13.0, which had moved on:
- The repository is `georborodin/litres-crosspoint`.
- The plugin needs CrossPoint 2.0.0, where the web UI shows plugins' cards on its **Plugins** page instead of Settings, and plugins can be turned off. The Plugin Store's card mounts on `settings`, as Litres' does, so it is on that page too.
- The reader offers three lists, without the archive.
- Every Litres request identifies the plugin. `--sign-in` sends its requests the way the check sends the others, so they do too.
- `plugin-versioning` numbers the versions, so this change's own "Release version" requirement is gone.
- CI checks each pull request and `main`, so its `checks` job joins the release gate, and `catalog.json` joins the tracked paths.
- The firmware has an installer of its own, the Plugin Hub (Open Questions).

## Goals / Non-Goals

**Goals:**
- The plugin signs in with Litres out of the box, with no secret anywhere.
- Every user-facing word about ending the session is true, and the parts not yet seen in production are checked before release.
- The fake keeps answering like production, now including the token answer, which nothing has compared so far.
- One file holds the plugin's catalog entry, kept equal to the manifest by tests, so publishing is a tag and a catalog change.

**Non-Goals:**
- Any change on Litres' side. This includes letting the account end the reader's session, the RFC 8628 codes (`end-sign-in-on-denial`), and single-use device codes.
- Making the fake send `code: SESSION_INVALID`, or production's exact `detail` strings. The check lists production-only keys for information.
- Renewing the session from the reader.
- Opening the sd-plugins pull request, making the repository public, or pushing a tag. These are the developer's, after this change.

## Decisions

### 1. The client id in one place

`litres/config.json` gets `"client_id": "1334724024"` and `DEFAULTS.client_id` in `plugin.js` follows. It stays a string, because the firmware's config values are strings.

The fake reads the shipped id from `litres/config.json` when it loads, as `PLUGIN_CLIENT_ID` in `routes/oauth.mjs`. `DEFAULT_CLIENTS` registers that id with the device-code grant, and `PLACEHOLDER_CLIENT_ID` goes. Tests import `PLUGIN_CLIENT_ID` wherever they meant "the plugin's client", so a later client change touches one file. Tests that need a refused client keep `clients: {}`. Tests that write `'7'` or `'12345'` to check that settings round-trip keep them.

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

The device-list clause is a draft. The real-reader sign-in (task 7.2) looks at the account's devices before and after, and task 7.3 replaces "may show the reader as an unknown device" with what was seen. With refresh tokens off, that is most likely "doesn't list the reader". The clause that removing it doesn't sign the reader out stays either way.

### 5. Version and catalog

- `litres/manifest.json` goes to `1.0.0` in the release group. Group 1 takes the next minor version, as every change does, so the client swap can ship alone.
- The manifest's description becomes "Unofficial: download your Litres books to the reader." The README already opens with "An unofficial plugin… It isn't an official Litres product."
- `catalog.json` at the repository root is a complete catalog, `{"name": "Litres plugin (unofficial)", "plugins": [entry]}`, so users can add it as a store before sd-plugins lists the entry. The entry:

  ```json
  {
    "name": "litres",
    "title": "Litres",
    "description": "Unofficial: download your Litres books to the reader.",
    "author": "georborodin",
    "version": "1.0.0",
    "base": "https://raw.githubusercontent.com/georborodin/litres-crosspoint/refs/tags/v1.0.0/litres/",
    "files": ["manifest.json", "device.json", "plugin.js", "config.json", "README.md"]
  }
  ```
- `test/catalog.test.mjs` holds the entry to the manifest (title, description, author, version), `files` to the files in `litres/`, `base` to the tag of the version, and `name` to `CATALOG.md`'s rules.

`base` points at a tag, not `main`. Work in progress on `main` never reaches users, and the store's update check compares the catalog's version with the manifest at that same tag.

Alternatives considered:
- A. `base` on `main`, as `monthwallpaper` does. Users would get whatever `main` holds when they install, under a version that may not match.
- B. Copy the files into sd-plugins. That makes two copies, and every release needs a pull request with the plugin's code.

### 6. Publishing (the developer's, after the gate)

`docs/development.md` gets a "Releasing" section:
1. The release gate (§7) passes at the commit that sets the version.
2. Once: make `georborodin/litres-crosspoint` public, so the raw URLs answer.
3. Tag `v<version>` and push the tag.
4. On a real reader, add `https://raw.githubusercontent.com/georborodin/litres-crosspoint/main/catalog.json` as a store and install Litres. Then check the installed files against the tag and sign in once.
5. Add the entry to sd-plugins' `catalog.json`, in alphabetical order, run its `npm test`, and open the pull request. For 1.0.0 this step is held until the developer decides.

Each later release repeats steps 1 and 3 to 5, with a version bump in `catalog.json`.

### 7. The release gate

The gate is listed in "Releasing", each check with who runs it and what it costs:
- The CI workflow's `checks`, green on the commit once it is on `main`.
- `npm test`, offline (with `NODE_USE_ENV_PROXY=1` and every proxy at `127.0.0.1:9`).
- `npm run simulator:check`.
- `npm run contract-check -- --sign-in`: the developer approves on their phone, and every request must match. Then one run with `--site` for each of the six sites, with the session file. Neither costs a download.
- A real reader with the release's files copied to its SD card through the web UI's Files page, since the store can't install before the tag. The developer then:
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
- [`realm` null, as `GET /oauth/clients` reports] → With refresh off it changes nothing the plugin relies on. Only the README's draft clause touches the device list, and task 7.3 settles that clause against what 7.2 sees.
- [The client's title, "Crosspoint App", doesn't say unofficial] → Only `GET /oauth/clients` shows it today: the approval page can't name the app. Ask Litres to rename it "CrossPoint e-reader (unofficial plugin)". Release doesn't wait on it.
- [Litres disables the client] → Sign-in fails on both sides with "Sign-in failed", and sessions already issued keep working. The default `oauth.authorize-device` request catches it at the next contract check.
- [The repository stays private] → `catalog.json`'s URLs answer 404, and nothing can be installed from the store. Step 2 of publishing is a precondition, and the gate's real-reader check installs by hand.
- [A user's session lapses unseen] → The README says how sessions end, and the reader asks to sign in again as it already does for a rejected session.
- [`--sign-in` prints a live user code] → It is the same code the reader shows, useful only to someone signed in to Litres within 15 minutes, and the approver's account is the one signed in. No device code or session is printed.
- [Each default contract check asks production for a device code] → One short-lived, unused code per run, as a reader opening the plugin gets.

## Migration Plan

- **An update** installs `config.json` with the new id, the same as any update. Sessions on the card survive it: they live outside the plugin folder and aren't tied to a client. Before this change no one could sign in to production with the shipped plugin, so no production users exist to migrate.
- **Rollback:** revert `config.json`, or point `catalog.json` back at the previous tag. On Litres' side, disabling the client stops new sign-ins, and sessions already issued keep working.
- **Landing order:** group 1 can merge alone. `move-library-refresh-upstream` and the other open changes also bump the minor version and edit `plugin.js`, the README and `docs/development.md`. Whichever lands later rebases. The release group lands last and sets `1.0.0`.

## Open Questions

- Does `1334724024` have refresh on? No: task 5.3's `--sign-in` run showed `refresh_token` `null`.
- Will Litres rename the client? That is a request to Litres, and it doesn't block the release. With refresh off, `realm` changes nothing the plugin relies on.
- Should Litres also be in CrossPoint's **Plugin Hub**, and before 1.0.0? Since 2.0.0 the reader offers to install the Hub under **Plugins**, so it is the first store a user meets, while the Plugin Store has to be put on the SD card by hand. As its documentation stood on 2026-12-22, the Hub finds plugins by itself, with no pull request:
  - a public GitHub repository with the topic `crosspoint-plugin`;
  - one top-level folder named `<name>.crosspoint-plugin/` that holds the plugin, with `name` in its manifest;
  - a GitHub release whose tag is the manifest's version.

  The release and tag fit this plan. The folder doesn't: it means renaming `litres/`, or publishing from a second repository. It is the developer's decision, and nothing here depends on it.
- When to make the repository public, and when to open the sd-plugins pull request: the developer's call, after this change.
