# Tasks

No task here talks to Litres. The firmware watch reads CrossPoint's public releases through `gh`, and locally it only prints.

## 1. Repository checks

- [x] 1.1 Add `dev/ci/plugin-version.mjs`. It has two sides:
  - **The rule, as pure functions:** which changed paths count (under `litres/`, apart from `litres/README.md`), parsing MAJOR.MINOR.PATCH, the three versions one step above a base, and a verdict whose failure names the files, both versions and the versions that would pass.
  - **The git side:** the merge base with `<base>`, `git diff --name-only --no-renames` limited to `litres/`, and `litres/manifest.json` at `<base>` and at `HEAD`. A manifest it can't read fails with a message saying which one.

  Verify with tests in `test/ci.test.mjs` for every scenario of "Plugin version raised with every shipped change" and "README changes need no new version", run on path lists and version strings. Then, in a temporary clone, commit a change to `litres/plugin.js` without a new version, and confirm the check fails and names the file and the versions that would pass.
  - Outcome on 2026-12-22: 14 tests in `test/ci.test.mjs` pass: 8 on path lists and version strings, one or more for each scenario, and 6 on temporary repositories, for a committed change, an uncommitted one and a README change, a file moved out of `litres/`, a branch behind a `main` that took the same version, a merge commit with `--base HEAD^1`, and a manifest that can't be read.
  - In a temporary clone of this branch, a commit adding a line to `litres/plugin.js` failed `npm run ci -- plugin-version --base 044f19e`, naming `litres/plugin.js`, 0.10.0 on both sides, and 0.10.1, 0.11.0 or 1.0.0.
- [x] 1.2 Add `dev/ci/tracked-paths.mjs`. It holds the list of top-level entries from the spec, and fails on tracked files outside them, naming up to 20 and counting the rest. Verify with tests on path lists: a stray root file, a stray folder, a listed entry, and more than 20 stray files. Then run it on this branch, where it passes.
  - Outcome on 2026-12-22: the 4 tests pass. On this branch the check passed: "All 212 tracked files are under the project's paths", and 223 once the workflows, the watch and their tests were in. The list is still all of `main`'s top level.
- [x] 1.3 Add `dev/ci/openspec.mjs`. It:
  - reads the pinned CLI version from `.github/workflows/ci.yml`, and fails, naming both versions and the install command, when `openspec --version` differs or there is no `openspec`;
  - selects the changes to validate: folders in `openspec/changes/`, other than `archive`, that have a `specs/` folder;
  - runs the three kinds of validation from design decision 6 with `--json`;
  - fails on every error and every warning but the CLI's "Requirement text is very long", which it prints, naming the spec and the requirement;
  - reports every failed validation.

  Verify with tests on a temporary `openspec/changes/` tree for the selection; on recorded CLI output for a long requirement alone (passes and names it), a requirement without a scenario (fails) and an archived change with an open task (fails); and with a stub command for a missing CLI, another version, and two failed validations. Then run it on this branch with CLI 1.14.1, where it validates the specs, the archive and each change with deltas, names the five long requirements, and passes.
  - Outcome on 2026-12-22: the 8 tests pass. With OpenSpec 1.14.1 on the PATH, the check validated 8 main specs, 11 archived changes, and `add-ci` and `fix-simulator-request-race`, the two changes with deltas, and passed. It named the five long requirements: "Page-number paging on the book lists", "Page-number errors", "Art-type filter on the book lists" and "Art-type errors" in `fake-litres-api`, and "Scripted device check" in `simulator-check`.
  - With the `openspec` the developer's shell finds first here, 1.6.0, it failed: "OpenSpec 1.6.0 is on the PATH, and the checks use 1.14.1", with the install command. 1.6.0 has no `--archived`.
- [x] 1.4 Add `dev/ci/cli.mjs` and the `ci` script in `package.json`. It runs all three checks by default, or the ones named. `--base` sets the plugin version check's base, `origin/main` by default. It reports every failing check and exits non-zero if any failed. Verify with a test where two stub checks fail and both are reported, and by running `npm run ci` on this branch, where it passes.
  - Outcome on 2026-12-22: the 2 tests pass. `npm run ci` passed all three checks on this branch, with 1.14.1 on the PATH. `npm run ci -- openspec tracked-paths` with 1.6.0 reported the OpenSpec failure, still ran the tracked-paths check, and exited 1. `npm run ci -- nope` named the three checks and exited 2.
