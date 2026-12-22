# Proposal

## Why

The reader's firmware ends device-code sign-in early only on the standard RFC 8628 error codes `access_denied` and `expired_token`, and polls more slowly only on `slow_down`. Litres' token endpoint names its errors with its own types, such as `AccessDeniedError`, and carries none of those codes. When a user denies the request on Litres, the reader keeps showing the code and polling until the user presses Back or the code expires 15 minutes later.

## What Changes

- Once Litres' token endpoint includes the RFC 8628 error code in its device-code error responses, point `error_path` in `device.json` at that field. The reader then ends sign-in as soon as the user denies the request, and waits longer between polls when Litres says to slow down.
- Remove the README note telling users to press Back on the reader after denying a request.
- Return the same codes from the fake API, keeping its HTTP statuses and error types.
- Cover the codes in the contract check.

What Litres needs to add:

- The device-code error responses of the token endpoint carry the RFC 8628 code at a stable JSON path, for example `error.code`:

  | Case | Code |
  |---|---|
  | Waiting for approval | `authorization_pending` |
  | Polled too fast | `slow_down` |
  | Denied | `access_denied` |
  | Expired | `expired_token` |

- The values are the exact lowercase strings from RFC 8628, because the firmware compares them exactly.
- The change only adds a field. HTTP statuses and `error.type` stay as they are, so existing clients, including this plugin's web UI, keep working.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

`sign-in` will exist once `add-sign-in` is archived.

- `sign-in`: the reader ends sign-in as soon as the user denies the request, and slows down when Litres asks.
- `fake-litres-api`: its token errors carry the RFC 8628 codes.
- `contract-check`: covers the codes.

## Impact

- Changes `litres.crosspoint-plugin/device.json` (one field), `litres.crosspoint-plugin/README.md`, the fake API and the contract check.
- No change to `litres.crosspoint-plugin/plugin.js`: the web UI already ends sign-in on Litres' error types, which stay as they are.
- External dependency: RFC 8628 error codes in Litres' token endpoint responses, to be contributed to the Litres API.

## Roadmap position

Backlog, not scheduled. Depends on `add-sign-in` and on the Litres API change. Checking the pending and denied codes against production also needs the registered OAuth client from `prepare-release`. Can start any time after `add-sign-in` and the API change exist.
