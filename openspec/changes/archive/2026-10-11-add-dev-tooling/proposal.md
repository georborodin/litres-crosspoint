# Proposal

## Why

The plugin depends on an API we can't run locally, and CrossPoint's on-reader manifests fail silently when a template or JSON path is wrong. Every later change on the roadmap needs a way to test plugin behaviour without a real Litres account, and a way to notice when the real API drifts from what the plugin expects.

## What Changes

- Add a Node test setup (`npm test` running `node --test`) with no third-party dependencies, following the conventions of the CrossPoint `sd-plugins` repository.
- Add a fake Litres API: a small Node HTTP server that tests run in-process and that developers can run on their LAN to test with a real reader. This change covers what every endpoint shares: the `Session-Id` header, the response envelope (`status`, `payload`, `error`) and production's error format, including how production answers a missing or invalid session. Later changes add their own endpoints.
- Add a test harness that runs `plugin.js` in a sandbox with a fake document and a stubbed device `api`.
- Add a `device.json` checker that applies the firmware's template substitutions and dotted JSON paths to fake API responses, so manifest mistakes fail in tests instead of silently on the reader.
- Add a manual, opt-in production check. It calls the endpoints the plugin uses with the developer's own Litres session and compares only the shape of each response (keys and value types) with the fake's. It reads the session id from a file outside the repository, prints and stores no response values, and never runs in CI.
- Create the `litres/` plugin folder with a `manifest.json`, so the harness and checker have a target.

## Capabilities

### New Capabilities

- `fake-litres-api`: a local stand-in for the parts of the Litres API the plugin uses, matching production's response shapes and error format.
- `contract-check`: an opt-in tool that compares production response shapes with the fake API's without recording personal data or causing side effects on the developer's account.

### Modified Capabilities

None.

## Impact

- New files: `package.json`, `test/`, `dev/` (fake API and production check), `litres/manifest.json`.
- Node only; no third-party runtime or development dependencies.
- Nothing ships to users yet.

## Roadmap position

Step 1 of 5. Depends on nothing. Unblocks every later change; each one extends the fake API, the tests and the production check for the endpoints it introduces.
