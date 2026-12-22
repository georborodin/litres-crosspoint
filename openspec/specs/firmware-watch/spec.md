# firmware-watch Specification

## Purpose

Tells the developer when CrossPoint publishes a release that the pinned firmware, which the test harness and the simulator model, doesn't contain yet. It opens one issue per release with the re-check prepared, and leaves moving the pin to a pull request.

## Requirements

### Requirement: An issue for each release past the pin
Once a day, and whenever the developer starts it by hand, the watch SHALL open an issue for each CrossPoint release, pre-releases included, that has commits the pinned commit lacks, is newer than every release the pin contains, and has no issue yet, open or closed. It SHALL read the pin from `test/harness/firmware.mjs`.

#### Scenario: New release
- **WHEN** CrossPoint publishes a release with commits the pin lacks
- **THEN** the next run opens an issue titled `Check the plugin against CrossPoint <version>`, labelled `firmware-release`

#### Scenario: Pre-release
- **WHEN** CrossPoint publishes a pre-release, such as 2.2.0rc, with commits the pin lacks
- **THEN** the next run opens an issue for it, which says it is a pre-release

#### Scenario: Release the pin contains
- **WHEN** a release, such as 2.1.0, is the pinned commit or one of its ancestors
- **THEN** no issue opens for it

#### Scenario: Older release off the pin's line
- **WHEN** the pin contains 2.1.0, and the older pre-release `v1.5.0-rc-4` has a commit of its own that the pin lacks
- **THEN** no issue opens for `v1.5.0-rc-4`

#### Scenario: Issue already opened
- **WHEN** a release already has an issue, open or closed
- **THEN** no run opens another one for it

#### Scenario: Several new releases
- **WHEN** two releases past the pin have no issue yet
- **THEN** one run opens an issue for each, the older release first

#### Scenario: Pin moved
- **WHEN** a pull request moves `FIRMWARE_COMMIT` to a newer release's commit
- **THEN** once it is on `main`, the watch compares releases with the new pin, with no change to the watch

### Requirement: Release tags in any of CrossPoint's forms
The watch SHALL read a release's version from its tag, with or without a leading `v`, and with or without a pre-release suffix such as `rc`, `-rc-4` or `-rc.1`. A pre-release SHALL count as older than the release of the same three numbers. The issue's title SHALL name the version without the `v`.

#### Scenario: Tag with a v
- **WHEN** the pin contains the release tagged `v2.2.0`, and a release is tagged `2.2.1`
- **THEN** the watch counts `2.2.1` as newer, and its issue's title names 2.2.1

#### Scenario: Pre-release and its release
- **WHEN** releases tagged `2.2.0rc` and `2.2.0` are both past the pin
- **THEN** the watch opens an issue for each, `2.2.0rc` first

#### Scenario: Issue titled with a v
- **WHEN** an issue titled `Check the plugin against CrossPoint v2.2.0` exists, and the release's tag is `2.2.0`
- **THEN** no run opens another issue for it

### Requirement: The re-check prepared in the issue
The issue SHALL name the release's tag and commit, and link to the release and to its comparison with the pinned commit. It SHALL list which of the files that the re-check in `docs/development.md` diffs have changed, give the re-check's diff commands from the pin to the release's commit, and link to that section. It SHALL NOT copy the release's notes.

#### Scenario: Watched files changed
- **WHEN** a release changes `src/util/PluginHttp.cpp` and files the re-check doesn't diff
- **THEN** the issue lists `src/util/PluginHttp.cpp` and none of the others

#### Scenario: Watched file removed
- **WHEN** a release no longer has a file the re-check diffs
- **THEN** the issue lists that file as removed

#### Scenario: SDK moved
- **WHEN** a release moves the `freeink-sdk` submodule
- **THEN** the issue gives the submodule's commit at the pin and at the release, lists which of its watched files changed, and gives the command that diffs them

#### Scenario: No watched file changed
- **WHEN** a release changes none of the watched files
- **THEN** the issue says so, and still gives the diff commands and the link to the re-check

#### Scenario: Unexpected text in a release
- **WHEN** a release's tag contains shell or Markdown syntax
- **THEN** the issue shows it as text, its commands name commits rather than the tag, and nothing runs it

### Requirement: Watched files read from the docs
The watch SHALL look for exactly the files that the re-check's diff commands in `docs/development.md` name, for the firmware and for `freeink-sdk`, reading them on every run. It SHALL fail, naming the section, when it can't find either command.

#### Scenario: File added to the docs
- **WHEN** a pull request adds a firmware file to the re-check's diff command
- **THEN** once it is on `main`, the watch looks for that file too, with no change to the watch

#### Scenario: Diff commands missing
- **WHEN** "Re-checking against newer firmware" has no diff command the watch can read
- **THEN** `npm test` fails and names the section

### Requirement: The watch can only add issues
The watch SHALL run only on its schedule and when started by hand, never for a pull request or a push. Its token SHALL be able to read the repository's contents and write issues, and nothing else. It SHALL use no secrets and keep no credentials in its checkout.

#### Scenario: Pull request
- **WHEN** a pull request is opened or updated
- **THEN** the watch doesn't run

#### Scenario: More permissions
- **WHEN** the watch's workflow asks for any permission beyond reading contents and writing issues
- **THEN** `npm test` fails and names the permission

### Requirement: Watch runnable locally
`npm run firmware-watch` SHALL print the releases past the pin and the issue each would get, and SHALL open none.

#### Scenario: Local run
- **WHEN** the developer runs `npm run firmware-watch`
- **THEN** it lists the releases past the pin with the issue each would get, and no issue opens

### Requirement: Watch explained in the development docs
"Re-checking against newer firmware" in `docs/development.md` SHALL say that the watch opens an issue for each release past the pin, that the pin moves to a release's commit in a pull request that references the issue, how to run the watch by hand, and how to turn it back on if GitHub turns it off.

#### Scenario: Reading the docs
- **WHEN** a developer reads "Re-checking against newer firmware"
- **THEN** it names the watch's issue, says the pin moves to a release's commit in a pull request that references it, gives `npm run firmware-watch` and the manual start, and says how to turn the watch back on
