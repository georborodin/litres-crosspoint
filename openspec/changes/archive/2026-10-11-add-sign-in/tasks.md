# Tasks

## 1. Fake API: device-code sign-in

- [x] 1.1 Add OAuth clients to the fake: a `clients` option on `createFakeLitres`, defaulting to the placeholder `0` with the device-code grant, plus `InvalidClientIdError` and `UnauthorizedClientAPIError` in `dev/fake-litres/errors.mjs` with the fields production includes. Verify with tests for an unknown client (401) and a client without the grant (400).
- [x] 1.2 Add `dev/fake-litres/routes/oauth.mjs` with `POST /oauth/authorize-device`, which parses the form body and returns `device_code`, `user_code` (production's 6-character alphabet), `verification_uri`, `verification_uri_complete`, `expires_in` and `interval` under `payload.data`. Build the URIs from the request's `Host` header. Add `deviceInterval` and `deviceLifetime` options. Verify with tests on the response shape and on a URI built from a non-loopback `Host`.
- [x] 1.3 Add `POST /oauth/token` for the device-code grant, covering pending, denied, expired, unknown-or-foreign code, unknown client, and success. Success issues a new session through the session store and returns `access_token`, `token_type`, `expires_in`, `refresh_token`, `scope` and `sid`. Verify with one test per outcome, and assert that the returned `sid` works on `GET /users/me`.
- [x] 1.4 Add the per-code poll rate limit, which answers a second poll within `interval` with 429 `TooManyRequests` and `Retry-After`. Verify with a test.
- [x] 1.5 Add `fake.oauth.approve(userCode, user?)` and `fake.oauth.deny(userCode)`. Verify with a test that approves through the control and then polls successfully.
- [x] 1.6 Serve the approval page at `/connect`, outside the base path: an HTML form pre-filled from `?code=`, with approve and deny buttons that POST back, and an "invalid code" message for unknown or expired codes. Escape the echoed code. Verify with tests that GET pre-fills the code, POST approve/deny changes the code's status, and other non-API paths still 404.
- [x] 1.7 Update `docs/development.md` ("Fake Litres API"): the new options and controls, and on a real reader, signing in by opening the printed link on a phone instead of copying the session id. Verify that the documented snippet runs as a test.

## 2. Fake API: sign-out and the books list

- [x] 2.1 Add `dev/fake-litres/routes/auth.mjs` with `POST /auth/logout`. It revokes the session and returns a fresh anonymous `sid` under `payload.data`, and answers 403 `PermissionMissing` without a valid session. Verify with tests that a revoked session then gets 403 on `GET /users/me`.
- [x] 2.2 Generate `state.library` from the seed: about 24 text books and a few audiobooks, with public-domain titles and authors, deterministic acquisition order, and item keys and value types taken from production's `GET /users/me/arts` response. Verify with a test that two fakes with the same seed serve identical libraries, with more than 16 text books and at least one audiobook.
- [x] 2.3 Add `dev/fake-litres/routes/arts.mjs` with `GET /users/me/arts`: session-gated, filtered by `art_groups`, `limit` capped at 100, `after` cursor, and a foundation-relative `next_page` and `previous_page` under `payload.pagination`. Verify with tests for the text-only filter, following `next_page` to the end without repeats, and 403 without a session.

## 3. Contract check

- [x] 3.1 Let registry entries carry an optional `body` and `headers`, and send them to both servers in `dev/contract-check/run.mjs`. Verify with a test against two fakes that a POST with a form body arrives intact on both.
- [x] 3.2 Register `users.me.arts`, `users.me.arts.signed-out`, `auth.logout.signed-out` and `oauth.authorize-device.unknown-client` (`client_id=1`), all side-effect-free. Verify with the existing fake-vs-fake test that all of them match, and that no registered request sends `POST /auth/logout` with a session.
- [x] 3.3 Run `NODE_USE_ENV_PROXY=1 npm run contract-check` against production with the developer's session file (the user runs it, since it reads their session). Confirm that `client_id=1` gets `InvalidClientIdError` and every new request matches. Align the fake with any reported differences. Done when the run reports all requests matching.
- [x] 3.4 Update the request table in `docs/development.md` ("Contract check") with the new requests. Verify that the table lists exactly the registered names.

## 4. Settings and the reader (`device.json`)

- [x] 4.1 Add `litres/config.json` with `{"api": "https://api.litres.ru/foundation/api", "client_id": "0"}`. Verify with a test that it parses, `api` is an absolute https URL, and it is under the firmware's 2 KB config limit.
- [x] 4.2 Add `litres/device.json` with `config.file` set to `config.json`, a `token` of `/.crosspoint/litres-session.json` with path `sid`, and the `auth` block per design §2, including the form content type and no `User-Agent`. Verify with a test using the `device.json` checker against the fake (with short interval and lifetime) and the `origins` rewrite: `signIn()` shows the user code and a link carrying it, `poll()` is pending, then after `fake.oauth.approve` it returns the token, the session file holds only `{"sid"}`, and `reader.issues` is empty.
- [x] 4.3 Add the `browse` block per design §3. Verify with checker tests that a signed-in browse returns 16 text books with titles and authors and `hasMore` false, that no audiobook appears, that a revoked session gives `signed-out`, and that `reader.issues` is empty.
- [x] 4.4 Add a test that the manifest has no `download` block and that browsing sends no file-link request (from the fake's request log). Also add a test that `device.json` stays under 8 KB.
- [x] 4.5 Make the harness send request headers as the firmware does, for the relay, `fetchToSd` and the `device.json` checker: `User-Agent: CrossPoint` first, then the given headers appended, duplicates kept. Report a manifest `User-Agent` header in `reader.issues`. Verify with tests that a manifest `User-Agent` is reported and that the fake still sees `CrossPoint`.

## 5. Web UI card (`plugin.js`)

- [x] 5.1 Add `litres/plugin.js`, which registers the plugin, reads the settings (with fallback to the defaults) and the session file, and renders either "Signed in as <name>" from `GET /users/me` or a signed-out state with a Sign in button. A 403 renders as signed out. Verify with harness tests for no session, a valid session and a revoked session.
- [x] 5.2 Implement sign-in per design §4: request a code, show the code and the link, poll at `interval + 1` seconds, honour `Retry-After` on 429, stop with a message on denied, expired or invalid codes, write `{"sid"}` on success, and stop polling once the container leaves the document. Verify with harness tests against the fake with a short interval: approval writes the session and shows the name, deny shows the message, expiry offers to retry, a 429 is retried, a removed container stops polls (checked in the request log), and the session file is the same one the `device.json` checker reads.
- [x] 5.3 Implement sign-out: POST `auth/logout` with `Session-Id`, then write `{}` to the session file whatever the result, and show the signed-out state, with the "may stay active on Litres" note if the request failed. Verify with harness tests that the fake revoked the session, the file is `{}`, the `device.json` checker reports `signed-out` afterwards, and the failure path still clears the file.
- [x] 5.4 Implement the API address setting: a field, Save, and "Restore default". Save validates an absolute http(s) URL, writes `config.json` in the plugin folder (keeping `client_id`) and clears the session. Verify with harness tests for save, restore, rejecting an invalid value, and that a later sign-in goes to the new address.
- [x] 5.5 Verify with a harness test that every remote string rendered into the card (user name, user code, link) is HTML-escaped, using a fake user whose name contains markup.

## 6. Plugin documentation

- [x] 6.1 Add `litres/README.md` covering what the plugin does in this release, signing in on the reader (QR) or in the web UI, pressing Back on the reader after denying a request on Litres (it otherwise waits until the code expires), signing out and revoking the device from the Litres account, the API address setting and that updates reset it, the placeholder client meaning that sign-in against production doesn't work yet, and that the plugin is unofficial. Verify that every file and path it names exists in `litres/`.
- [x] 6.2 Bump `litres/manifest.json` to `0.2.0`. Verify with `npm test` (the manifest contract test).

## 7. Integration

- [x] 7.1 Run `npm test` and confirm it passes offline.
- [x] 7.2 In the CrossPoint simulator (`crosspoint-reader/crosspoint-simulator`) built against the pinned firmware commit, with the fake API: sign in on the reader with the device code, see the recent-books list, then sign out from the web UI card and confirm the reader asks to sign in again. Also sign in from the web UI card and confirm the reader opens straight to the list. Record the outcome in the change. Scanning the QR code with a phone on a real reader moves to `prepare-release`.
  - Outcome on 2026-10-11, firmware `26ccbe2` and simulator `1915ee0`: every step passed. The reader showed the code, the link and a QR code. After the code was approved through the fake, one poll stored `{"sid"}`, and the reader listed 16 text books with authors and no audiobooks. Sign-out on the card, run in headless Chrome against the simulator's web server, ended the session on the fake and emptied the session file; the reader then showed its sign-in screen without sending a request. Sign-in on the card wrote the session after one poll, and the reader then opened straight to the list. Selecting a book showed the firmware's "Download failed" and sent no request.
  - Also on 2026-10-11, the developer signed in against production in the simulator with a separate test client id (not the plugin's). Everything worked, and since the sign-in completed, production's token response carries `sid`.
  - The run needed two local fixes to the simulator: a `<sys/time.h>` include for the pinned firmware's `TrustedTime` library, and a software-renderer fallback for headless runs (`SDL_VIDEODRIVER=dummy`). The change `add-simulator-check` proposes making the run reproducible.
