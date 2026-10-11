# Design

## Context

- `add-dev-tooling` left the fake API (`dev/fake-litres/`, one route module per area), the `plugin.js` harness, the `device.json` checker and the contract check. This change is the first to put real files in `litres/`.
- The reader side is `device.json`, interpreted by the firmware at the pinned commit (see `docs/development.md`). The parts that shape this design:
  - Device-code sign-in is generic. One request returns the user code, verification link, device code, interval and lifetime, each found by a configurable JSON path. Polls go out at that interval. A non-empty `token_path` value ends the poll. Only the literal error codes `expired_token` and `access_denied` stop it early. Anything else counts as pending until the lifetime runs out.
  - The firmware writes the token file holding only the token, and replaces whatever was in it.
  - `{cfg.KEY}` is substituted only for keys present in the config file. A missing key is sent literally.
  - A browse response of 401 or 403 sends the reader back to the signed-out state.
  - Paging is by `{page}`, and one row past `page_size` means "there is a next page".
- Litres, as the plugin relies on it. The contract check confirms these shapes against production (task 3.3). The exception is device-code polling and its success response, which production can't produce until Litres registers the client (`prepare-release`).
  - Device-code sign-in is `POST /oauth/authorize-device`. Polling is `POST /oauth/token` with the device-code grant type.
  - Both endpoints are form-encoded, need no client secret, and answer in the usual `{status, error, payload}` envelope, not plain RFC 8628 JSON.
  - Poll outcomes are told apart by `error.type`. Pending, denied and expired are all 403. Polling faster than the interval gets 429 with `Retry-After`. There is no `slow_down`.
  - The token response carries a session id (`payload.data.sid`) as well as an OAuth access token.
  - `POST /auth/logout` ends a session.
  - `GET /users/me/arts` lists the user's books by acquisition date, with an `art_groups` filter (1 = text books), `limit` and cursor paging.

## Goals / Non-Goals

**Goals:**

- Reader sign-in that needs nothing but `device.json`, checked offline by the `device.json` checker against the fake.
- Web UI sign-in, sign-out and settings in `plugin.js`, tested in the harness against the fake.
- A fake that answers sign-in the way production does, so moving to the real client changes one setting.

**Non-Goals:**

- Using or refreshing the OAuth access token. The plugin keeps only the session id.
- Sign-out on the reader. The firmware's device-code support has no sign-out action. Users sign out from the web UI, or by revoking the device from their Litres account.
- Downloads and more lists (`add-reader-library`), and the whole library in the web UI (`add-web-library`).
- A QR code in the web UI. The card is already open in a browser, so a link is enough.

## Decisions

### 1. Two files: settings in the plugin folder, the session outside it

- **Settings.** `litres/config.json` ships with the plugin as `{"api": "https://api.litres.ru/foundation/api", "client_id": "<placeholder>"}` and installs to the plugin folder. `device.json` points `config.file` at it, so `{cfg.api}` and `{cfg.client_id}` always resolve, even on a reader whose web UI card was never opened.
- **Session.** It lives in `/.crosspoint/litres-session.json` as `{"sid": "..."}`. This is `token.file`, with `token.path` set to `sid`.
- **Why two files.** The firmware rewrites the token file, so a shared file would lose the settings on every reader sign-in.
- **Why the session sits outside the plugin folder.** The `create-plugin` conventions keep secrets out of the plugin folder, and a plugin update reinstalls every file in it. Keeping the session outside means an update doesn't sign the user out.

Alternatives considered:
- Settings in `/.crosspoint/litres.json`, written by `plugin.js`. Rejected: until the card had been opened once, the reader would send `{cfg.api}` literally.
- Hardcoding production URLs in `device.json`. Rejected: then the reader can't run against the fake on a LAN.

Accepted trade-off: an update resets the settings to the defaults. This is documented.

### 2. `device.json` sign-in mapped onto Litres' envelope

- `auth.request`:
  - `POST {cfg.api}/oauth/authorize-device`
  - Body `client_id={cfg.client_id}`, sent with the form content type.
- `auth.poll`:
  - `POST {cfg.api}/oauth/token`
  - Body `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code&device_code={device_code}&client_id={cfg.client_id}`, also with the form content type.
