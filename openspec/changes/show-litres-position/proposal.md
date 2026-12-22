# Proposal

## Why

Someone who read a few chapters on their phone and then picks up the reader has to find their place by hand. The plugin can't move the reader to it: in CrossPoint, only a KOSync sync sets a book's position from outside. What the reader can do is jump to a percent of the book, with **Menu → Go to %**. And Litres knows how far into each book the user is.

## What Changes

- On the web UI card, a book the user has started on Litres shows how far in they are.
- On request, the card asks Litres for that book's reading position, and adds the device and the time it was saved, when Litres has them. For example: "On Litres: 43% · iPhone · 2 days ago". That is one request for that book, and it uses none of its downloads.
- Next to it the card says how to continue on the reader: open the book, then **Menu → Go to %**, and choose that percent.
- The README describes this. It also says that the reader and Litres may measure progress differently, so the reader lands near the place rather than on it.

## Not in this change

- Making the reader jump by itself. That needs either firmware support for a position a plugin supplies, or a KOSync-compatible service, and belongs in its own change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-library`: books show where Litres last had the user, and how to continue there on the reader.
- `fake-litres-api`: serves reading positions for the seeded books.
- `contract-check`: covers the reading-position request against production.

## Impact

- Changes `litres.crosspoint-plugin/plugin.js`, `litres.crosspoint-plugin/README.md`, the fake API and the contract check.
- No Litres API change, provided the reading-position request Litres' web reader sends also works with the plugin's session (to confirm in production).
- Overlaps with `enrich-web-library` on how a row shows progress. Whichever lands second builds on the first.

## Roadmap position

Backlog, not scheduled. Depends on `add-web-library`. Can start any time.
