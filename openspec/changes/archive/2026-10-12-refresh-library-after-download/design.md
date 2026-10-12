# Design

## Context

What the firmware does, at the pin (`26ccbe2`) unless noted:

- **When Library rebuilds.** On entry, Library rebuilds its index, `/.crosspoint/library.idx`, when `/.crosspoint/library.dirty` exists, when the index can't be opened, or when it was built with the other "use metadata" setting (`LibraryListActivity.cpp`). Otherwise entering Library is instant and shows what the index holds. A successful build deletes the marker. A failed one leaves it, so the next entry tries again. Nothing reads the marker's contents. `develop` at `5789260` (2026-10-11) has the same path and the same check.
- **What a rebuild keeps.** It reconciles with the previous index: a book whose path, size and file time are unchanged keeps its metadata and its place in Recent. New books are added, and with "use metadata" on, the default, their EPUB metadata is read. With nothing changed, the index file stays as it was.
- **Who creates the marker.** The OPDS browser after a download, and the web server's upload handlers after a book file (`.epub`, `.txt`, `.md`, `.xtc`). Not `PluginCatalogActivity` after a catalog download, and not `/api/fetch` or `/api/plugin-fs`.
- **`download.sidecar`** in `device.json` is `{path, body}`, and the firmware writes it only when both are non-empty. After a download succeeds, it substitutes the item fields, `{md5}` and `{dest}` into both, checks the path with `isPluginPath` (absolute, no `..`, no credential store), and writes the body with `Storage.writeFile`. That happens after the file is in place and its cache cleared, and before the `book_downloaded` event. A failed write is only logged. A manifest has one sidecar.
- **`api.writeFile(path, base64)`** is `POST /api/plugin-fs?plugin=<name>&path=<path>` with the bytes as a multipart file part. The path must pass `isPluginPath`. The device refuses an empty body and anything over 256 KB, and writes `<path>.tmp` before renaming it over the path. The harness's `writeFile` (`test/harness/device-api.mjs`) checks the same.
- **The card's send** (`sendBook` in `litres/plugin.js`) requests one link, then saves the file with `api.fetchToSd`, once more after `RETRY_WAIT` if that fails. If the library is still the one it started with, the book is then marked as on the reader. The card reads files on the SD card up to `READ_TRIES` (3) times, `READ_WAIT` (1 s) apart, because the device's web server can drop a request. Its writes of the settings and the session aren't retried.
- **The simulator check** starts each step's simulator at the home screen and presses keys at fixed times. With no book opened, the home menu is Browse Files, Library, Plugins, File Transfer, Settings, in that order, in the default theme. The simulated SD card is the run's `sd/fs_`. The check looks at the fake's request log and the files on the card, not at pixels.
- **The index file.** CLX1, the index format, stores each book's file name, without its folder, as plain bytes in its name blob (`docs/file-formats.md` in the firmware).

`add-web-library` left the marker out on purpose, as a job for the firmware (its design, Non-Goals). This change does it in the plugin until `move-library-refresh-upstream` lands. See proposal.md for why.

## Goals / Non-Goals

**Goals:**

- One marker from both sides, created only once the book's file is in place.
- Nothing new for the user to do or see. Library simply lists the book.
- A check that fails if the plugin stops marking the index: an index in place, without the new book, before each Library visit.

**Non-Goals:**

- The firmware fix. That is `move-library-refresh-upstream`.
- Books put on the card before this change. Library lists them after the next download or send, since a rebuild walks the whole card, or after **Refresh library**. The plugin hasn't been released.
- The home screen's cover grid, in the theme that has one. It fills itself from the same index, which it builds only when it is missing, so it shows a new book only once Library has been opened.
- Telling the user on the card that the marker couldn't be written (decision 3).
- Clearing the reader's cache for a book the card replaces. That is `explain-download-again`.
- Making room for `add-book-sidecar` in `download.sidecar` (decision 6).

## Decisions

### 1. The firmware's marker

| | How Library learns of the book | Cost |
|---|---|---|
| A. Create `/.crosspoint/library.dirty` | the next entry rebuilds, reconciling with the index in place | one small file, which the rebuild deletes |
| B. Delete or spoil `library.idx` | the next entry builds from nothing | every book's metadata read again, and the plugin overwriting a file only the firmware should write |
| C. The README alone, as today | **Refresh library** by hand | the user's trouble |

