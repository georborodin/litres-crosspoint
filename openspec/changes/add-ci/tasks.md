# Tasks

## 1. Repository checks

- [ ] 1.1 Add `dev/ci/plugin-version.mjs`. It has two sides:
  - **The rule, as pure functions:** which changed paths count (under `litres/`, apart from `litres/README.md`), parsing MAJOR.MINOR.PATCH, comparing part by part as numbers, and a verdict whose failure names the files, both versions and the version to exceed.
  - **The git side:** the merge base with `<base>`, `git diff --name-only --no-renames` limited to `litres/`, and `litres/manifest.json` at `<base>` and at `HEAD`. A manifest it can't read fails with a message saying which one.

  Verify with tests in `test/ci.test.mjs` for every scenario of "Plugin version raised with every shipped change" and "README changes need no new version", run on path lists and version strings. Then, in a temporary clone, commit a change to `litres/plugin.js` without a new version, and confirm the check fails and names the file and the version to exceed.
- [ ] 1.2 Add `dev/ci/tracked-paths.mjs`. It holds the list of top-level entries from the spec, and fails on tracked files outside them, naming up to 20 and counting the rest. Verify with tests on path lists: a stray root file, a stray folder, a listed entry, and more than 20 stray files. Then run it on this branch, where it passes.
- [ ] 1.3 Add `dev/ci/openspec.mjs`. It:
  - selects the changes to validate: folders in `openspec/changes/`, other than `archive`, that have a `specs/` folder;
  - runs the three kinds of validation from the design with the `openspec` on the PATH, and prints its version;
  - fails with how to install the pinned CLI when there is none;
  - reports every failed validation.

  Verify with tests on a temporary `openspec/changes/` tree for the selection, and with a stub command for a missing CLI and for two failed validations. Then run it on this branch, where it validates the specs, the archive and `add-ci`, and passes.
- [ ] 1.4 Add `dev/ci/cli.mjs` and the `ci` script in `package.json`. It runs all three checks by default, or the ones named. `--base` sets the plugin version check's base, `origin/main` by default. It reports every failing check and exits non-zero if any failed. Verify with a test where two stub checks fail and both are reported, and by running `npm run ci` on this branch, where it passes.
- [ ] 1.5 Start a "Continuous integration" section at the end of `docs/development.md` with the local side. It covers:
  - `npm run ci` and `npm run ci -- <check>`;
  - `--base`, and fetching `origin/main` first;
  - the plugin version rule with its README exception;
  - the list of top-level paths, and how to add one;
  - what the OpenSpec check validates.

  Verify each documented command as written. Add a test that the section names each check, `npm run ci` and the README exception.

## 2. Workflow

- [ ] 2.1 Add `.github/workflows/ci.yml` as design decisions 1, 3, 5 and 6 describe:
  - triggers, `contents: read`, concurrency, and the five jobs with their names;
  - `timeout-minutes: 10` and `persist-credentials: false`;
  - `fetch-depth: 2` with `--base HEAD^1` for the plugin version check;
  - the OpenSpec install with `--ignore-scripts` and `DO_NOT_TRACK=1`;
  - `actions/checkout` and `actions/setup-node` pinned to the full SHAs of their latest releases, with the version in a comment.

  In `test/ci.test.mjs`, add tests that the workflow's Node versions include the oldest one `engines` accepts, that its OpenSpec version equals the one in `docs/updating-dev-dependencies.md`, and that every `uses:` in `.github/workflows/` names a 40-character SHA. Verify that the tests pass on the real files and fail, naming what's wrong, on edited copies of their text. Also check the workflow with `actionlint`; if it isn't installed, ask the developer to install it (`brew install actionlint`).
- [ ] 2.2 Finish the "Continuous integration" section with the workflow. It covers:
  - what runs on pull requests, on pushes to `main` and for a calling workflow;
  - the Node versions, and the `checks` job a ruleset will require;
  - cancelled superseded runs and the 10-minute limit;
  - that while the repository is private, the checks show on pull requests without being required;
  - why the contract check and the simulator check stay local.

  Extend the docs test from 1.5 to the job names, and verify the section against the workflow file.

## 3. Pins kept current

- [ ] 3.1 Add `.github/dependabot.yml`:
  - the `github-actions` ecosystem, checked monthly;
  - `cooldown: default-days: 7`;
  - commit messages with the `ci` prefix and the scope, so they read `ci(deps): ...`.

  Add a test that it covers `github-actions`. Verify the test passes, and fails on a copy without that ecosystem.
- [ ] 3.2 Update `docs/updating-dev-dependencies.md`:
  - a row for the GitHub Actions pins in `.github/workflows/`, which Dependabot keeps current;
  - a note in the OpenSpec section that `ci.yml` pins the same CLI version, and that a test fails while the two differ.

  Verify the OpenSpec version test from 2.1 fails on a copy of the docs with another version.

## 4. On GitHub

- [ ] 4.1 Push the branch and open its pull request. Confirm that every job runs and passes: `test (Node 22)`, `test (Node 24)`, `test (Node 26)`, `openspec`, `plugin-version`, `tracked-paths` and `checks`. Fix any failure that the first run on Linux or Node 22 shows, with a test where one fits. Record the run's duration in the pull request.
- [ ] 4.2 From a scratch branch, open a draft pull request and push these one at a time:
  1. a change to `litres/README.md` alone, where the plugin version check passes;
  2. a change to `litres/plugin.js` without a new version, where the plugin version check and `checks` fail, naming the file;
  3. a stray `notes.md` at the root, where the tracked-paths check fails and names it.

  Push one commit while the previous run is still going, and confirm that the older run is cancelled. Then close the draft pull request and delete the branch.

## Workflow follow-up

- After merging, confirm the run on `main`: every job but `plugin-version` ran, and `checks` passed. Check that Dependabot's status page shows no configuration errors.
- Archive `add-ci` after review.
- The release workflow change, planned next, calls `ci.yml` as its gate. Requiring `checks` before a merge comes with going public in `prepare-release`.