- [x] 1.5 Add a "Plugin versions" section to the end of `docs/development.md`, as design decision 3 describes:
  - when to raise MAJOR, MINOR and PATCH, with an example of each;
  - below 1.0.0, MINOR in place of MAJOR, and 1.0.0 as the first public release;
  - digits only, with no pre-release versions, and how to try an unreleased build instead;
  - that the pull request check accepts only the next version.

  In `test/manifest.test.mjs`, make the version test refuse leading zeros, and add a test that the section names the three parts, 1.0.0 and the one-step rule. Verify both tests pass, and fail on edited copies: a version of `0.010.0`, and a section without 1.0.0.
  - Outcome on 2026-12-22: both tests pass, and each checks its edited copy itself: `0.010.0`, `01.0.0`, `1.1.0-rc.1`, `v1.0.0`, `1.0` and `1.0.0.0` fail the version form, and a copy of the docs without "ships as 1.0.0" is reported as missing "1.0.0 as the first public release".
- [x] 1.6 Start a "Continuous integration" section after "Plugin versions", with the local side. It covers:
  - `npm run ci` and `npm run ci -- <check>`;
  - `--base`, and fetching `origin/main` first;
  - the plugin version rule, which accepts only the next version, with its README exception and a pointer to "Plugin versions";
  - the list of top-level paths, and how to add one;
  - what the OpenSpec check validates, the CLI version it needs, and the long requirements it lets through.

  Verify each documented command as written. Add a test that the section names each check, `npm run ci`, the OpenSpec version and the README exception.
  - Outcome on 2026-12-22: the test passes. `git fetch origin`, `npm run ci` and `npm run ci -- plugin-version tracked-paths` ran as written; the install command is the one the workflow runs.

## 2. Workflow

- [x] 2.1 Add `.github/workflows/ci.yml` as design decisions 1, 4, 6 and 7 describe:
  - triggers, `contents: read`, concurrency, and the five jobs with their names;
  - `timeout-minutes: 10` and `persist-credentials: false`;
  - the test job's `node --version` and closed proxy;
  - `fetch-depth: 2` with `--base HEAD^1` for the plugin version check;
  - the OpenSpec install with `--ignore-scripts` and `DO_NOT_TRACK=1`;
  - `actions/checkout` pinned to the full SHA of its latest release, with the version in a comment, and no `setup-node`: the jobs use the runner's Node.

  In `test/ci.test.mjs`, add tests that:
  - the workflow's OpenSpec version equals the one in `docs/updating-dev-dependencies.md`;
  - its only permission is `contents: read`, and its triggers are `pull_request`, `push` to `main` and `workflow_call`;
  - every `uses:` in `.github/workflows/` names a 40-character SHA.

  Verify that the tests pass on the real files and fail, naming what's wrong, on edited copies of their text. Also check the workflow with `actionlint` if it is installed; if it isn't, leave that to the developer (`brew install actionlint`).
  - Outcome on 2026-12-22: the 4 tests pass, and check edited copies themselves: a copy with `pull-requests: write` fails naming it, one with a `pull_request_target` trigger fails naming it, a docs copy recording 2.4.2 fails naming both versions, and `actions/checkout@v7` and a SHA without its release comment fail as unpinned. `actions/checkout` is pinned to v7.0.1, `3d3c42e5aac5ba805825da76410c181273ba90b1`, its latest release.
  - `actionlint` isn't installed here, so it didn't run. It's in the follow-up.