**The plugin uses A.** It is the firmware's own way to say the card has changed, and the one it uses after OPDS downloads and uploads. B destroys what a rebuild keeps. C is what this change replaces.

### 2. On the reader: `download.sidecar`

`device.json` gets `"sidecar": { "path": "/.crosspoint/library.dirty", "body": "litres" }`.

- The firmware writes the sidecar only after a download succeeds, with the file in place, which is what `reader-downloads` asks for. A failed download writes none.
- The path has no placeholders, so every book creates the same marker. `isPluginPath` accepts it.
- The body is fixed, and the card writes the same: the firmware writes no sidecar without a body, the device refuses an empty `api.writeFile`, and Library only looks for the file. `{dest}` would record the last book that marked the index, but nothing would read it.
- When the write fails, the firmware only logs it, and the reader still says the download finished. **Refresh library** remains the way out, as the README says.
- Nothing else in `device.json` can write a file. `book_downloaded` events are requests to a server.

### 3. On the card: a write after each saved file

`sendBook` writes the marker with `api.writeFile` once the file is saved, after the second try if there was one, and before it checks whether the library is still current.

- **After every saved file.** That includes "Send again", as the firmware marks after every upload of a book. The book's file is on the card even when the user signed out during the transfer, so the write comes before the check that skips the rest for a dropped library.
- **Once per send, not once per queue.** Leaving the page stops the queue, and the books saved by then still need the marker. It is one small request per send.
- **Tried up to `READ_TRIES` times, `READ_WAIT` apart**, when the device refuses the write or doesn't answer. Writing the marker twice does no harm, and a lost marker leaves Library quietly out of date. The card already retries its reads against dropped requests, and in the simulator this write is the one most exposed to the race (decision 7).
- **Awaited inside the send**, so the next book's link is requested once the marker is written or given up. That adds at most about two seconds, only when the writes fail.
- **A write that fails every time is silent.** The row says "On the reader." because the book is. The README's fallback covers the rest.
  - A note on the row, such as "Library lists it after Refresh library", would add a state for a failure a real reader should hardly ever have. It can come later if it turns out not to be rare.
  - Failing the send would be wrong: the book is there, and sending it again would use another download.
- The path is a constant, `LIBRARY_MARKER`, next to `DEST_DIR`, with a comment naming the firmware's file and what it does.

### 4. The README

- "Downloading books" says that the book shows in **Library** the next time Library is opened, and in **Browse Files**, in the Litres folder.
- "Finding sent books on the reader" says that sent books show in **Browse Files** right away and in **Library** the next time it is opened.
- The steps for **Refresh library** stay as they are (move down to a book, hold the button that opens it, choose **Refresh library**; on the tabs, holding reverses the sort; on a touch screen, the refresh button), written once, as what to do when Library doesn't list a book. The other section points to them.
- The README doesn't name the marker. `test/manifest.test.mjs` requires every file name the README puts in backticks to exist in `litres/`, and users don't need it.

### 5. The simulator check

Three steps are new, and two existing ones check more. In a full run the order is: reader sign-in, reader lists, **Library before downloads**, reader download, **Library after the download**, web UI sign-out, reader after the web UI sign-out, web UI sign-in, web UI library, web UI send, **Library after the send**, reader opens to the lists. `--reader-only` runs the first two Library steps.

- **Library before downloads.** The check writes an EPUB the fake serves, for a book the check never downloads or sends, to the card's root, outside `/Litres`, so the card's view of the reader doesn't change. Then it opens Library: from the home screen one `DOWN` and `ENTER`, a screenshot once Library shows, and `QUIT`. It passes when `fs_/.crosspoint/library.idx` exists and holds that book's file name, and there is no marker.
  - The other book makes the index plainly real. Whether the firmware writes an index for a card with no books, and accepts it later, wasn't checked, and the check doesn't need to depend on it.
