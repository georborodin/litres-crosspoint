# Tasks

## 1. Repository checks

- [ ] 1.1 Add `dev/ci/plugin-version.mjs`. It has two sides:
  - **The rule, as pure functions:** which changed paths count (under `litres/`, apart from `litres/README.md`), parsing MAJOR.MINOR.PATCH, the three versions one step above a base, and a verdict whose failure names the files, both versions and the versions that would pass.
  - **The git side:** the merge base with `<base>`, `git diff --name-only --no-renames` limited to `litres/`, and `litres/manifest.json` at `<base>` and at `HEAD`. A manifest it can't read fails with a message saying which one.

  Verify with tests in `test/ci.test.mjs` for every scenario of "Plugin version raised with every shipped change" and "README changes need no new version", run on path lists and version strings. Then, in a temporary clone, commit a change to `litres/plugin.js` without a new version, and confirm the check fails and names the file and the versions that would pass.
- [ ] 1.2 Add `dev/ci/tracked-paths.mjs`. It holds the list of top-level entries from the spec, and fails on tracked files outside them, naming up to 20 and counting the rest. Verify with tests on path lists: a stray root file, a stray folder, a listed entry, and more than 20 stray files. Then run it on this branch, where it passes.
- [ ] 1.3 Add `dev/ci/openspec.mjs`. It:
  - selects the changes to validate: folders in `openspec/changes/`, other than `archive`, that have a `specs/` folder;
  - runs the three kinds of validation from the design with the `openspec` on the PATH, and prints its version;
  - fails with how to install the pinned CLI when there is none;
  - reports every failed validation.

  Verify with tests on a temporary `openspec/changes/` tree for the selection, and with a stub command for a missing CLI and for two failed validations. Then run it on this branch, where it validates the specs, the archive and `add-ci`, and passes.
- [ ] 1.4 Add `dev/ci/cli.mjs` and the `ci` script in `package.json`. It runs all three checks by default, or the ones named. `--base` sets the plugin version check's base, `origin/main` by default. It reports every failing check and exits non-zero if any failed. Verify with a test where two stub checks fail and both are reported, and by running `npm run ci` on this branch, where it passes.
- [ ] 1.5 Add a "Plugin versions" section to the end of `docs/development.md`, as design decision 3 describes:
  - when to raise MAJOR, MINOR and PATCH, with an example of each;
  - below 1.0.0, MINOR in place of MAJOR, and 1.0.0 as the first public release;
  - digits only, with no pre-release versions, and how to try an unreleased build instead;
  - that the pull request check accepts only the next version.

  In `test/manifest.test.mjs`, make the version test refuse leading zeros, and add a test that the section names the three parts, 1.0.0 and the one-step rule. Verify both tests pass, and fail on edited copies: a version of `0.07.0`, and a section without 1.0.0.
- [ ] 1.6 Start a "Continuous integration" section after "Plugin versions", with the local side. It covers:
  - `npm run ci` and `npm run ci -- <check>`;
  - `--base`, and fetching `origin/main` first;
  - the plugin version rule, which accepts only the next version, with its README exception and a pointer to "Plugin versions";
  - the list of top-level paths, and how to add one;
  - what the OpenSpec check validates.

  Verify each documented command as written. Add a test that the section names each check, `npm run ci` and the README exception.

## 2. Workflow

- [ ] 2.1 Add `.github/workflows/ci.yml` as design decisions 1, 4, 6 and 7 describe:
  - triggers, `contents: read`, concurrency, and the five jobs with their names;
  - `timeout-minutes: 10` and `persist-credentials: false`;
  - `fetch-depth: 2` with `--base HEAD^1` for the plugin version check;
  - the OpenSpec install with `--ignore-scripts` and `DO_NOT_TRACK=1`;
  - `actions/checkout` pinned to the full SHA of its latest release, with the version in a comment, and no `setup-node`: the jobs use the runner's Node.

  In `test/ci.test.mjs`, add tests that:
  - the workflow's OpenSpec version equals the one in `docs/updating-dev-dependencies.md`;
  - its only permission is `contents: read`;
  - every `uses:` in `.github/workflows/` names a 40-character SHA.

  Verify that the tests pass on the real files and fail, naming what's wrong, on edited copies of their text. Also check the workflow with `actionlint`; if it isn't installed, ask the developer to install it (`brew install actionlint`).
