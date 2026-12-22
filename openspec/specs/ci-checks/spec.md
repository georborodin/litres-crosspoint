# ci-checks Specification

## Purpose

Runs the repository's checks on GitHub Actions for every pull request and every push to `main`. A change that breaks the tests, the specs, the plugin version rule or the tracked paths shows up before it merges. The checks need no secrets and never contact Litres.

## Requirements

### Requirement: Checks on every pull request and push to main
The checks SHALL run on GitHub Actions for every pull request, every push to `main`, and whenever another workflow in this repository calls them. On a pull request they SHALL check the result of merging it into its base branch.

#### Scenario: Pull request opened or updated
- **WHEN** a pull request is opened, or a commit is pushed to it
- **THEN** the checks run on the result of merging it into its base branch, and the pull request shows their outcome

#### Scenario: Commits land on main
- **WHEN** commits are pushed to `main`
- **THEN** the checks run on the new `main`

#### Scenario: Called by another workflow
- **WHEN** another workflow in this repository calls the checks
- **THEN** they run on that workflow's commit, as for a push to `main`

#### Scenario: Superseded run
- **WHEN** a commit is pushed to a pull request while the checks of its previous commit are still running
- **THEN** the older run is cancelled and the checks run on the new commit

### Requirement: One result to require
The checks SHALL end in a job named `checks` that passes only when every other job passed or was skipped by design, and fails when any of them failed or was cancelled.

#### Scenario: Every check passes
- **WHEN** every check passes on a pull request
- **THEN** `checks` passes

#### Scenario: One check fails
- **WHEN** the tests fail and every other check passes
- **THEN** `checks` fails

#### Scenario: A check skipped by design
- **WHEN** the checks run for a push to `main`, where the plugin version rule doesn't apply
- **THEN** `checks` passes once the other checks pass

### Requirement: Tests on the runner's Node
The checks SHALL run `npm test` once, on the Node release the GitHub runner ships, and SHALL declare no Node version of their own.

#### Scenario: Tests fail
- **WHEN** a pull request breaks a test
- **THEN** the test job fails and names the test

#### Scenario: Runner's Node moves on
- **WHEN** GitHub updates the Node release its runners ship
- **THEN** the checks run on the new release, with no change to the workflow

#### Scenario: Node release in the log
- **WHEN** the test job runs
- **THEN** its log shows the Node release the tests ran on

### Requirement: OpenSpec validation
The checks SHALL validate the main specs in strict mode, every archived change, and in strict mode each active change that has delta specs. They SHALL use the OpenSpec CLI at the version `docs/updating-dev-dependencies.md` records, and SHALL NOT validate an active change without delta specs. A requirement over the CLI's length limit SHALL fail unless the check lists it by name, and an archived change's open tasks SHALL fail unless all are in a section for the developer.

#### Scenario: Invalid main spec
- **WHEN** a requirement in a main spec has no scenario
- **THEN** the OpenSpec check fails and names the spec

#### Scenario: Archived change with an open task
- **WHEN** an archived change has an unchecked task outside a section for the developer
- **THEN** the OpenSpec check fails and names the change

#### Scenario: Task left for the developer
- **WHEN** an archived change's only unchecked tasks are under a heading such as `## 7. For the developer`
- **THEN** the OpenSpec check passes, and names the change and the tasks

#### Scenario: Active change with invalid deltas
- **WHEN** an active change has a delta spec that fails strict validation
- **THEN** the OpenSpec check fails and names the change

#### Scenario: Backlog proposal
- **WHEN** an active change has a proposal and no delta specs
- **THEN** the OpenSpec check doesn't validate it, and passes when everything else is valid

#### Scenario: Listed long requirement
- **WHEN** a main spec's requirement that the check lists is longer than the CLI's 500 characters, and the spec has no other issue
- **THEN** the OpenSpec check passes, and names the requirement

#### Scenario: New long requirement
- **WHEN** a pull request adds a requirement longer than 500 characters that the check doesn't list
- **THEN** the OpenSpec check fails, names the requirement, and says to shorten it or add it to the list

#### Scenario: CLI version differs from the documented one
- **WHEN** the OpenSpec version the checks install differs from the one `docs/updating-dev-dependencies.md` records
- **THEN** `npm test` fails and names both versions

### Requirement: Plugin version raised with every shipped change
On a pull request, when a file under `litres/` other than `litres/README.md` is added, changed, removed or renamed relative to the base branch, the checks SHALL fail unless the version in `litres/manifest.json` is the next version after the base branch's: one part raised by one, and the parts after it set to 0. Versions SHALL compare part by part, as numbers.

#### Scenario: Plugin changed without a new version
- **WHEN** a pull request changes `litres/plugin.js` and leaves the version at 0.10.0, as it is on the base branch
- **THEN** the plugin version check fails, names `litres/plugin.js`, and names 0.10.1, 0.11.0 and 1.0.0 as the versions that would pass

#### Scenario: Plugin changed with a new version
- **WHEN** a pull request changes `litres/device.json` and raises the version from 0.10.0 to 0.11.0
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
- **WHEN** a pull request moves a file from `litres/` to another folder
- **THEN** the move counts as a change to the plugin and needs a new version

