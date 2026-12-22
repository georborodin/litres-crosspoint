# Proposal

## Why

Litres can't tell the plugin's requests from its own website's: a request without an `App-Id` header counts as web. Litres has now registered an identity for the plugin, `App-Id: 196` and `Device-Type: CROSSPOINT`, and every site the plugin offers accepts the id (2026-12-22). If the plugin sends it before 1.0.0, no released version is ever counted as the website.

## What Changes

- The reader and the web UI card send `App-Id: 196` and `Device-Type: CROSSPOINT` with every Litres API request, sign-in and sign-out included. They don't send them with a book's file or a cover, which come from other hosts.
- The two values are fixed in the plugin's files. They aren't settings, so `config.json` doesn't change.
- The contract check sends the same two headers, so it compares what the plugin gets rather than what the website gets. Its own `User-Agent` still tells its runs from real use.
- The contract check gains one request, `oauth.token.unknown-client`. Production refuses an app id it doesn't know on the token endpoint, so a run fails on a site where the plugin couldn't sign in.
- The scripted simulator check gains a last step, which passes only when every API request of the run carried both headers, and no file or cover request carried either.

Nothing a user sees changes.

## Capabilities

### New Capabilities

- `plugin-identity`: how the plugin's requests tell Litres which client sent them, and which requests carry that.

### Modified Capabilities

- `contract-check`: its requests carry the plugin's identity, and one new request shows whether production knows the plugin's app id.
- `simulator-check`: a last step checks the identity on every request of the run.

## Impact

- Changes `litres/device.json`, `litres/plugin.js` and `litres/manifest.json` (the next minor version), with their tests. Also changes `dev/contract-check/registry.mjs`, `dev/contract-check/run.mjs`, `dev/simulator/check.mjs` and `docs/development.md`.
- The fake API doesn't change. Its request log already records headers, and its token endpoint already answers an unregistered client as production does.
- `device.json` grows by about 190 bytes, to about 2.2 KB of the firmware's 8 KB. The firmware sets no limit on how many headers a request has.
- Litres' statistics count the contract check's requests under the plugin's app id.
- Both sides send the same pair, so Litres can't tell the reader's requests from the card's.

## Roadmap position

Lands after `drop-archive` (#35), which edits the same files, and before `prepare-release`, so that 1.0.0 already identifies itself. Requests that later changes add, such as those of `add-reader-search` and `sync-reading-position`, carry the same two headers.
