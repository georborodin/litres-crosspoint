# Proposal

## Why

Downloading a book again on the reader starts it over from the beginning. After every catalog download, the firmware deletes the book's cached data, saved reading position included. The README doesn't say so, so someone who downloads a book again to replace a bad file loses their place.

A send from the web UI card replaces the file through the device's transfer endpoint, which doesn't touch that cache. The reading position is kept, but the reader goes on using the layout it cached for the old file. If the new file differs, for example after Litres updates the book, the reader may show it wrongly. Nobody has checked yet.

## What Changes

- Check in the simulator what happens when the card replaces a book that has been opened on the reader: whether the reading position survives, and whether the reader shows the new file correctly.
- The README says that downloading a book again on the reader starts it from the beginning, and what a send from the card does.
- If the check shows a difference worth knowing at that point, the card's "Send again" confirmation says the same.
- If the reader shows a replaced book wrongly, the card has the reader rebuild its data for that book, or the README says how to.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reader-downloads`: the README says that downloading a book again starts it over.
- `web-library`: the README, and the "Send again" confirmation if needed, say what a send does to the reading position.
- `simulator-check`: the scripted check covers sending a book again after it has been opened.

## Impact

- Changes `litres.crosspoint-plugin/README.md`, possibly `litres.crosspoint-plugin/plugin.js`, and the simulator check.
- No Litres API change.

## Roadmap position

Backlog, not scheduled. Depends on `add-web-library`. Can start any time.