- [x] 2.2 Finish the "Continuous integration" section with the workflow. It covers:
  - what runs on pull requests, on pushes to `main` and for a calling workflow;
  - that the tests run on the runner's Node, behind a closed proxy, and the `checks` job a ruleset will require;
  - cancelled superseded runs and the 10-minute limit;
  - that while the repository is private, the checks show on pull requests without being required;
  - why the contract check and the simulator check stay local.

  Also change the opening line of `docs/development.md` to ask for any supported Node release, and remove `engines` from `package.json`. Extend the docs test from 1.6 to the job names, and verify the section against the workflow file.
  - Outcome on 2026-12-22: the two tests pass: the section names each of the workflow's five jobs as `ci.yml` lists them, and `package.json` has no `engines`.

## 3. Pins kept current

- [x] 3.1 Add `.github/dependabot.yml`:
  - the `github-actions` ecosystem, checked monthly;
  - `cooldown: default-days: 7`;
  - commit messages with the `ci` prefix and the scope, so they read `ci(deps): ...`.

  Add a test that it covers `github-actions`. Verify the test passes, and fails on a copy without that ecosystem.
  - Outcome on 2026-12-22: the test passes, and a copy with `npm` in place of `github-actions` is reported as missing the ecosystem.
- [x] 3.2 Update `docs/updating-dev-dependencies.md`:
  - a row for the GitHub Actions pins in `.github/workflows/`, which Dependabot keeps current;
  - a note in the OpenSpec section that `ci.yml` pins the same CLI version, and that a test fails while the two differ.

  Verify the OpenSpec version test from 2.1 fails on a copy of the docs with another version.
  - Outcome on 2026-12-22: it does, naming 1.14.1 and the copy's 2.4.2.

## 4. Firmware watch

- [x] 4.1 Add `dev/firmware-watch/`, as design decision 9 describes, and the `firmware-watch` script in `package.json`. It has two sides:
  - **Pure functions:** versions from tags; which releases count, given the comparisons with the pin and the issues already labelled `firmware-release`; the watched files, read from the re-check's diff commands in `docs/development.md`; the changed watched files, from two file trees; and the issue's title and body.
  - **The GitHub side:** `gh` run as a child process, never through a shell, for the releases, each tag's commit, the comparisons, the file trees of the firmware and of `freeink-sdk`, the labelled issues, the label and the new issues. Without `--open-issues` it only prints. Without `gh`, it fails and says how to install it.

  Verify with tests in `test/firmware-watch.test.mjs`, on recorded GitHub responses, for every scenario of "An issue for each release past the pin", "Release tags in any of CrossPoint's forms" and "The re-check prepared in the issue". Add tests that the watched files read from the real docs are the ones its diff commands name, that a copy with one more file adds it, and that a copy without the commands fails, naming the section. Then run `npm run firmware-watch` on this branch. At the pin `83f9cc0`, it lists 2.0.0rc, 2.0.0, 2.1.0rc and 2.1.0, oldest first, skips `v1.5.0-rc-4`, and opens nothing. Run its selection once more with 2.1.0's commit as the pin, where it lists nothing.
  - Outcome on 2026-12-22: the 20 tests pass, on answers recorded from GitHub that day.
  - `npm run firmware-watch` at `83f9cc0` said the pin contains 1.6.5, and would open issues for 2.0.0rc, 2.0.0, 2.1.0rc and 2.1.0, in that order. It compared five releases and stopped at 1.6.5, so `v1.5.0-rc-4`, `diverged` from the pin by one commit, never came up. For 2.1.0, the issue listed eight changed firmware files, `src/network/html/shared/PluginHost.js.inc` among them as removed, and `freeink-sdk` moved from `55032b4` to `f588436` with all three watched files changed. `src/network/ProtectedPaths.h` didn't change. Nothing was opened.
  - With the pin at 2.1.0's commit, `67cd59b`, one comparison found it identical to 2.1.0, and the run printed "No release is past the pin." At 2.0.0's commit, `42d58da`, it would open 2.1.0rc and 2.1.0.
