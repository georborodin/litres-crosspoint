# Design

## Context

**What Litres added.** `App-Id: 196` is the plugin's own client id, and `Device-Type` takes a new value, `CROSSPOINT`. Production answered on 2026-12-22, without a session:

- `GET /auth/socials`, which refuses an app id Litres doesn't know, answered 200 to 196 on all six of the plugin's API hosts, and 422 to a made-up id on litres.ru.
- `POST /oauth/token` with an unregistered `client_id` and a random device code answered 401 `InvalidClientIdError` with 196. With a made-up app id it answered 422 `ParamValidationError`, whose one `error_descriptions` entry has `loc` `["header", "app-id"]` and type `enum`. A second request with 196 and a new device code, sent right after, got 401 again, not 429.

**What the headers do.**

- Without `App-Id`, Litres counts a request as its website's.
- The file link follows the website's rules for 196 too: a book the user owns gets its EPUB link, and the same books are refused as today.
- `App-Id` must be a whole number wherever Litres reads it. Of the endpoints the plugin calls, only the token endpoint also refuses a number it doesn't know.
- Nothing the plugin calls today reads `Device-Type`. Litres reads it on orders, A/B tests and reading events.

**What the firmware does**, in 2.0.0 and 2.1.0 alike:

- It sends every header a `device.json` request names, in order, with no limit on their number.
- It takes a header's value only from a JSON string. A number goes out as an empty value, which Litres would refuse.
- It leaves a `{cfg.KEY}` placeholder as literal text when the settings file has no such key.
- After `url_path`, it fetches a full URL without the manifest's headers.

**What the plugin does now.**

- `device.json` has four requests with headers: browse, download, the code request and the poll. Each names `Client-Host`.
- The card's seven Litres calls all build their headers through `litresHeaders()` in `plugin.js`. It fetches a book's file with no headers, and the browser loads the covers by itself.
- The contract check sends API requests through one function, `call()` in `run.mjs`. Files and covers go through others.

## Goals / Non-Goals

**Goals:**

- Every Litres API request of the plugin names the plugin, from 1.0.0 on.
- The contract check compares what the plugin gets, and notices when a site stops knowing the plugin's app id.
- A request added later can't be left out unnoticed.

**Non-Goals:**

- Telling the reader's requests from the card's. Litres registered one identity, and both go out through the reader.
- Sending the plugin's version. Litres has a header for app versions, but nothing here needs it yet.
- Making the fake refuse an unknown app id. The tests assert the exact headers, which catches a wrong value sooner.
- Any change to what a user sees, the README included.

## Decisions

### 1. Fixed values in the plugin's files

`device.json` names both headers in each of its four requests, after `Client-Host`, with the values as strings: `"App-Id": "196", "Device-Type": "CROSSPOINT"`. In `plugin.js`, a constant `IDENTITY` holds the pair and `litresHeaders()` adds it, so all seven calls get it.

Alternative considered: `config.json`, beside `client_id`, read as `{cfg.app_id}`. One file would then hold both values for both sides. But a settings file without the key would make the reader send the literal placeholder, and Litres would refuse every request that reads `App-Id`. The id is also not something a user or developer changes.

### 2. `Device-Type` on every request, though little reads it

Both headers go together everywhere. The pair is what Litres registered, it costs about 30 bytes a request, and a request added later that Litres does read it on, such as a reading event, needs no second change.

Alternative considered: `App-Id` alone until something reads `Device-Type`. That saves nothing worth a second release.

### 3. The contract check sends the plugin's identity

`registry.mjs` gets its own copy of the pair, `IDENTITY`, as it has of `SITES` and `COVER_HOSTS`, and a test holds the copy to `plugin.js`. `call()` adds it to every API request. `fetchFile()` and `fetchImage()` stay as they are.

The check's runs then count under the plugin's app id in Litres' statistics. They are few, and `User-Agent: litres-crosspoint contract-check` picks them out, since the plugin's own requests say `CrossPoint`.

Alternative considered: leave the check without the headers. It would then keep comparing the website's answers, and a rule Litres changes for the plugin alone would go unseen.

### 4. A request that shows whether the app id is known

`oauth.token.unknown-client` sends `POST /oauth/token` with the device-code grant, `client_id=1`, which neither server registers, and a random device code. It has no session and no side effects. Both servers answer 401 `InvalidClientIdError`. If a site doesn't know 196, production answers 422 there and the request fails naming both statuses. Sign-in on that site would fail the same way, so this is the failure worth catching.

Litres allows one poll per device code every five seconds. A fixed code would get 429 when a developer checks the six sites in a row, so each request needs a new one. A registered request's `body` may therefore be a function, which `call()` runs for each request it sends.

Alternative considered: `GET /auth/socials`, which refuses unknown ids too. The plugin doesn't use it and the fake doesn't serve it. The token endpoint is the one the plugin depends on.

### 5. The simulator check looks at the whole run

A last step, "plugin identity", goes over every request of the run, in the full check and with `--reader-only`. Steps clear the fake's log as they go, so the check clears it through a helper that keeps the requests first. The step fails when:

- an API request, one under `/foundation/api/`, lacks either value or has another;
- any other request has either header;
- it saw no API request or no file request, or, with the web UI steps, no cover request.

The failure names the paths. The check itself asks the fake for a list in two steps, to know what to expect. Those requests send both headers too, so the step needs no exception.

Alternative considered: a check in each step. That repeats one rule a dozen times, and a step added later could forget it.

### 6. A test for requests added later

A test walks `device.json` and requires both headers on every request whose URL starts with `{cfg.api}`, and names the ones without. For the card, the test that already runs a whole session and checks `Client-Host` on every request checks the pair as well.

## Risks / Trade-offs

- [Litres stops accepting 196 on a site, for example after a rollback] → Sign-in there fails on both sides, while signed-in readers keep working. The contract check's new request catches it, and it is part of each release's checks.
- [Litres later gives 196 rules of its own] → That is what the identity is for. The contract check sends it, so a changed answer shows there.
- [The file link behaves differently for 196 in a way reading the rules missed] → The developer requests one real link with `arts.files.link` before merging. It costs one download.
- [Usage before and after can't be compared] → Installs older than this version keep counting as the website. Nothing is published yet, so only the developer's own reader is affected.
- [Conflicts with #35 and `prepare-release`] → #35 edits `device.json`, `plugin.js`, the contract check and the simulator check, so this change starts from it. `prepare-release` rebases on top, and its `--sign-in` requests go through `call()`, so they carry the pair without further work.

## Migration Plan

- An update replaces `device.json` and `plugin.js`, and the next request carries the headers. Sessions and settings stay as they are.
- Rollback: take the pair out of `device.json` and `IDENTITY`. Litres then counts the plugin as its website again, and nothing else changes.

## Open Questions

None.
