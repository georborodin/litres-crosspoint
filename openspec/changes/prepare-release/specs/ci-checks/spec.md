# Spec Delta

## MODIFIED Requirements

### Requirement: Plugin version raised with every shipped change
On a pull request, when a file under `litres.crosspoint-plugin/` other than its `README.md` and `README.ru.md` is added, changed, removed or renamed relative to the base branch, the checks SHALL fail unless the version in the folder's `manifest.json` is the next version after the base branch's: one part raised by one, and the parts after it set to 0. Versions SHALL compare part by part, as numbers. A base branch without that manifest SHALL accept any version.

#### Scenario: Plugin changed without a new version
- **WHEN** a pull request changes `litres.crosspoint-plugin/plugin.js` and leaves the version at 0.10.0, as it is on the base branch
- **THEN** the plugin version check fails, names `litres.crosspoint-plugin/plugin.js`, and names 0.10.1, 0.11.0 and 1.0.0 as the versions that would pass

#### Scenario: Plugin changed with a new version
- **WHEN** a pull request changes `litres.crosspoint-plugin/device.json` and raises the version from 0.10.0 to 0.11.0
- **THEN** the plugin version check passes

#### Scenario: Each part raised
- **WHEN** the base branch has 1.2.3, and a pull request changes a plugin file and has 1.2.4, 1.3.0 or 2.0.0
- **THEN** the plugin version check passes

#### Scenario: Versions compared as numbers
- **WHEN** the base branch has 0.9.0, and a pull request changes a plugin file and has 0.10.0
- **THEN** the plugin version check passes

#### Scenario: Version skipped
- **WHEN** the base branch has 0.10.0, and a pull request changes a plugin file and has 0.12.0
- **THEN** the plugin version check fails and names 0.10.1, 0.11.0 and 1.0.0 as the versions that would pass

#### Scenario: Two parts raised
- **WHEN** the base branch has 0.10.0, and a pull request changes a plugin file and has 0.11.1
- **THEN** the plugin version check fails

#### Scenario: Version lowered
- **WHEN** a pull request sets a version lower than the base branch's
- **THEN** the plugin version check fails

#### Scenario: File moved out of the plugin
- **WHEN** a pull request moves a file from `litres.crosspoint-plugin/` to another folder
- **THEN** the move counts as a change to the plugin and needs a new version

#### Scenario: Base branch moved on
- **WHEN** another pull request raised `main` to 0.11.0 after this one raised its version from 0.10.0 to 0.11.0
- **THEN** once rebased onto `main`, this pull request fails the plugin version check until its version is the next one after 0.11.0

#### Scenario: Push to main
- **WHEN** the checks run for a push to `main` or for another workflow
- **THEN** the plugin version check doesn't run

#### Scenario: No manifest on the base branch
- **WHEN** the base branch has no `litres.crosspoint-plugin/manifest.json`, as before the plugin's folder got that name, and a pull request adds it with the version 0.14.0
- **THEN** the plugin version check passes, and says that the base branch has no version to compare with

### Requirement: README changes need no new version
A pull request whose only changes under `litres.crosspoint-plugin/` are to its `README.md` and `README.ru.md` SHALL pass the plugin version check with the version unchanged.

#### Scenario: README only
- **WHEN** a pull request changes only `README.md`, only `README.ru.md` or only the two of them under `litres.crosspoint-plugin/`
- **THEN** the plugin version check passes with the version as it is on the base branch

#### Scenario: README and a plugin file
- **WHEN** a pull request changes `litres.crosspoint-plugin/README.md` and `litres.crosspoint-plugin/plugin.js`
- **THEN** the plugin version check needs a new version, as for `litres.crosspoint-plugin/plugin.js` alone

#### Scenario: Nothing under litres
- **WHEN** a pull request changes nothing under `litres.crosspoint-plugin/`
- **THEN** the plugin version check passes

### Requirement: Only the project's own paths tracked
The checks SHALL fail when a tracked file lies outside the project's top-level folders and files: `.claude/`, `.github/`, `dev/`, `docs/`, `litres.crosspoint-plugin/`, `openspec/`, `test/`, `LICENSE`, `README.md` and `package.json`. The failure SHALL name the files.

#### Scenario: Stray file at the root
- **WHEN** a pull request adds `notes.md` at the repository root
- **THEN** the tracked-paths check fails and names `notes.md`

#### Scenario: Stray folder
- **WHEN** a pull request adds files under a new top-level folder, such as `scratch/`
- **THEN** the tracked-paths check fails and names the files

#### Scenario: New top-level entry on purpose
- **WHEN** a pull request adds a new top-level file and adds it to the check's list of the project's paths
- **THEN** the tracked-paths check passes

### Requirement: Same checks locally
`npm run ci` SHALL run the plugin version, tracked-paths and OpenSpec checks on the developer's machine as the workflow runs them, and report every check that fails. The plugin version check SHALL compare with `origin/main` unless the developer names another base. The OpenSpec check SHALL run only with the CLI version the workflow installs.

#### Scenario: Before pushing
- **WHEN** the developer runs `npm run ci` on a branch that changes `litres.crosspoint-plugin/plugin.js` without raising the version above `origin/main`'s
- **THEN** it fails as the pull request's checks would, and names `litres.crosspoint-plugin/plugin.js`

#### Scenario: Several checks fail
- **WHEN** two of the checks fail
- **THEN** `npm run ci` reports both, not only the first, and exits with a non-zero status

#### Scenario: Another base
- **WHEN** the developer names another base for the plugin version check
- **THEN** the check compares the version and the changed files with that base

#### Scenario: Another OpenSpec CLI
- **WHEN** the `openspec` on the developer's PATH is another version than the workflow's, or there is none
- **THEN** the OpenSpec check fails, names both versions, and gives the command that installs the workflow's