- [x] 4.2 Add `.github/workflows/firmware-watch.yml`:
  - `schedule` daily and `workflow_dispatch`, and no other trigger;
  - `contents: read` and `issues: write`, and no other permission;
  - concurrency group `firmware-watch`, without cancelling;
  - `timeout-minutes: 10` and `persist-credentials: false`;
  - `npm run firmware-watch -- --open-issues` on the runner's Node, with `GH_TOKEN` and `GH_REPO`;
  - the same pinned `actions/checkout` as `ci.yml`.

  In `test/firmware-watch.test.mjs`, add tests for its triggers and its permissions. Verify they pass on the real file and fail, naming what's wrong, on copies with a `pull_request` trigger and with `pull-requests: write`. Check it with `actionlint` if it is installed.
  - Outcome on 2026-12-22: the 2 tests pass, and check edited copies themselves: a `pull_request` trigger, `pull-requests: write`, and `issues: read` in place of `issues: write` each fail, naming what's wrong. `actionlint` isn't installed here.
- [x] 4.3 Update "Re-checking against newer firmware" in `docs/development.md`:
  - open with the watch: its issue, the pin moving to a release's commit in a pull request that references the issue, that it reads its files from the diff commands below, `npm run firmware-watch`, starting it by hand from the Actions tab, and turning it back on if GitHub turns it off;
  - make the diff command compare the pin with the release's tag, rather than with `origin/develop`.

  End the "Continuous integration" section with a line on the watch that points there. Add a test that the section names the issue, `npm run firmware-watch` and the manual start. Check that the existing tests on `FIRMWARE_COMMIT` in that section still pass.
  - Outcome on 2026-12-22: the 2 tests pass, and so do the tests that the docs name `FIRMWARE_COMMIT`, in `test/device-json.test.mjs` and `test/simulator.test.mjs`. The diff command still starts from the pin's short SHA, and its target is now `<tag>`.

## 5. On GitHub

- [x] 5.1 Push the branch to its pull request, #26. Confirm that every job runs and passes: `test`, `openspec`, `plugin-version`, `tracked-paths` and `checks`, and that the watch doesn't run. Fix any failure that the first run on Linux or on the runner's Node shows, with a test where one fits. Push two commits close together once, and confirm the older run is cancelled. Record each job's duration and the runner's Node version here.
  - Outcome on 2026-12-22: the first run, for `307de46`, passed every job, so the first run on Linux showed nothing to fix. `ubuntu-latest` ran Node 24.24.0. The `openspec` job's global install worked without elevated rights, adding 70 packages in 4 s, and named the same five long requirements as the local run.
  - Job durations as the pull request shows them, for that run and for `62804d0`'s: `test` 22 s and 21 s, of which `npm test` took 14.5 s each time, for 479 and 506 tests; `openspec` 12 s and 9 s; `plugin-version` 5 s and 4 s; `tracked-paths` 5 s and 6 s; `checks` 4 s and 3 s, after the others. Each run took about a minute from push to `checks`, and five billed minutes.
  - `62804d0` was pushed 8 seconds after `9f40f6c`. `9f40f6c`'s run was cancelled with `test`, `openspec` and `plugin-version` still running, and its `checks` failed, as it should for cancelled jobs. `62804d0`'s run passed every job.
  - The watch never ran: GitHub lists no run of it, and answers that `firmware-watch.yml` isn't on the default branch.
- [x] 5.2 In a temporary clone, build merge commits as GitHub builds them for a pull request, with `main` as the first parent, and run `npm run ci -- plugin-version tracked-paths --base HEAD^1` on each:
  1. a change to `litres/README.md` alone, where the plugin version check passes;
  2. a change to `litres/plugin.js` without a new version, where it fails, naming the file;
  3. the version raised from 0.10.0 to 0.12.0, where it fails and names 0.10.1, 0.11.0 and 1.0.0;
  4. a stray `notes.md` at the root, where the tracked-paths check fails and names it.
  - Outcome on 2026-12-22, each case a commit on this branch at `472cf22`, merged with `--no-ff` into `main` at `044f19e`:
    1. README alone: both checks passed, "No file under litres/ other than litres/README.md changed since HEAD^1".
    2. `litres/plugin.js`: the plugin version check failed, naming `litres/plugin.js`, 0.10.0 on both sides, and 0.10.1, 0.11.0 or 1.0.0. The tracked-paths check passed, and the command exited 1.
    3. 0.12.0: it failed, naming `litres/manifest.json` and `litres/plugin.js`, "0.12.0 here and 0.10.0 on HEAD^1", and 0.10.1, 0.11.0 or 1.0.0.
    4. `notes.md`: the tracked-paths check failed, naming `notes.md` and how to add an entry, and the plugin version check passed.

