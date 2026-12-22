# Proposal

## Why

By this point the plugin works against the fake API with a placeholder OAuth client. To publish it, it needs the client Litres registers for it, a final check against production, user documentation, and a way for people to install it.

## What Changes

- Replace the placeholder `client_id` with the OAuth client Litres registers for the plugin. The client must be registered as a public client (no secret), because its id is visible in the repository.
- Run the production check end to end as the release gate, including a real device-code sign-in on a real reader: scan the QR code with a phone and approve on Litres. `add-sign-in` checked the reader in the simulator, where the QR code can't be scanned.
- Write the user guide, in English and in Russian: installing, signing in, the per-book download limit, ending the reader's session, who can read that session, and known gaps. It no longer asks for a font for Russian titles, which CrossPoint 2.0.0 shows with its own.
- Version the plugin and package it for CrossPoint's Plugin Hub, the plugin installer the firmware offers, so users can install and update it on the reader. The plugin's folder becomes `litres.crosspoint-plugin/`, the name the Hub looks for. The package has a details page, and each release a ZIP to install by hand, as the Hub's publishing guide asks.

## Capabilities

### New Capabilities

- `plugin-distribution`: the package and release that make the plugin installable from Plugin Hub, its user documentation, and the checks a version passes before it is published. `plugin-versioning` already says how versions are numbered, and that the first public one is 1.0.0.

### Modified Capabilities

- `sign-in`: uses the production OAuth client, `1334724024`, and stops telling users to revoke the session from their Litres account.
- `contract-check`: covers the plugin's client, and `--sign-in` adds a real sign-in to the release gate.
- `plugin-settings`: the default `client_id` is the registered client.
- `fake-litres-api`: registers the client the plugin ships instead of the placeholder.
- `simulator-check`: `--production` defaults to the shipped client, and the plugin's folder has its new name.
- `ci-checks`: the plugin's folder has its new name, a base branch without the plugin's manifest accepts any version, and the Russian README needs no new version either.
- `reader-downloads`: the README no longer says that Cyrillic titles need a font.
- `plugin-versioning`: the manifest is in the new folder.

## Impact

- Moves `litres/` to `litres.crosspoint-plugin/`. On the reader the plugin still installs to a folder named `litres`, and its session and site files stay where they are.
- Adds `README.ru.md` and `DETAILS.md` to the plugin, and links both guides from the repository's `README.md`.
- Changes the plugin's `config.json`, `plugin.js`, `manifest.json` and `README.md`. `device.json` reads the client from `config.json` and doesn't change.
- Changes the fake, the contract check, the simulator, the CI checks, their tests and `docs/development.md`.
- Publishing needs this repository public, with its whole history, the topic `crosspoint-plugin`, and a GitHub release. Those are the developer's.
- Litres registered the OAuth client on 2026-10-22.

## Roadmap position

Step 6 of 6. Depends on `add-web-library`, on `choose-litres-site` and on the Litres OAuth client. The client swap can land earlier if the client arrives sooner.
