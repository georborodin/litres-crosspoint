# Proposal

## Why

The reader offers three lists: Recent, Reading now and Finished. Someone choosing their next book has no list of the books they haven't started. In Recent, those books are mixed in with everything else.

## What Changes

- Add a fourth list to the reader, **Not started**, after Reading now. It holds the user's text books they haven't started, most recently acquired first, without archived books.
- Like the other lists, it shows its first 16 books.
- The README describes the new list.

What Litres needs to have: a filter on the "my books" list for books the user hasn't started. Check first whether production already offers one. If it doesn't, this becomes a request to the Litres API.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reader-catalog`: the reader offers four lists instead of three.
- `fake-litres-api`: the "my books" list can be limited to books not started.
- `contract-check`: covers the new list's request.
- `simulator-check`: the scripted check opens the new list.

## Impact

- Changes `litres.crosspoint-plugin/device.json` (one more list), `litres.crosspoint-plugin/README.md`, the fake API, the contract check and the simulator check.
- `device.json` stays well under the firmware's 8 KB limit.

## Roadmap position

Backlog, not scheduled. Depends on `add-reader-library`, and on a not-started filter that production either has already or gains as an API contribution.