- **No `User-Agent` header.** At the pinned firmware the reader's HTTP client always sends `User-Agent: CrossPoint` and appends the manifest's headers after it, and the web UI's relay does the same. A manifest `User-Agent` would be a second header, and servers read the first. The harness sends headers the way the firmware does and reports a manifest `User-Agent` in `reader.issues`.
- **The form content type is required.** Litres reads form fields only from a form-encoded body. Without the header it answers 422 as if `client_id` were missing, and so does the fake.
- Response paths:

  | Field | Path |
  |---|---|
  | `code_path` | `payload.data.user_code` |
  | `verify_url_path` | `payload.data.verification_uri_complete` |
  | `device_code_path` | `payload.data.device_code` |
  | `interval_path` | `payload.data.interval` |
  | `expires_path` | `payload.data.expires_in` |
  | `token_path` | `payload.data.sid` |
  | `error_path` | `error.type` |

- **Why `verification_uri_complete`.** The QR code then opens the approval page with the code filled in, so the user only taps approve.
- **Why `sid`, not `access_token`.** Every other Litres endpoint the plugin uses takes `Session-Id`, which the fake and the contract check already model.
- **Denied codes.** Litres' error types aren't the literal codes the firmware stops on. A denied code therefore keeps the reader polling, harmlessly, until the 15-minute lifetime ends. A 429 also just reads as pending.

Alternative considered: storing the access token and sending `Authorization: Bearer`. Rejected for now. It isn't verified that the gateway passes Bearer tokens on the user endpoints, and the token expires in a day with no refresh path in `device.json`.

### 3. Reader catalog: one browse request, one page

- `browse.url`: `{cfg.api}/users/me/arts?art_groups=1&limit=16`
- `headers`: `{"Session-Id": "{token}"}`
- `items`: `payload.data`
- `fields`: `title` → `title`, `author` → `persons.0.full_name`, `id` → `id`
- `page_size`: 16

**Why `limit=16` and not `{limit}`.** The reader never sees a 17th row, so it never offers a page 2, which would repeat page 1: Litres pages by cursor, not by page number.

**Selecting a book.** There is no `download` block. What the firmware shows on select is its own generic message. That is accepted until `add-reader-library`.

### 4. Web UI card (`plugin.js`)

- **On load**
  - Read the settings from `/download?path=<api.dir>/config.json`, the same file the reader and `api.writeFile` use, falling back to the built-in defaults if that fails.
  - Read the session with `/download?path=/.crosspoint/litres-session.json`.
  - With a session, call `GET {api}/users/me` through `api.relay` and show "Signed in as <first name>". A 403 shows the signed-out state.
- **Sign-in**
  - `relay` POST to `authorize-device`, then show the user code and `verification_uri_complete` as a link.
  - Poll `oauth/token` every `interval + 1` seconds, waiting `Retry-After` on 429.
  - Stop on `AccessDeniedError`, `ExpiredTokenError` or `InvalidAuthCodeError`, or once the local lifetime ends.
  - On success, write `{"sid"}` with `api.writeFile`.
  - The one-second margin keeps polls clear of production's per-interval window.
  - Polling stops when the card's container leaves the document (checked before each poll), so a closed page sends nothing.
- **Sign-out**
  - `relay` POST `auth/logout` with `Session-Id`.
  - Then write `{}` to the session file, whatever the outcome. An empty object makes the firmware's token lookup come back empty, which reads as signed out.
  - Rewriting the file sidesteps `/delete`, which may refuse paths under `/.crosspoint`.
- **Settings**
  - An "API address" field with Save and "Restore default".
  - Saving checks the value is an absolute `http(s)` URL, writes `config.json` in the plugin folder through `api.writeFile` (keeping `client_id`), and clears the session.
- **Code style:** plain ES6, `escapeHtml` on every remote string, fixed element ids, as `create-plugin` asks.

### 5. Placeholder client

- **The value.** The placeholder `client_id` is `0`. Production refuses it, and it is obviously not a real client.
- **Who accepts it.** The fake registers `0` with the device-code grant. Nothing else does.
- **When it changes.** `prepare-release` changes this one value in `config.json`.
- **Contract check.** The check needs a client id that both servers refuse, so it sends `1`. Apply verifies once that production refuses `1` with `InvalidClientIdError`. If production accepts it, pick another id.

