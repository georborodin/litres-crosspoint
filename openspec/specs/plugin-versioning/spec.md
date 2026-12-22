# plugin-versioning Specification

## Purpose

Says what the plugin's version tells the people who use it. Every change that ships to readers raises one part of the version, chosen by what the change means for a reader, so an update's number says whether it asks anything of them.

## Requirements

### Requirement: Three numbers, nothing else
The version in `litres/manifest.json` SHALL be MAJOR.MINOR.PATCH: three numbers without leading zeros, with no prefix or suffix. The plugin SHALL have no pre-release versions, since the firmware never offers an update to one.

#### Scenario: Pre-release suffix
- **WHEN** `litres/manifest.json` has the version `1.1.0-rc.1`
- **THEN** `npm test` fails

#### Scenario: Leading zero
- **WHEN** `litres/manifest.json` has the version `0.07.0`
- **THEN** `npm test` fails

### Requirement: MAJOR when readers have to act
A shipped change SHALL raise MAJOR when a reader has to act after the update, or loses something the previous version kept: signing in again, choosing the Litres site again, books landing in another folder or under another file name, or the plugin needing firmware the previous version didn't.

#### Scenario: Downloads renamed
- **WHEN** a change alters the file name downloaded books get, on 1.1.0
- **THEN** it raises the version to 2.0.0, since a book downloaded again lands next to its old copy

#### Scenario: Newer firmware needed
- **WHEN** a change uses a firmware feature that the firmware the previous version needed doesn't have
- **THEN** it raises MAJOR

#### Scenario: Signing in again
- **WHEN** a change makes every reader sign in again after the update
- **THEN** it raises MAJOR, even if it also adds a feature

### Requirement: MINOR for something new to do
A shipped change that doesn't raise MAJOR SHALL raise MINOR when it adds something a reader can do, such as a list, search, a setting or a Litres site.

#### Scenario: New list
- **WHEN** a change adds a list to the reader, on 1.0.1
- **THEN** it raises the version to 1.1.0

#### Scenario: A feature and a fix
- **WHEN** a change adds search and fixes a list's sorting
- **THEN** it raises MINOR

### Requirement: PATCH for everything else
A shipped change that raises neither MAJOR nor MINOR SHALL raise PATCH: fixes and wording, with the same features and the same files on the card.

#### Scenario: A fix
- **WHEN** a change fixes a download error and changes nothing else readers see, on 1.0.0
- **THEN** it raises the version to 1.0.1

### Requirement: 1.0.0 is the first public release
The version SHALL stay below 1.0.0 until the first public release, which SHALL ship as 1.0.0. Below 1.0.0, a change that would raise MAJOR SHALL raise MINOR instead.

#### Scenario: Before going public
- **WHEN** a change before the public release alters the file name downloaded books get, on 0.10.0
- **THEN** it raises the version to 0.11.0

#### Scenario: Going public
- **WHEN** the first public release ships
- **THEN** its version is 1.0.0

### Requirement: Scheme explained in the development docs
`docs/development.md` SHALL describe the scheme in a "Plugin versions" section: when to raise each part, with an example of each; that the version stays below 1.0.0 until the public release; that versions have digits only; and that the pull request check accepts only the next version.

#### Scenario: Reading the docs
- **WHEN** a developer reads the "Plugin versions" section of `docs/development.md`
- **THEN** it says when to raise MAJOR, MINOR and PATCH with an example of each, names 1.0.0 as the first public release, says versions have digits only, and says the check accepts only the next version