- [ ] 2.2 Finish the "Continuous integration" section with the workflow. It covers:
  - what runs on pull requests, on pushes to `main` and for a calling workflow;
  - that the tests run on the runner's Node, and the `checks` job a ruleset will require;
  - cancelled superseded runs and the 10-minute limit;
  - that while the repository is private, the checks show on pull requests without being required;
  - why the contract check and the simulator check stay local.

  Also change the opening line of `docs/development.md` to ask for any supported Node release, and remove `engines` from `package.json`. Extend the docs test from 1.6 to the job names, and verify the section against the workflow file.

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

## 4. Firmware watch

- [ ] 4.1 Add `dev/firmware-watch/`, as design decision 9 describes, and the `firmware-watch` script in `package.json`. It has two sides:
  - **Pure functions:** which releases count, given the comparisons with the pin and the issues already labelled `firmware-release`; the issue's title and body; and the watched files, as two constants for the firmware and for `freeink-sdk`.
  - **The GitHub side:** `gh` run as a child process, never through a shell, for the releases, the comparisons, the `freeink-sdk` commits at both ends, the labelled issues, the label and the new issues. Without `--open-issues` it only prints. Without `gh`, it fails and says how to install it.

  Verify with tests in `test/firmware-watch.test.mjs`, on recorded GitHub responses, for every scenario of "An issue for each release past the pin" and "The re-check prepared in the issue". Add a test that the watched files equal the ones in the re-check's diff commands, and that it fails, naming the file, on a copy of the docs with one more. Then run `npm run firmware-watch` on this branch. It lists 2.0.0rc, and any later release past the pin, and opens nothing.
- [ ] 4.2 Add `.github/workflows/firmware-watch.yml`:
  - `schedule` daily and `workflow_dispatch`, and no other trigger;
  - `contents: read` and `issues: write`, and no other permission;
  - concurrency group `firmware-watch`, without cancelling;
  - `timeout-minutes: 10` and `persist-credentials: false`;
  - `npm run firmware-watch -- --open-issues` on the runner's Node, with `GH_TOKEN`;
  - the same pinned `actions/checkout` as `ci.yml`.

  In `test/firmware-watch.test.mjs`, add tests for its triggers and its permissions. Verify they pass on the real file and fail, naming what's wrong, on copies with a `pull_request` trigger and with `pull-requests: write`. Check it with `actionlint`.
- [ ] 4.3 Update "Re-checking against newer firmware" in `docs/development.md`:
  - open with the watch: its issue, the pin moving to a release's commit in a pull request that references the issue, `npm run firmware-watch`, starting it by hand from the Actions tab, and turning it back on if GitHub turns it off;
  - make the diff command compare the pin with the release's tag, rather than with `origin/develop`.

  End the "Continuous integration" section with a line on the watch that points there. Add a test that the section names the issue, `npm run firmware-watch` and the manual start. Check that the existing tests on `FIRMWARE_COMMIT` in that section still pass.

## 5. On GitHub

- [ ] 5.1 Push the branch and open its pull request. Confirm that every job runs and passes: `test`, `openspec`, `plugin-version`, `tracked-paths` and `checks`, and that the watch doesn't run. Fix any failure that the first run on Linux or on the runner's Node shows, with a test where one fits. Record the run's duration and the runner's Node version in the pull request.
- [ ] 5.2 From a scratch branch, open a draft pull request and push these one at a time:
  1. a change to `litres/README.md` alone, where the plugin version check passes;
  2. a change to `litres/plugin.js` without a new version, where the plugin version check and `checks` fail, naming the file;
  3. the version raised from 0.7.0 to 0.9.0, where the plugin version check fails and names 0.7.1, 0.8.0 and 1.0.0;
  4. a stray `notes.md` at the root, where the tracked-paths check fails and names it.

  Push one commit while the previous run is still going, and confirm that the older run is cancelled. Then close the draft pull request and delete the branch.

## Workflow follow-up

- After merging, confirm the run on `main`: every job but `plugin-version` ran, and `checks` passed. Check that Dependabot's status page shows no configuration errors.
- Start the firmware watch by hand from the Actions tab. Confirm it opens an issue for 2.0.0rc, and for any later release past the pin, labelled `firmware-release`. Start it again and confirm it opens nothing. The next day, confirm the scheduled run passed. Moving the pin is that issue's own pull request.
- Update `prepare-release`'s proposal: it ships 1.0.0 under the scheme `plugin-versioning` declares, and its catalog entry can declare the firmware the plugin needs.
- Archive `add-ci` after review.
- The release workflow change, planned next, calls `ci.yml` as its gate. Requiring `checks` before a merge comes with going public in `prepare-release`.
