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

- `plugin-distribution`: the catalog listing that makes the plugin installable, its user documentation, and the checks a version passes before it is published. `plugin-versioning` already says how versions are numbered, and that the first public one is 1.0.0.

### Modified Capabilities

- `sign-in`: uses the production OAuth client, `1334724024`, and stops telling users to revoke the session from their Litres account.
- `contract-check`: covers the plugin's client, and `--sign-in` adds a real sign-in to the release gate.
- `plugin-settings`: the default `client_id` is the registered client.
- `fake-litres-api`: registers the client the plugin ships instead of the placeholder.
- `simulator-check`: `--production` defaults to the shipped client.
- `ci-checks`: `catalog.json` is one of the project's top-level paths.

## Impact

- Changes `litres/config.json`, `litres/plugin.js`, `litres/manifest.json` and `litres/README.md`. `litres/device.json` reads the client from `config.json` and doesn't change.
- Changes the fake, the contract check, the simulator, their tests and `docs/development.md`.
- Adds `catalog.json`, a catalog hosted from this repository, whose entry also goes to the CrossPoint `sd-plugins` catalog. Opening that pull request is held for the developer.
- Litres registered the OAuth client on 2026-10-22.

## Roadmap position

Step 6 of 6. Depends on `add-web-library`, on `choose-litres-site` and on the Litres OAuth client. The client swap can land earlier if the client arrives sooner.
