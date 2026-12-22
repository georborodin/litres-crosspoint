# Spec Delta

## MODIFIED Requirements

### Requirement: Settings file with defaults
The plugin SHALL ship a settings file in its own folder holding the API base URL, the OAuth `client_id` and the Litres site. The defaults SHALL be production's API, `https://api.litres.ru/foundation/api`, the client Litres registered for the plugin, `1334724024`, and litres.ru, held as `www.litres.ru`.

#### Scenario: Fresh install
- **WHEN** the plugin is installed and nobody has changed its settings
- **THEN** the reader and the web UI send their Litres requests to `https://api.litres.ru/foundation/api` with `Client-Host: www.litres.ru`, and sign in with `client_id` `1334724024`
