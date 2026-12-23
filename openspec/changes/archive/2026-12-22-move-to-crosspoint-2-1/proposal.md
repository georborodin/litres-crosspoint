# Proposal

## Why

The test harness models CrossPoint at `83f9cc0`, a `develop` commit from 2026-10-16, and the simulator builds that commit. No release had the plugin system then. Since then CrossPoint has shipped it: 2.0.0 on 2026-11-01, the first release with plugins, and 2.1.0 on 2026-12-15. Users run releases, so the checks should model one, and the README should say which releases the plugin works on.

Three changes between the pin and 2.0.0 reach the plugin:

- **Paging.** A browse URL with `{page}` and `{limit}` now gets `{limit}` = `page_size` instead of `page_size` + 1, and shows "Next Page" after every full page (crosspoint-reader#4195). The reader's lists use both, so on 2.0.0 they ask Litres for 16 books, not 17, and a list of exactly 16 or 32 books ends in an empty page. The `reader-catalog` requirement "Pages of 16 books" doesn't hold there.
- **Plugins are off on a new install.** **Settings → Connectivity → Plugins** turns the whole plugin system on and off, and a reader set up fresh starts with it off (crosspoint-reader#3877). The README doesn't say so.
- **The card moved.** Plugin cards are on the web UI's new **Plugins** page, not on **Settings** (crosspoint-reader#4272). The README, the developer docs and the simulator check still send people to `/settings`.

The simulator pin, crosspoint-simulator `a4397d2`, doesn't build either release. Its `main` now has [crosspoint-simulator#48](https://github.com/crosspoint-reader/crosspoint-simulator/pull/48), merged on 2026-10-26, which runs each web request's handler inside `handleClient()`, on the firmware's main loop. That is the race `fix-simulator-request-race` (#16) planned to patch here and report upstream. Upstream fixed it first, so that change has nothing left to do but its smaller parts.

## What Changes

- **Firmware pin.** `FIRMWARE_COMMIT` moves to the 2.1.0 release, `67cd59b8ee37008f0d766fd36ee4be4cebf0fb50`, re-checked as "Re-checking against newer firmware" in `docs/development.md` describes. The harness and the `device.json` checker take over what changed in the code they model: the four paging modes and the template variables 2.0.0 added, URL escaping, server paths in a `url_path` answer, the reader's failed-download detail, the token file's size check on save, the relay's 64 KB cap, `/api/fetch` errors and a server that ignores `Range`, `/delete` of hidden files, Library's book-file rule, and `registerPlugin` called while the script runs.
- **The reader's lists ask for 17 books.** The four list URLs say `limit=17` instead of `limit={limit}`. CrossPoint then pages them by the server's page number and reads the 17th book as a sign that a next page exists, as at the old pin. The requests Litres sees don't change, and "Next Page" again shows only while more books follow.
- **Oldest firmware in the README.** A new section says the plugin needs CrossPoint 2.0.0 or later, where the reader and the web UI show the version, what happens on older firmware, and how to turn plugins on. The web UI card is on the **Plugins** page. Since 2.1.0 a failed download also shows Litres' HTTP status, and the README says so.
- **Simulator pin.** `SIMULATOR_COMMIT` moves to `841f1db957b4210a9807fb6f4d8fdaef4fd499e5`, crosspoint-simulator's `main` on 2026-12-21, which builds 2.1.0 and has #48. `software-renderer.patch` stays, rebased onto the new pin: the simulator still has no software-renderer fallback. No other patch is needed: `main-loop-handlers.patch` never reached `main`.
- **The simulator check** turns plugins on in the simulated reader's settings, opens the card at `/plugins#litres-dev`, and loads the page only once, as `fix-simulator-request-race` planned (`4e8f873` on `fix/simulator-request-race`). It passes ten runs in a row at the new pins, with no lost request. `npm run simulator` turns plugins on too.
- **`fix-simulator-request-race` goes.** Its folder is removed: it never shipped, so there is nothing to archive, and upstream fixed the race it was for. What is still worth having of it is here: the single page load in the check, and its `simulator-check` delta, adapted. The PR closes #16. Its branches stay as they are.
- **Docs.** `docs/development.md` names the new pins and drops what it says about pre-release firmware and the simulator losing requests. `docs/updating-dev-dependencies.md` lists the two pins. The tests that hold the docs to the pins also check the new places.
- The plugin goes to 0.11.0, since `device.json` and `plugin.js` change.

## Capabilities

### New Capabilities

- `supported-firmware`: the README names CrossPoint 2.0.0 as the oldest firmware the plugin supports, says where to check the version, what older firmware does, and how to turn plugins on; and the repository's checks model a CrossPoint release no older than that.

### Modified Capabilities

- `plugin-settings`: the developer switch is `/plugins#litres-dev`, on the web UI's Plugins page, where the card now is.
- `simulator-check`: the setup builds a CrossPoint release; the check turns plugins on in the simulated reader and opens the card once, at `/plugins#litres-dev`, without loading it again.

## Impact

- `test/harness/` and its tests, `litres/device.json`, `litres/plugin.js` (comments), `litres/manifest.json` (0.11.0), `litres/README.md`, `dev/simulator/` (`lib.mjs`, `check.mjs`, `run.mjs`, `software-renderer.patch`), `test/simulator.test.mjs`, `docs/development.md` and `docs/updating-dev-dependencies.md`.
- Removes `openspec/changes/fix-simulator-request-race/`. Closes #16.
- No Litres API change: the reader's requests are the same as before on the wire.
- The next `npm run simulator:setup` fetches the new pins and rebuilds from scratch.
- Readers on firmware before 2.0.0 aren't supported: 1.6.5 and older have no plugin system at all. A `develop` build from between the plugin system's merge and 2.0.0 still pages the lists as before with `limit=17`.

## Roadmap position

Not scheduled before. Depends on `move-library-refresh-upstream` (done), whose firmware fix 2.0.0 carries, and on `exclude-pdf-books` (done, 0.10.0), whose list URLs it edits. Replaces `fix-simulator-request-race`. Lands after `rename-to-litres-crosspoint` and before `add-ci`. `drop-archive` also takes 0.11.0: whichever of the two lands second takes the next minor version.