## Rebase onto `rename-to-litres-crosspoint` and `move-to-crosspoint-2-1`

- Rebased on 2026-12-22 onto `main` at `fab8d3e`, which has both changes, after #33 and #34 merged.
  - Two conflicts, both resolved by hand. In `docs/updating-dev-dependencies.md`, the GitHub Actions row follows the two new CrossPoint rows. In "Re-checking against newer firmware", the watch's paragraphs open the section `move-to-crosspoint-2-1` rewrote, and its paragraph on moving the pin now says the pull request references the watch's issue. That change's commands stay as they are: the pin against the newest release's tag, 15 firmware files and the same three `freeink-sdk` files.
  - The watch's run tests had read the real docs, and expected `PluginHost.js.inc` among the watched files. They now read a re-check that matches their recorded trees, and the real docs keep their own tests. The docs test accepts any tag after the pin.
  - The pin needed no change: the watch imports `FIRMWARE_REPO` and `FIRMWARE_COMMIT`, now `67cd59b`, and doesn't use `FIRMWARE_RELEASE`. `npm run firmware-watch` said "Pinned firmware: crosspoint-reader/crosspoint-reader at 67cd59b, which contains 2.1.0." and "No release is past the pin.", and opened nothing. It reads all 15 firmware files and the three SDK files from the new commands.
  - The OpenSpec check met two new things, and changed for them (design decision 6):
    - `supported-firmware`'s "Oldest supported firmware in the README" is a sixth requirement over 500 characters. The check had let it through unnamed, as it let every long requirement through. It now lets through only the six that `LONG_REQUIREMENTS` names, the sixth included, and fails on any other. Keeping the list at five would mean rewording that requirement, which belongs to `move-to-crosspoint-2-1`.
    - `--archived` failed on `move-to-crosspoint-2-1`, whose task 7.1, a check on a real reader, stays open under "7. For the developer". The check now lets an archived change's open tasks through when all are in a section for the developer, and prints them.
  - "Plugin versions" starts its examples from `main`'s 0.11.0. The spec's scenarios keep 0.10.0, as examples.
  - Outcome: `npm test` passed offline, all 524 tests, 64 of them this change's, in 6.1 s. `npm run ci` passed with OpenSpec 1.14.1: 12 main specs valid with the six listed long requirements named, and 14 archived changes valid, with task 7.1 of `move-to-crosspoint-2-1` named as left for the developer. `openspec validate --specs --strict` passed all 12 specs with 1.6.0; with 1.14.1 it failed only `fake-litres-api`, `simulator-check` and `supported-firmware`, on the six long requirements.

## Workflow follow-up

- After merging, confirm the run on `main`: every job but `plugin-version` ran, and `checks` passed. Check that Dependabot's status page shows no configuration errors.
- Optionally, repeat 5.2's four cases on GitHub from a scratch branch and a draft pull request, then close it and delete the branch.
- `move-to-crosspoint-2-1` landed first, as planned, so the watch's first scheduled run, at 06:17 UTC after the merge, finds nothing past the pin.
- Start the firmware watch by hand from the Actions tab. With the pin at 2.1.0's commit, confirm the run passes and opens nothing. The next day, confirm the scheduled run passed. The next CrossPoint release gets the first issue, labelled `firmware-release`; moving the pin is that issue's own pull request.
- Install `actionlint` if it isn't, and run it on `.github/workflows/`.
- Decide whether to keep tolerating the OpenSpec CLI's long-requirement warning, or to shorten the five requirements and drop the exception (design decision 6).
- Update `prepare-release`'s proposal: it ships 1.0.0 under the scheme `plugin-versioning` declares, and its catalog entry can declare the firmware the plugin needs.
- The release workflow change, planned next, calls `ci.yml` as its gate. Requiring `checks` before a merge comes with going public in `prepare-release`.
