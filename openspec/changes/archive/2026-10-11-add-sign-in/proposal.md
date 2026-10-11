# Proposal

## Why

Every Litres feature needs a signed-in session. Users should be able to sign in on the reader itself without typing a password into the plugin, and that has to work for people who log in to Litres through VK, Yandex or Sber ID as well.

## What Changes

- Sign in on the reader with Litres' OAuth device-code flow, declared in `device.json`: the reader shows a short code and a QR code, and the user approves it on litres.ru from their phone.
- Offer the same sign-in on the plugin's card in the CrossPoint web UI (`plugin.js`). Both sides share one token file, so signing in on either side signs in both.
- Keep only the Litres session id (`sid`) returned by sign-in, and send it as the `Session-Id` header on every request. The plugin never asks for or stores a password.
- Sign out from the web UI, ending the session on Litres as well as on the reader.
- When Litres rejects the stored session, the reader shows the sign-in screen again.
- Make the API address configurable, defaulting to production, so the same plugin can run against the fake API on a LAN.
- Use a placeholder OAuth `client_id` until Litres registers a client for this plugin.
- After signing in, the reader lists the user's most recent text books, which proves the session works. Downloads come in `add-reader-library`.
- Extend the fake API with device-code sign-in, an approval page standing in for Litres' device-connect page, sign-out, and the recent-books list.

## Capabilities

### New Capabilities

- `sign-in`: device-code sign-in on the reader and in the web UI, session storage, sign-out, and recovery from a rejected session.
- `plugin-settings`: plugin settings stored on the SD card, starting with the API address.
- `reader-catalog`: what the reader shows when the Litres plugin is opened; starts with a single list of recent books.

### Modified Capabilities

These paths will exist once `add-dev-tooling` is archived:

- `fake-litres-api`: adds device-code sign-in, the approval page and the recent-books list.
- `contract-check`: covers the recent-books list, sign-out without a session, and the device-code error for an unregistered client. Checks of a successful device-code sign-in wait for the real OAuth client.

## Impact

- New files: `litres/device.json`, `litres/plugin.js`, `litres/config.json` (default settings), `litres/README.md`.
- Litres endpoints: OAuth device authorization and token, sign-out, and the "my books" list.
- External dependency: an OAuth client with the device-code grant, registered by Litres. A placeholder works until then.

## Roadmap position

Step 2 of 5. Depends on `add-dev-tooling`. Unblocks `add-reader-library` and `add-web-library`.