- **reader download** also requires the marker, and an index that still doesn't hold the downloaded book's file name.
- **Library after the download** opens Library the same way, and passes when the index holds both file names and the marker is gone.
- **web UI send** also requires that there was no marker before the send and is one after it, and that the index doesn't hold the sent book's file name yet.
- **Library after the send** passes when the index holds the sent book's file name and the marker is gone.
- **Why this proves the rebuild.** Library also rebuilds for a missing or unreadable index, or a changed metadata setting. Right before each visit the index is in place, without the new book, and the check changes no setting. So the marker is what makes Library list the book.
- **Reading the index.** The check looks for the UTF-8 bytes of the book's file name in `library.idx`, which works because the name blob stores names as plain bytes. That is a check of what Library shows, from a file rather than from pixels, as the check does elsewhere. Parsing the records would follow the format's every version for no gain. The rebuild's "reconciled" log line would serve as well, but a file format the firmware documents is steadier than a log message. A failure message can still quote that line from the step's log.
- **Timing.** The visits use fixed key times like the other reader steps, with `QUIT` a few seconds after Library opens. Rebuilding an index of three small books should take well under a second, which the first run confirms from the step's log. The three steps should add about 25 seconds to a run.

### 6. The sidecar slot

`device.json` has one `download.sidecar`, with one path. `add-book-sidecar` needs it for `{dest}.meta.json`, so the reader can't write both files.

- If `add-book-sidecar` takes the slot, books downloaded on the reader show in Library only after **Refresh library**. Books sent from the card still show up on their own.
- If this change keeps it, `add-book-sidecar` gets the sidecar of a book downloaded on the reader only from the card, when the card next loads the library and writes the sidecars that are missing.
- Choosing is up to `add-book-sidecar`, when it is scheduled. Its issue records the conflict. `move-library-refresh-upstream` ends it.
- A test holds `device.json`'s sidecar path to the marker's (decision 8). Whichever change takes the slot fails that test, and has to update this change's requirement in `reader-downloads` on purpose.

### 7. The simulator's request race

- **Where it bites.** The device reads `plugin` and `path` for `/api/plugin-fs` from the query string. In the simulator, a request that arrives within a few milliseconds of its WebSocket server restarting, which happens after each relay and fetch, can lose them. The device then answers 400, "bad path", and writes nothing. The card sends the marker right after the transfer's last `/api/fetch`, so the write is exposed on every send.
- **Covered by the second try**, which comes a second later (decision 3), outside that window.
- **Not exposed:** the reader's marker, which takes no web request, and the Library steps, which don't use the web UI.
- The check itself retries nothing, as `fix-simulator-request-race` intends. Until that lands, the other web UI steps fail as often as they do today: in `enrich-web-library`'s runs the check passed one time in five, each failure a lost request.
- Once the race is fixed, the card keeps its second try, like its reads.

### 8. Firmware facts in the repository

- `test/harness/firmware.mjs` records `LIBRARY_MARKER = '/.crosspoint/library.dirty'`, citing `LibraryBuilder.cpp` and `LibraryListActivity.cpp`. The tests of both sides use it, and hold `device.json`'s sidecar path and `plugin.js`'s constant to it.
- "Re-checking against newer firmware" in `docs/development.md` adds `lib/LibraryIndex/LibraryBuilder.cpp` and `src/activities/library/LibraryListActivity.cpp` to the files it compares, and says what to look for: the marker's path, that Library rebuilds when it exists, and whether the firmware now creates it after plugin downloads and `/api/fetch`, which is when `move-library-refresh-upstream` can drop this workaround.

## Risks / Trade-offs

- [The marker is internal to the firmware, and a newer firmware could rename it or stop rebuilding because of it] → The re-check list names the Library's sources, and the simulator check fails when the pin moves to such a firmware. `move-library-refresh-upstream` makes the firmware own the job.
- [A marker write fails on a real reader] → Library misses the book, silently. The README's **Refresh library** steps cover it.
- [Opening Library after a download now takes a rebuild] → It is what the firmware does after an OPDS download or an upload. The rebuild walks the card behind "Reading your books..." and reads the metadata of new books only. Several downloads in a row still make one rebuild, since there is one marker.
- [The cover grid on the home screen lags behind] → It shows a new book once Library has been opened. Out of scope (Non-Goals).
- [The key presses are timed] → On a slow machine Library may still be rebuilding when the step quits. The step then fails, naming itself, and its screenshot shows "Reading your books...".
- [The sidecar slot] → Decision 6.
- [The simulator's request race] → Decision 7.

## Migration Plan

Nothing to migrate: no release has the plugin. Reverting the change leaves at most a marker on a card, which the next Library visit deletes.
