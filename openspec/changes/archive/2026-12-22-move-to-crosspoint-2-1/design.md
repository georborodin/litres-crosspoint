# Design

## Context

**The pins today.** `FIRMWARE_COMMIT` is crosspoint-reader `develop` at `83f9cc0` (2026-10-16), and `SIMULATOR_COMMIT` is crosspoint-simulator `main` at `a4397d2` (2026-10-20), with `software-renderer.patch`.

**CrossPoint's releases since.** 1.6.5 (2026-09-27) predates the plugin system, which was merged on 2026-09-30: it has no `PluginCatalogActivity` and no plugin endpoints. Then:

| Release | Date | Tag | Commit | From `83f9cc0` |
|---|---|---|---|---|
| 2.0.0 | 2026-11-01 | lightweight | `42d58daaabcf469a2e5e1ba871714fb9dcf51d29` | 124 commits ahead, none behind |
| 2.1.0 | 2026-12-15 | lightweight | `67cd59b8ee37008f0d766fd36ee4be4cebf0fb50` | 301 commits ahead, none behind |

Both tag refs point at commits, not tag objects. 2.0.0 contains `09fedb9`, the Library fix `move-library-refresh-upstream` relied on (crosspoint-reader#3997). `freeink-sdk` moves from `55032b4` to `5e94fe7` at 2.0.0 and `f588436` at 2.1.0.

**The re-check, `83f9cc0` to 2.1.0**, of the files "Re-checking against newer firmware" names, plus the plugin docs and the new `PluginCatalogPaging.h`. Each change is marked with the release that brought it.

- *Paging* (`PluginCatalogPaging.h`, 2.0.0, crosspoint-reader#4195 and #4221). A JSON browse request pages by the variables its URL, body and headers use. `{offset}`: rows from an offset, `{limit}` = `page_size` + 1. `{page}` without `{limit}`: the server's page, and a row past `page_size` shows "Next Page". `{page}` with `{limit}`: `{limit}` = `page_size`, and every full page shows "Next Page". Neither: one static list, paged locally. Server-paged rows without a title still count toward the page. At `83f9cc0`, `{limit}` was always `page_size` + 1. The reader's four lists use `page={page}&page_size=16&limit={limit}`, so from 2.0.0 on they ask Litres for 16 books and show "Next Page" after any full page: a list of 16 books gets an empty second page.
- *Templates* (`PluginCatalogActivity::substituted`, 2.0.0). New variables, in this order after `{cfg.KEY}`: `{firmware_family}` (`crosspoint`), `{firmware_version}`, `{plugin_capabilities}`, `{plugin_api}` (1), then `{page}`, `{limit}`, `{offset}`, `{list_id}` and `{list_id_enc}`, `{query}`, `{query_raw}`, the item fields, then `{id_enc}`, `{title_enc}`, `{author_enc}` and `{url_enc}`. Before any request goes out, `pluginhttp::escapeUrl` percent-encodes every byte of its URL that is a space, a control character or not ASCII (crosspoint-reader#4196).
- *Lists*. A list may carry an `id`, `notice` and `requires`, and `browse.lists_url` fetches more lists. A catalog with exactly one list opens it without the picker. The plugin uses none of these, and has four lists.
- *Downloads* (`downloadBook`). A `url_path` answer that is a server path (`/x`, not `//x`) is joined to the download request's origin and fetched with the download headers (2.0.0, crosspoint-reader#4273). A full URL still gets none: Litres answers with a full URL. The file URL is escaped. A failed download shows "HTTP <status>", plus the `error` or `message` string of a JSON answer to the `url_path` request, cut to 120 bytes (2.1.0, crosspoint-reader#4199). Litres' `error` is an object, so the reader shows only the status. Library's marker is still created after the file, as `move-library-refresh-upstream` modelled.
- *Sign-in* (`PluginHttp.cpp`). The device-code steps are unchanged. Saving the token now refuses a token file over 2 KB, the size the reader reads back, and writes through `Storage.writeFile` (2.1.0, crosspoint-reader#3956).
- *Requests* (`PluginHttp.cpp`, `HttpDownloader.cpp`, `SecureHttpClient.h`). Handshake before the headers, `User-Agent` still first, redirects for file GETs still at most 5 with headers kept to the starting origin. Every plugin request, download and `/api/fetch` still calls `setInsecure()`, so no certificate is verified yet.
- *`JsonListParser.cpp`*. A key over 128 bytes, more than 64 KB of captured field text, or a body cut short now fails the parse. Litres' keys and the three fields the reader reads are far below that.
- *The card's host* (`js/plugin-host.js`, which replaces `PluginHost.js.inc`). `registerPlugin` must be called while the script runs; a later call is ignored (2.1.0, crosspoint-reader#4285). `relay` is streamed and capped at 64 KB instead of 32 KB (2.1.0, crosspoint-reader#4289): a larger answer still throws with status 502. `fetchToSd` takes optional `{method, body}` (2.0.0, crosspoint-reader#4202), and from 2.1.0 throws as soon as `/api/fetch` answers with an `error`, with the device's result as `err.result` and the HTTP status in the message. At 2.0.0 a GET's non-2xx answer still ends in "made no progress".
- *`/api/fetch`* (`handleFetch`). A server that ignores `Range` past offset 0 no longer fails with "range unsupported": the device rewrites `.part` from that answer and finishes the whole body in that request (2.1.0, crosspoint-reader#4576). `status` is -1 when no answer came.
- *`/delete`*. Hidden names, starting with `.`, can be deleted; credential stores, `System Volume Information` and `XTCache` can't, as a "protected file" (2.0.0, crosspoint-reader#4031). `/download`, `/api/files` and `/api/plugin-fs` are unchanged for the card. `/api/files` lists hidden files only while the reader's **Show Hidden Files** is on.
- *Library* (`LibraryBuilder.cpp`, `LibraryListActivity.cpp`). Same marker path, created empty, deleted by a successful build, and the rebuild on entry while it exists. The book-file rule is stricter: no path part may be `System Volume Information` or `XTCache` (2.0.0), the first folder can't be `fonts`, `dictionaries`, `plugins`, `sleep` or `sleep-overlay`, in any case, and `My Clippings.txt` and `crash_report.txt` aren't books (2.1.0, crosspoint-reader#4373). `.xtch` counted already at `83f9cc0`, which the harness missed. `/Litres/*.epub` stays a book.
- *Where plugins live in the UI.* **Settings → Connectivity → Plugins** turns the plugin system on and off (2.0.0, crosspoint-reader#3877). A settings file without the key turns it on when a plugin is installed, but a reader with no settings file at all, as after a fresh install, starts with plugins off. While off, Home has no **Plugins** and the plugin endpoints refuse. The cards moved from `/settings` to a new `/plugins` page (2.0.0, crosspoint-reader#4272), which doesn't use the page's hash, so `#litres-dev` still works there. The firmware version is in **Settings → System → About**, and on the web UI's home page.
- *Home, the plugin picker and File Transfer.* With plugins on, Home lists Browse Files, Library, Plugins, File Transfer and Settings, as before. The plugin picker lists an entry to install Plugin Hub first, ahead of the installed plugins, unless Plugin Hub is installed or the entry was hidden (`pluginHubPromptHidden`). File Transfer still has Create Hotspot third.

**2.0.0 to 2.1.0, for the plugin.** Nothing the plugin needs. 2.1.0 adds: the 64 KB streamed relay (the card's relays are small answers, and its large ones go through `/api/fetch`), `registerPlugin` while the script runs (`plugin.js` calls it at once), the reader's HTTP status on a failed download, the token file's 2 KB check on save (a Litres session is under 100 bytes), the `fetchToSd` error, the `Range` rewind, Library's stricter rule, list notices remembered across restarts, installed versions in the plugin picker, a jump menu on the Plugins page, and memory and TLS fixes.

**The simulator.** `a4397d2` builds neither release. crosspoint-simulator `main`, 28 commits on, is at `841f1db` (2026-12-21). It contains `d2dcc9d`, crosspoint-simulator#48 (2026-10-26): the web server's worker only reads a request, and `handleClient()` runs its handler on the firmware's main loop. That fixes the race `fix-simulator-request-race` was planned for. `841f1db` matches 2.1.0's `HalDisplay` (`displayWindow()` with `turnOffScreen`, and `displayGrayBuffer(bool)`). Its `HalDisplay::begin()` still asks only for an accelerated renderer, and `SDL_CreateWindow()` takes other arguments now, so `software-renderer.patch` no longer applies as it is. Its macOS and Linux samples still hold the two lines `simulatorEnvironment()` rewrites.

**`fix-simulator-request-race`** is a planned change on `main` (#16), never applied there. Part 1, `main-loop-handlers.patch`, the single page load in the check and their records were on the unmerged branch `fix/simulator-request-race`, deleted on 2026-12-23. Part 2, the upstream report, is moot: upstream merged its own fix the same week.

## Goals / Non-Goals

**Goals:**

- The harness, the `device.json` checker and the simulator model CrossPoint 2.1.0, and the docs name it.
- The reader's lists page exactly as before on every release from 2.0.0 on.
- The README says the plugin needs CrossPoint 2.0.0 or later, backed by the 2.0.0 to 2.1.0 diff and a check at 2.0.0.
- `npm run simulator:check` passes ten runs in a row at the new pins with no lost request, and no retry in the check.
- `fix-simulator-request-race` is closed, with what is still useful of it carried over.

**Non-Goals:**

- Using what 2.0.0 and 2.1.0 add for plugins: encoded item fields, dynamic lists, notices, item details, compatibility filtering, `fetchToSd` with a method. The harness substitutes their variables but models no more of them.
- Reading `/api/status` to warn about older firmware on the card. Firmware without the plugin system never loads the card.
- Firmware between `83f9cc0` and 2.0.0, or release candidates. They aren't releases users are offered.
- Other ways the check can fail, such as a key press that comes too early on a slow machine.

## Decisions

### 1. The firmware pin: the 2.1.0 release

`FIRMWARE_COMMIT` becomes `67cd59b8ee37008f0d766fd36ee4be4cebf0fb50`, the commit the `2.1.0` tag points at, and `firmware.mjs` names the release in `FIRMWARE_RELEASE`.

- **Why 2.1.0 and not 2.0.0:** 2.1.0 is the release CrossPoint offers today, so it is what a new user meets. The 2.0.0 to 2.1.0 diff above, and a run of the check at 2.0.0 (task 6.2), keep 2.0.0 covered.
- **Why a release and not `develop`:** users run releases, and "Re-checking against newer firmware" then compares two releases.
- "Re-checking against newer firmware" compares the pin with the newest release tag instead of `origin/develop`, and lists `PluginCatalogPaging.h` and `js/plugin-host.js` in place of `PluginHost.js.inc`.

### 2. The reader's lists ask for `limit=17`

| | Litres gets | A list of 16 books | Older `develop` builds |
|---|---|---|---|
| A. Keep `limit={limit}` | `limit=16` from 2.0.0 on | "Next Page" to an empty page | `limit=17` |
| B. `{offset}` | — | — | Litres has no offset parameter |
| C. `limit=17`, no `{limit}` | `limit=17` everywhere | no "Next Page" | `limit=17` |

**C:** with `{page}` and no `{limit}`, CrossPoint takes the server's page and shows "Next Page" when the answer holds more than `page_size` rows. `limit=17` with `page_size=16` asks Litres for exactly that, as `{limit}` did at `83f9cc0`. The requests stay as the fake, the contract check and the simulator check expect them, and `reader-catalog`'s "Exactly 16 books" holds again. A test holds every list URL at `page_size=16&limit=17` with `browse.page_size` 16, and no `{limit}` in it. Without that test, someone putting `{limit}` back would get A on every release.

### 3. The harness follows 2.1.0

In `test/harness/`:

- `firmware.mjs`: `FIRMWARE_RELEASE`, `RELAY_BODY_LIMIT` at 64 KB, `isLibraryBookFile()` with 2.1.0's rule (`.xtch` included), and `pagingOf()` and `limitFor()` as in `PluginCatalogPaging.h`.
- `device-json.mjs`: `render()` substitutes every variable in the firmware's order. The firmware identity variables take 2.1.0's values. `parseBrowseResponse()` takes the paging mode: a static list is paged locally by its titled rows, a server page counts untitled rows, and sized pages show "Next Page" when full. Requests go out through `escapeUrl()`. A `url_path` answer that is a server path is joined to the request's origin and fetched with the download headers. A failed download returns `failure`, the detail the reader shows. A token file over 2 KB isn't saved. A catalog with one list opens it without the picker.
- `device-api.mjs`: the 64 KB relay cap; `/api/fetch` rewrites `.part` when the server ignores `Range`; `fetchToSd` throws on a result with an `error`, with `err.result`, and refuses a method or body, which the harness doesn't model.
- `sandbox.mjs`: `/delete` deletes hidden names, and refuses credential stores and the two protected names as "protected file". `registerPlugin` counts only while the script runs.

**Alternative:** model only what the plugin uses today. But the harness reports any placeholder it doesn't know as left in the request, and a test of a future manifest would then fail for the wrong reason. Each item above is a few lines.

### 4. The README

A new section, "What you need", after "What it does":

- CrossPoint 2.0.0 or later, and Wi-Fi. The version is in **Settings → System → About**, and on the home page of the CrossPoint web UI.
- Older releases have no plugins: the reader shows no **Plugins**, and the web UI no Litres card.
- **Plugins** on the home screen needs **Settings → Connectivity → Plugins** on. A reader set up fresh has it off. A reader updated from firmware that had plugins keeps it on when a plugin is installed.

"In the web UI" and "Your whole library in the web UI" send the user to the **Plugins** page. "Downloading books" adds that from 2.1.0 on, "Download failed" comes with the HTTP status Litres answered with. The rest is unchanged: the lists page as before (decision 2), and Library behaves as it did at `83f9cc0`.

**Evidence for 2.0.0, and not 2.1.0:** 2.0.0 is the first release with plugins; the 2.0.0 to 2.1.0 diff adds nothing the plugin needs (Context); and the simulator check passes at 2.0.0 (task 6.2).

### 5. The simulator pin: `841f1db`

`SIMULATOR_COMMIT` becomes `841f1db957b4210a9807fb6f4d8fdaef4fd499e5`, `main`'s head, as `move-library-refresh-upstream` took `main`'s head. It builds 2.1.0 and has #48. `software-renderer.patch` is exported again from a clone at `841f1db`: the same three lines after `SDL_CreateRenderer()`, with the new context. No other patch.

**Alternative:** the oldest commit that builds 2.1.0. `841f1db` is that commit or close to it: it is the one that matches 2.1.0's `HalDisplay`.

### 6. Plugins on in the simulator

`lib.mjs` gets `enablePlugins(sdRoot)`, which `run.mjs` and `check.mjs` call next to `installPlugin()`. It writes `pluginsEnabled: 1` and `pluginHubPromptHidden: 1` into `fs_/.crosspoint/settings.json`, keeping any other key already there, and creates the file when it is missing or unreadable. Hiding Plugin Hub's entry keeps Litres the picker's first row, where the check's key presses expect it, and where a developer finds it by hand. The first trial run, without it, opened Plugin Hub's installer instead of Litres.

**Alternatives:** an empty settings file, which the firmware's migration turns on only because a plugin is installed, an indirection a reader of the check would have to know about; or turning it on with key presses, which would add timed steps to every simulator run.

### 7. The check opens the card once, at `/plugins#litres-dev`

`openCard()` loads `/plugins#litres-dev` once and waits up to 20 seconds for the card to show the fake's address, then fails naming what the card shows. This is `fix-simulator-request-race`'s single page load with the new page. The two paragraphs in "Running in the simulator" on mishandled and lost requests go.

Ten passing runs in a row are the bar, as `fix-simulator-request-race` set it: at the old pins without a fix, 4 of 9 passed, so ten in a row by chance is about 0.03%. A failure is looked into and fixed, and the count starts again.

### 8. Superseding `fix-simulator-request-race`

`openspec/changes/fix-simulator-request-race/` is removed in its own commit, which says why. It was never applied on `main`, so nothing is archived and no main spec has its requirements. Its `simulator-check` delta lives on in this change's delta, adapted: the main-loop scenarios now describe the pinned simulator, and the single page load is at `/plugins`. `main-loop-handlers.patch` and the upstream drafts aren't carried over. The PR says `Closes #16`. The branches `fix/simulator-request-race` and `docs/propose-fix-simulator-request-race` stayed until 2026-12-23.

### 9. The docs

- "Checking device.json", "Testing plugin.js" and "Running in the simulator" name 2.1.0 and the new commits, describe the paging modes and the rest of decision 3, and say how to turn plugins on in the simulator and that the card is at `/plugins`. "API address" and "Against production" use `/plugins#litres-dev`.
- `docs/updating-dev-dependencies.md` lists the firmware and the simulator in its table, and points to "Re-checking against newer firmware" for moving them.
- `test/simulator.test.mjs` holds that `docs/updating-dev-dependencies.md` names both pins, besides the existing checks on `docs/development.md`.

### 10. The version

The plugin goes to 0.11.0, since `device.json` and `plugin.js` change. `exclude-pdf-books` (#32) took 0.10.0 and has landed. `drop-archive` plans 0.11.0 too: whichever lands second takes 0.12.0.

## Risks / Trade-offs

- [The simulator's `main` moves on with `develop`, and a later setup at a newer pin may not build 2.1.0] → The pin is a commit, not a branch. Moving it is the next change's job, with the same checks.
- [A reader on 2.0.0 meets the 32 KB relay, `fetchToSd`'s older error and Library's 2.0.0 rule, which the harness no longer models] → The card's relays stay far below 32 KB, it treats every `fetchToSd` error alike, and `/Litres` is a book folder under both rules. The check at 2.0.0 (task 6.2) runs the card's whole flow there.
- [A developer's existing cache holds `a4397d2` and `83f9cc0`] → The setup fetches the new pins and discards edits in its checkouts, as before. The first build takes a few minutes.
- [Without the second page load, a failure that isn't the race shows] → It gets found and fixed, not retried.
- [The README can't know what a fork of CrossPoint does] → It speaks of CrossPoint's own releases.

## Migration Plan

Nothing to migrate on readers: the list requests are the same on the wire, and the plugin update installs `device.json` as usual. Developers run `npm run simulator:setup` once. Rolling back means reverting the change; the old cache can be rebuilt by the setup at the old pins.

## Open Questions

None. The choices left open by the brief are settled above: the pins (decisions 1 and 5), the paging fix (2), how far the harness follows 2.1.0 (3), how the simulator turns plugins on (6), and the version (10).
