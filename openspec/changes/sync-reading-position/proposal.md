# Proposal

## Why

Someone who reads on the CrossPoint reader and then picks up their phone should find the Litres app open the book where the reader stopped. Today Litres never learns about reading on the reader.

CrossPoint can report reading without any taps. `device.json` can bind reader events to HTTP requests, and the reader delivers them when it goes to sleep, bringing Wi-Fi up for a few seconds if needed (`reader.session` with `"connect": true`). But these requests are fixed templates, and that rules out writing Litres' reading position directly:

- The firmware fills values into the template and runs no logic. A request can't read Litres' current position first, and can't turn the reader's position into the precise place the Litres apps open a book at.
- An event carries only how far into the book the reader is, as a whole percent or in basis points. A percent alone can't put the Litres app on the right page.
- Events fire for every book the user reads, not only Litres books. For other books, the sidecar fields stay as literal text in the request.
- Any answer other than 2xx keeps the event queued, and delivery stops at it. So one request Litres refuses blocks every later sync, until the plugin's 4 KB queue overflows and is dropped.
- Events are delivered late. A position recorded while the reader was offline can arrive hours later, after the user has read further on the phone.

So the reader needs a Litres endpoint built for what a fixed request can send.

## What Changes

- Bind the reader's `reader.session` event to a Litres request that carries the book's Litres art id from its sidecar, the reader's position, the time it was recorded and the event's unique id. The reader sends it when it goes to sleep, with no taps.
- Describe in the README what the reader sends to Litres, when, and how to stop it.

What Litres needs to add: an endpoint for e-readers that takes a reading position and makes the Litres apps open the book there.

- It takes the art id in the request body, along with:
  - the reader's progress in basis points;
  - a chapter and a text offset, once the firmware sends them;
  - the time the position was recorded;
  - a unique event id;
  - a device name.
- It turns that position into the place the Litres apps open the book at, on the server, both for books in Litres' own format and for EPUB books.
- It stores the position only when it is newer than the one Litres holds, so a late delivery never overwrites a newer position from another device. A position recorded without a trustworthy time (`0`) never replaces one.
- It runs any conflict or version checks itself, because a fixed request can't take part in them.
- It ignores an event id it has already applied, because the reader may deliver an event more than once.
- It answers 2xx to any well-formed request it can't use, so the reader's queue never stalls. That covers a book that isn't from Litres and fields that are still literal placeholders. A 401 or 403 still means the session needs renewing.
- It treats a field that isn't a number as missing: older firmware sends an unknown placeholder as literal text.
- Its answers stay well under 8 KB, because the firmware treats a larger answer as a failed delivery.

What the firmware would need for an exact position (optional): reader events that carry a position that doesn't depend on the layout. That is the chapter (spine index) with a text offset in it, or the KOReader XPointer the firmware already computes for KOSync. With only a percent, the Litres app lands near the place at best, and only if Litres measures progress the way the reader does.

## Alternatives considered

- **Litres speaks KOSync.** The reader's built-in KOSync sync would send an exact position and could also apply Litres' position on the reader. But it runs only when the user starts it from a menu, it takes over the reader's single sync-server setting, and it would mean Litres hosting a whole sync protocol.
- **The web UI card does the mapping.** The card can run any logic, but it would have to read the reader's position from undocumented firmware cache files. It would also have to put Litres' own position formats into this public repository, and it would sync only while the web UI is open.

## Not in this change

- Opening the book on the reader where the phone stopped. `show-litres-position` covers that by hand; making it automatic needs firmware support.

## Capabilities

### New Capabilities

- `reading-position-sync`: what the reader sends to Litres about where the user stopped reading, when it sends it, and how the user can stop it.

### Modified Capabilities

- `fake-litres-api`: serves the new endpoint, so the reader's requests can be tested.
- `contract-check`: covers the new endpoint against production.
- `simulator-check`: checks that the reader sends the position when it goes to sleep.

## Impact

- Changes `litres.crosspoint-plugin/device.json` (an `events` section), `litres.crosspoint-plugin/README.md`, the fake API, the contract check and the simulator check.
- External dependency: the endpoint above, to be contributed to the Litres API.
- Optional external dependency: layout-independent positions in CrossPoint's reader events, to be contributed to the firmware.
- After a reading session the reader brings Wi-Fi up for a few seconds at sleep, which uses some battery. The firmware skips this below 20% battery and without a saved network.

## Roadmap position

Backlog, not scheduled. Depends on `add-book-sidecar` and on the Litres endpoint. The firmware contribution can come later: it makes positions exact without changing the endpoint.