#### Scenario: Base branch moved on
- **WHEN** another pull request raised `main` to 0.11.0 after this one raised its version from 0.10.0 to 0.11.0
- **THEN** once rebased onto `main`, this pull request fails the plugin version check until its version is the next one after 0.11.0

#### Scenario: Push to main
- **WHEN** the checks run for a push to `main` or for another workflow
- **THEN** the plugin version check doesn't run

### Requirement: README changes need no new version
A pull request whose only change under `litres/` is to `litres/README.md` SHALL pass the plugin version check with the version unchanged.

#### Scenario: README only
- **WHEN** a pull request changes only `litres/README.md` under `litres/`
- **THEN** the plugin version check passes with the version as it is on the base branch

#### Scenario: README and a plugin file
- **WHEN** a pull request changes `litres/README.md` and `litres/plugin.js`
- **THEN** the plugin version check needs a new version, as for `litres/plugin.js` alone

#### Scenario: Nothing under litres
- **WHEN** a pull request changes nothing under `litres/`
- **THEN** the plugin version check passes

### Requirement: Only the project's own paths tracked
The checks SHALL fail when a tracked file lies outside the project's top-level folders and files: `.claude/`, `.github/`, `dev/`, `docs/`, `litres/`, `openspec/`, `test/`, `LICENSE`, `README.md` and `package.json`. The failure SHALL name the files.

#### Scenario: Stray file at the root
- **WHEN** a pull request adds `notes.md` at the repository root
- **THEN** the tracked-paths check fails and names `notes.md`

#### Scenario: Stray folder
- **WHEN** a pull request adds files under a new top-level folder, such as `scratch/`
- **THEN** the tracked-paths check fails and names the files

#### Scenario: New top-level entry on purpose
- **WHEN** a pull request adds a new top-level file and adds it to the check's list of the project's paths
- **THEN** the tracked-paths check passes

### Requirement: Locked down for public pull requests
The checks' workflow SHALL run with a read-only repository token, use no secrets, keep no credentials in its checkout, and take pull requests through the `pull_request` event only. Every workflow in the repository SHALL refer to each action by a full commit SHA.

#### Scenario: Pull request from a fork
- **WHEN** someone without write access opens a pull request from a fork
- **THEN** the checks get a read-only token and no secrets, and check the pull request as any other

#### Scenario: Action referred to by tag
- **WHEN** any workflow in `.github/workflows/` refers to an action by a tag or a branch instead of a commit SHA
- **THEN** `npm test` fails and names the action

### Requirement: No requests to Litres
The checks SHALL NOT send any request to Litres. They SHALL NOT run the contract check or the simulator check. The tests SHALL run behind a proxy that refuses every connection, so a request to anywhere but the runner's loopback address fails.

#### Scenario: Checks run
- **WHEN** the checks run
- **THEN** every request the tests send goes to a fake on the runner's loopback address, and neither the contract check nor the simulator check runs

#### Scenario: A test reaches out
- **WHEN** a test sends a request to a host other than the runner's loopback address
- **THEN** the request fails rather than leaving the runner

### Requirement: Updates to the pinned actions
Updates to the pinned actions SHALL arrive as pull requests that move each pin to the commit of a new release, so the checks run on an update before it merges.

#### Scenario: New release of a pinned action
- **WHEN** a pinned action's new release has been out for a week
- **THEN** a pull request moves the pin to that release's commit, and the checks run on it

### Requirement: Same checks locally
`npm run ci` SHALL run the plugin version, tracked-paths and OpenSpec checks on the developer's machine as the workflow runs them, and report every check that fails. The plugin version check SHALL compare with `origin/main` unless the developer names another base. The OpenSpec check SHALL run only with the CLI version the workflow installs.

#### Scenario: Before pushing
- **WHEN** the developer runs `npm run ci` on a branch that changes `litres/plugin.js` without raising the version above `origin/main`'s
- **THEN** it fails as the pull request's checks would, and names `litres/plugin.js`

#### Scenario: Several checks fail
- **WHEN** two of the checks fail
- **THEN** `npm run ci` reports both, not only the first, and exits with a non-zero status

#### Scenario: Another base
- **WHEN** the developer names another base for the plugin version check
- **THEN** the check compares the version and the changed files with that base

#### Scenario: Another OpenSpec CLI
- **WHEN** the `openspec` on the developer's PATH is another version than the workflow's, or there is none
- **THEN** the OpenSpec check fails, names both versions, and gives the command that installs the workflow's

### Requirement: Checks explained in the development docs
`docs/development.md` SHALL describe the checks:
- what runs on each pull request and each push to `main`;
- the plugin version rule, which accepts only the next version, and its README exception;
- how to run the checks locally, and how to add a top-level path;
- the OpenSpec CLI version the checks need;
- that the contract check and the simulator check stay local.

#### Scenario: Reading the docs
- **WHEN** a developer reads the continuous integration section of `docs/development.md`
- **THEN** it names each check, the plugin version rule with its README exception, that the rule accepts only the next version, `npm run ci`, the OpenSpec version, how to add a top-level path, and why the contract check and the simulator check don't run there
