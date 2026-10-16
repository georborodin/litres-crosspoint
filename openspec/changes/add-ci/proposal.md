# Proposal

## Why

Every check in this repository runs only on the developer's machine, and only when someone remembers to run it. `npm test` runs on the developer's Node 26, while `package.json` accepts Node 22 and newer. OpenSpec validation is manual. Raising the plugin's version with every change that ships is a habit nobody checks, and a change merged without it reaches readers under a version number that already names other files.

GitHub Actions is already enabled for this private repository, and the plan includes 2,000 Linux minutes a month. The checks need far less: the tests run offline in seconds, with no packages to install. The release workflow planned after this change needs the same checks as its gate.

## What Changes

- A GitHub Actions workflow, `.github/workflows/ci.yml`. It runs on every pull request, on every push to `main`, and when another workflow in this repository calls it. Its jobs:
  - `npm test` on Node 22, 24 and 26, on Linux.
  - OpenSpec validation: the main specs in strict mode, the archived changes, and each active change that has delta specs. It uses the CLI version that `docs/updating-dev-dependencies.md` records. Backlog proposals, which have no deltas yet, are skipped.
  - On pull requests, the plugin version rule:
    - A change to any file under `litres/` other than `litres/README.md` needs a version in `litres/manifest.json` higher than the base branch's.
    - A README change alone needs no new version.
  - A tracked-paths check: every tracked file sits under the project's own top-level folders and files, so a stray file can't reach `main` unnoticed.
  - A final `checks` job that passes only when all of these did. It is the one name a ruleset will need to require.
- The three repository checks as Node scripts under `dev/ci/`. `npm run ci` runs them locally the same way.
- Lockdown, so the workflow needs no rework when the repository goes public:
  - a read-only token, no secrets and no stored credentials;
  - pull request runs via `pull_request` only;
  - every action pinned to a full commit SHA, with Dependabot proposing updates to the pins.
- Tests that keep the workflow in step with the repository:
  - the Node versions include the oldest one `engines` accepts;
  - the OpenSpec version matches the documented one;
  - every action is pinned to a commit.
- A "Continuous integration" section in `docs/development.md`, and the new pins in `docs/updating-dev-dependencies.md`.

The simulator check and the contract check stay local. The first needs a native build, SDL2 and Chrome, and its key presses are timed. The second needs the developer's Litres session and refuses to run in CI. Making the checks required before a merge needs a public repository, so it comes with going public.

## Capabilities

### New Capabilities

- `ci-checks`: the checks GitHub Actions runs on every pull request and push to `main`, what each one verifies, and how the workflow is locked down.

### Modified Capabilities

None. The contract check's refusal to run in CI, and the simulator check's place outside `npm test`, stay as they are.

## Impact

- New files: `.github/workflows/ci.yml`, `.github/dependabot.yml`, `dev/ci/` and its tests, plus a `ci` script in `package.json`.
- Changed docs: `docs/development.md` and `docs/updating-dev-dependencies.md`.
- No file under `litres/` changes, so the plugin keeps its version.
- GitHub usage while the repository is private: each push to a pull request uses about 7 runner minutes of the 2,000 included each month (seven short jobs, each billed per started minute). Public repositories run free. Dependabot opens a pull request when a pinned action has a new release.

## Roadmap position

Tooling before step 6. Depends on nothing and can start any time. A release workflow, planned next as its own change, reuses these checks as its gate. Requiring them before a merge needs a public repository, which comes with `prepare-release` (step 6).
