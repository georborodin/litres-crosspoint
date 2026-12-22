# Proposal

## Why

Every check in this repository runs only on the developer's machine, and only when someone remembers to run it. OpenSpec validation is manual. Raising the plugin's version with every change that ships is a habit nobody checks, and a change merged without it reaches readers under a version number that already names other files.

Nothing says what the version's three parts mean, either. Every change so far has raised MINOR, from 0.2.0 to 0.11.0. Once the plugin is public, the number is what a reader sees when deciding whether to update, and it should tell them whether the update asks anything of them.

The test harness and the simulator model CrossPoint at one pinned commit, and the pin moves by hand. Nothing tells the developer when CrossPoint publishes a release, so the harness can drift from the firmware readers run without anyone noticing. It already has: CrossPoint 2.0.0, the first stable release with plugins, shipped on 2026-11-01, and 2.1.0 on 2026-12-15, while the pin stayed on a `develop` commit from 2026-10-16, 301 commits behind 2.1.0. `move-to-crosspoint-2-1` moved the pin to 2.1.0's commit. This change makes sure the next release doesn't go unnoticed.

GitHub Actions is already enabled for this private repository, and the plan includes 2,000 Linux minutes a month. The checks need far less: the tests run offline, with no packages to install. The release workflow planned after this change needs the same checks as its gate.

## What Changes

- A GitHub Actions workflow, `.github/workflows/ci.yml`. It runs on every pull request, on every push to `main`, and when another workflow in this repository calls it. Its jobs:
  - `npm test` on Linux, on the Node the runner ships, as sd-plugins' workflows do, behind a closed proxy so that a request leaving the runner fails. The plugin runs on readers and in browsers, so Node matters only to the tooling.
  - OpenSpec validation: the main specs in strict mode, the archived changes, and each active change that has delta specs. It uses the CLI version that `docs/updating-dev-dependencies.md` records. Backlog proposals, which have no deltas yet, are skipped. Two things the CLI rejects pass, and the check prints each: a requirement longer than 500 characters that the check lists by name, since the project's specs have six and the CLI's earlier releases rated the length a note; and an archived change's open tasks, when all are in a section for the developer.
  - On pull requests, the plugin version rule:
    - A change to any file under `litres/` other than `litres/README.md` needs the next version after the base branch's in `litres/manifest.json`: one part raised by one, and the parts after it set to 0.
    - A README change alone needs no new version.
  - A tracked-paths check: every tracked file sits under the project's own top-level folders and files, so a stray file can't reach `main` unnoticed.
  - A final `checks` job that passes only when all of these did. It is the one name a ruleset will need to require.
- A versioning scheme for the plugin, in a new "Plugin versions" section of `docs/development.md`:
  - MAJOR when a reader has to act after updating, or the plugin needs newer firmware;
  - MINOR when it adds something a reader can do;
  - PATCH for fixes and wording.

  The version stays below 1.0.0 until the first public release, which ships as 1.0.0. Versions have digits only, since the firmware never offers an update to any other form.
- A firmware watch, `.github/workflows/firmware-watch.yml`. Once a day, and when started by hand, it opens an issue for each CrossPoint release, pre-releases included, that is newer than every release the pinned commit contains and has commits the pin lacks. It reads release tags with or without a `v`, and with a pre-release suffix such as `rc` or `-rc-4`. The issue names the release and its commit, lists which of the firmware files the re-check diffs have changed, and gives the steps to re-check the plugin. It reads the pin from `test/harness/firmware.mjs` and the files from the re-check's diff commands in `docs/development.md`, so moving the pin or adding a file needs no change to the watch. Moving the pin stays a pull request of its own, from now on to a release's commit.
- The three repository checks as Node scripts under `dev/ci/`. `npm run ci` runs them locally the same way, with the same OpenSpec CLI version. The watch is a Node script under `dev/firmware-watch/`, and `npm run firmware-watch` shows locally what it would open, opening nothing.
- Lockdown, so the workflows need no rework when the repository goes public:
  - a read-only token for the checks, and for the watch a token that can also write issues and nothing else;
  - no secrets and no stored credentials;
  - pull request runs via `pull_request` only, and the watch never runs for a pull request;
  - every action pinned to a full commit SHA, with Dependabot proposing updates to the pins.
- Tests that keep the workflows in step with the repository:
  - the OpenSpec version matches the documented one;
  - every action is pinned to a commit;
  - each workflow asks for no permission beyond its own, and runs on no other trigger;
  - the watch finds the files to look for in the re-check's diff commands;
  - the manifest's version has digits only, without leading zeros.
- No Node version declared, since upstream declares none: `package.json` drops `engines`, and `docs/development.md` asks for any supported Node release.
- In `docs/development.md`, the "Plugin versions" and "Continuous integration" sections, and the watch in "Re-checking against newer firmware". The new pins in `docs/updating-dev-dependencies.md`.

The simulator check and the contract check stay local. The first needs a native build, SDL2 and Chrome, and its key presses are timed. The second needs the developer's Litres session and refuses to run in CI. Making the checks required before a merge needs a public repository, so it comes with going public.

## Capabilities

### New Capabilities

- `ci-checks`: the checks GitHub Actions runs on every pull request and push to `main`, what each one verifies, and how the workflow is locked down.
- `plugin-versioning`: what each part of the plugin's version means, the form a version takes, and the version the first public release ships as.
- `firmware-watch`: the issue opened for each CrossPoint release that the pinned firmware doesn't contain, what the issue holds, and how the watch is locked down.

### Modified Capabilities

None. The contract check's refusal to run in CI, and the simulator check's place outside `npm test`, stay as they are.

## Impact

- New files: `.github/workflows/ci.yml`, `.github/workflows/firmware-watch.yml`, `.github/dependabot.yml`, `dev/ci/` and `dev/firmware-watch/` with their tests, plus `ci` and `firmware-watch` scripts in `package.json`, which also drops `engines`.
- Changed docs: `docs/development.md` and `docs/updating-dev-dependencies.md`. `test/manifest.test.mjs` also refuses leading zeros.
- No file under `litres/` changes, so the plugin keeps its version, 0.11.0.
- Running `npm run ci` locally needs the OpenSpec CLI at the documented version, 1.14.1, on the PATH. The check names the version it found and the install command.
- GitHub usage while the repository is private: each push to a pull request uses about 5 runner minutes of the 2,000 included each month (five short jobs, each billed per started minute). The watch uses about one minute a day, some 30 a month. Public repositories run free. Dependabot opens a pull request when a pinned action has a new release, and the watch opens an issue, labelled `firmware-release`, when CrossPoint publishes one.

## Roadmap position

Tooling before step 6. It lands after `rename-to-litres-crosspoint` and `move-to-crosspoint-2-1`: once the pin is 2.1.0's commit, the watch's first run finds nothing to report. It doesn't depend on either; whichever lands first, the watch reads the pin and the watched files from the repository as they are. A release workflow, planned next as its own change, reuses these checks as its gate. Requiring them before a merge needs a public repository, which comes with `prepare-release` (step 6). That change ships 1.0.0 under the scheme this one declares.