### 6. Fake API additions

- **Route modules.** `routes/oauth.mjs` holds the device code, token, approval page and test controls. `routes/auth.mjs` holds logout. `routes/arts.mjs` holds the books list. Each one is added to `ROUTE_MODULES`.
- **Approval page path.** The page is served outside `/foundation/api` at `/connect`, mirroring production's short link. The server's base-path guard gets one exception for it.
  - Both `verification_uri` and `verification_uri_complete` are built from the request's `Host` header, so a reader on the LAN gets a link it can reach.
  - The page is a plain form: approve or deny, POSTing back to `/connect`.
- **Device-code store.**
  - It is in memory and keyed by device code. Each entry holds the client, user code, expiry, status (`pending` / `approved` / `denied`), approving user and last poll time.
  - User codes use production's 6-character alphabet of capitals and digits.
  - Device codes are random. Only the seeded session id is deterministic.
  - Options `createFakeLitres({ deviceInterval, deviceLifetime, clients })` let tests poll without waiting 5 seconds.
  - `fake.oauth.approve(userCode, user?)` and `fake.oauth.deny(userCode)` let tests stand in for the page.
- **Successful poll.**
  - It issues a new session through the existing session store. Its body is the success envelope with `access_token`, `token_type`, `expires_in`, `refresh_token`, `scope` and `sid`, with the key paths and types production returns.
  - The code stays usable until it expires, as production behaves.
- **Logout.** It revokes the session and returns a fresh random id as the anonymous `sid`.
- **Books.**
  - `state.library` is generated from the seed. It holds about 24 text books and a few audiobooks (`art_type` 1), with public-domain Russian classics as titles and authors.
  - Each book has the item keys and types production returns for the fields the plugin and later changes read: `id`, `title`, `art_type`, `persons[]`, `release_file_id` and the rest.
  - Production's full item is large, so the fake mirrors the key paths the contract check sees and leaves out none it compares.
  - The cursor is base64 of the last index, and `next_page` is a foundation-relative path like production's.

### 7. Contract check additions

- **Registry fields.** Registry entries gain optional `body` and `headers`. `run.mjs` passes them to both servers.
- **New entries, all side-effect-free:**

  | Name | Request |
  |---|---|
  | `users.me.arts` | `GET /users/me/arts?art_groups=1&limit=16`, with a session |
  | `users.me.arts.signed-out` | the same request, without a session |
  | `auth.logout.signed-out` | `POST /auth/logout`, without a session |
  | `oauth.authorize-device.unknown-client` | `POST /oauth/authorize-device` with `client_id=1`, form-encoded |

- **Sign-out with a real session is never registered.** It would end the developer's own browser session.

## Risks / Trade-offs

- [Litres may stop returning `sid` in the token response, since OAuth clients would normally use the access token.] → Covered by the contract check once the real client exists, in `prepare-release`. The fallback would be exchanging the access token for a session (`POST /auth/sessions`) in `plugin.js`, but `device.json` can't make that hop. Reader sign-in would then need a firmware change, so this is called out in the README's known gaps only if it happens.
- [The firmware polls exactly at `interval`, while Litres rate-limits one poll per interval per code.] → An occasional 429 reads as pending, and the next poll succeeds. No user-visible effect beyond a few seconds.
- [A denied code keeps the reader polling until it expires.] → Harmless, and capped at the 15-minute lifetime. The README tells users to press Back. The backlog change `end-sign-in-on-denial` ends sign-in at once after Litres adds RFC 8628 error codes to its token responses.
- [The first listed person might not be the author.] → It is for almost all text books. `device.json` can't filter by role. Accepted.
- [A plugin update resets the API address to production.] → Documented in the README. A session from the fake is then rejected by production and the reader asks to sign in, which is the safe direction.
- [The session file is readable by any plugin's page.] → This is true of every plugin's token on CrossPoint. The session can be revoked from the Litres account, and the README says how.
- [The fake's approval page approves as the seeded user with no password.] → It only ever runs locally, and it is the stand-in for a page the user signs in to on Litres.

## Migration Plan

There is nothing to migrate: this is the first release of `device.json` and `plugin.js`. Rolling back means removing those files, after which the reader shows no Litres screen.
