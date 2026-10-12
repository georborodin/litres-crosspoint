# Proposal

## Why

By this point the plugin works against the fake API with a placeholder OAuth client. To publish it, it needs the client Litres registers for it, a final check against production, user documentation, and a way for people to install it.

## What Changes

- Replace the placeholder `client_id` with the OAuth client Litres registers for the plugin. The client must be registered as a public client (no secret), because its id is visible in the repository.
- Run the production check end to end as the release gate, including a real device-code sign-in on a real reader: scan the QR code with a phone and approve on Litres. `add-sign-in` checked the reader in the simulator, where the QR code can't be scanned.
- Write the user README: installing, signing in, the per-book download limit, revoking the reader's session from the Litres account, the Cyrillic font requirement, and known gaps.
- State clearly that the plugin is unofficial.
- Version the plugin and publish a catalog entry so users can install it from the CrossPoint Plugin Store.

## Capabilities

### New Capabilities

- `plugin-distribution`: versioning, user documentation and the catalog listing that makes the plugin installable.

### Modified Capabilities

These paths will exist once the earlier roadmap changes are archived:

- `sign-in`: uses the production OAuth client.
- `contract-check`: becomes the release gate and includes a real sign-in.

## Impact

- Changes `litres/device.json`, `litres/plugin.js`, `litres/manifest.json` and `litres/README.md`.
- Adds a catalog entry, either in the CrossPoint `sd-plugins` catalog or in a catalog hosted from this repository.
- Blocked until Litres registers the OAuth client.

## Roadmap position

Step 6 of 6. Depends on `add-web-library`, on `choose-litres-site` and on the Litres OAuth client. The client swap can land earlier if the client arrives sooner.
