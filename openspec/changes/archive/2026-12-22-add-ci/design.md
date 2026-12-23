# Design

## Context

- The tooling needs no packages, and uses nothing newer than Node 22. `npm test` runs offline: the fake runs in-process, and the harness refuses hosts other than loopback. On `main` at `fab8d3e` it has 460 tests. They take about 5 seconds on the developer's machine; on 2026-12-22, with four agents building and testing on the same machine, some runs took several minutes.
- The tests run on the developer's Mac with Node 26. Linux and Node 22 are untested, but there are reasons to expect them to work:
  - A scan for language and library features newer than Node 22 found none.
  - Tests that depend on the host OS pass it in explicitly (`sampleFor`, `findChrome`).
  - The contract check's tests give it an empty environment, and the one that starts its CLI removes `CI` first. So its refusal to run in CI doesn't trip them.
- No upstream project declares a Node version:
  - sd-plugins' `package.json` has no `engines`, and its workflows run `node` as the runner ships it, without `setup-node`;
  - the firmware and the simulator use no Node.
- Node 20 reached its end of life in April 2026, so every supported release is 22 or newer. Which one `ubuntu-latest` ships changes with GitHub's runner images; the first run records it (task 5.1).
- What GitHub offers while the repository is private on the free plan:
  - Actions runs, with 2,000 Linux minutes a month, on 2-vCPU runners.
  - Branch protection and rulesets answer "Upgrade to GitHub Pro or make this repository public", so no check can be required yet.
  - Public repositories get unmetered minutes and 4-vCPU runners.
- How GitHub starts workflows, where it matters here:
  - A pull request or push made with a workflow's own `GITHUB_TOKEN` starts no other workflow runs.
  - `schedule` and `workflow_dispatch` run only the workflow file on the default branch.
  - In a public repository, scheduled workflows are turned off after 60 days without activity in the repository.
- Pull requests land by rebase, so every commit of a pull request lands on `main`.
- The repository is `georborodin/litres-crosspoint`, renamed from `litres-sd-plugin` on 2026-12-22. `rename-to-litres-crosspoint` renames the project inside it. Nothing here names the repository: the workflows and scripts take it from GitHub's context and from `gh`.
- The OpenSpec CLI:
  - It is the npm package `@fission-ai/openspec`, 1.14.1 here, as `docs/updating-dev-dependencies.md` records, and the version that generated `.claude/skills/openspec-*`. npm's latest is 2.4.2; moving to it means regenerating those files, a dev-dependency update of its own.
  - It needs Node 20.19 or newer and has no install scripts.
  - It turns off its telemetry and its update check when `CI` is set.
  - `openspec validate --changes` fails every backlog proposal for lack of deltas, as expected until a change is planned.
  - With 1.14.1, this change with `--strict` passes. `--specs --strict` fails on six requirements longer than 500 characters: four in `fake-litres-api` (both page-number requirements and both `art_types` requirements), one in `simulator-check` (the scripted device check), and, since `move-to-crosspoint-2-1`, one in `supported-firmware` (the oldest supported firmware in the README). 1.14.1 rates that a warning, which strict mode fails on. 1.6.0 rated it a note, and has no `--archived`.
  - `--archived` fails on `move-to-crosspoint-2-1`, whose task 7.1, a check on a real reader, stays open under `## 7. For the developer`. Recording what only the developer can do as an open task in `tasks.md` is how this project's changes now leave it for them.
- The workflows need one action, `actions/checkout`, whose latest release is v7.0.1 (2026-07-20), at `3d3c42e5aac5ba805825da76410c181273ba90b1`.
- Plugin versions, as the firmware reads them (`PluginLocations.h`, the same at 2.0.0rc and 2.1.0):
  - exactly MAJOR.MINOR.PATCH, three runs of digits that each fit in 32 bits, with no sign, prefix or suffix;
  - the store shows Update only for a catalog version higher than the installed one, and never offers a version it can't parse.
- Every change that shipped so far raised MINOR, from 0.2.0 to 0.11.0, the version on `main` since `move-to-crosspoint-2-1`.
- An update restores the defaults of the plugin's settings file. Only the Litres site comes back, from the copy the card keeps outside the plugin folder (`plugin-settings`).
- CrossPoint releases (`crosspoint-reader/crosspoint-reader`):
  - Most come with a pre-release first, such as `2.1.0rc` before `2.1.0`.
  - Tags aren't uniform: `v1.5.0` and `v1.5.0-rc-4` have a `v`, later tags such as `1.6.0`, `2.0.0rc`, `2.0.0`, `2.1.0rc` and `2.1.0` don't. Release names have a `v` more often than tags do: the release tagged `2.0.0rc` is named `v2.0.0rc`.
  - 2.0.0rc (2026-10-19) was the first release with plugins, 2.0.0 (2026-11-01) the first stable one. The latest is 2.1.0 (2026-12-15), at `67cd59b8ee37008f0d766fd36ee4be4cebf0fb50`.
  - The pin, `83f9cc0`, is a `develop` commit from 2026-10-16. It contains 1.6.5 and every release before it, and is 35 commits behind 2.0.0rc, 124 behind 2.0.0 and 301 behind 2.1.0. `move-to-crosspoint-2-1` moved it to 2.1.0's commit, `67cd59b`, and `test/harness/firmware.mjs` now names the release too, as `FIRMWARE_RELEASE`.
  - `v1.5.0-rc-4`, from July 2026, has one commit that no later release has: a comparison with either pin, `83f9cc0` or 2.1.0's commit, says `diverged`. Every other release is `behind` 2.1.0's commit, or `identical` to it.
- At 2.1.0, one of the files the re-check diffed, `src/network/html/shared/PluginHost.js.inc`, no longer exists. `move-to-crosspoint-2-1` rewrote the re-check: it compares the pin with the newest release's tag, and names 15 firmware files, `PluginCatalogPaging.h` and `js/plugin-host.js` among them, and the same three `freeink-sdk` files.
- Since 2.0.0, a catalog entry can declare the firmware it needs (a minimum plugin API and required capabilities), and the store hides an entry the reader's firmware can't meet. The pin `83f9cc0` predates this.

## Goals / Non-Goals

**Goals:**

- One workflow file that the release workflow can call as its gate.
- Each repository check runs locally with the same code, and the same OpenSpec CLI, as the workflow.
- Nothing to revisit when the repository goes public: the lockdown and the single `checks` result are in place from the start.
- A version number that tells a reader what an update asks of them.
- Hear of every CrossPoint release the harness doesn't model yet, with the re-check prepared.
- Nothing to change here when the pin or the re-check's files move: the watch reads both from the repository.

**Non-Goals:**

- Running the simulator check in CI. A later change can run it on a schedule and on request.
- Requiring the checks before a merge, which needs a public repository.
- macOS and Windows runners. The tests don't depend on the host OS, and macOS minutes cost about ten times as much on a private repository.
- Linters and formatters, which would be the repository's first package dependencies.
- A git hook. `npm run ci` runs the checks on demand.
- Choosing the part a change raises from its commit types. One change's commits mix `feat`, `fix`, `docs` and `test`. The author chooses, and the check makes sure it's one step.
- Moving the firmware pin automatically. The harness needs the developer's reading of the firmware diff, and the simulator check runs locally.
- Watching the simulator. `crosspoint-simulator` publishes no releases. Its pin moves when a firmware pin needs it, as the re-check describes.
- Shortening the six long requirements, or upgrading the OpenSpec CLI. Both are the developer's call (decision 6).
- Release tags, a changelog, and the catalog entry's firmware requirements. They belong to the release workflow and to `prepare-release`.

## Decisions

### 1. One workflow, ending in one result

- `.github/workflows/ci.yml` triggers on `pull_request`, on `push` to `main`, and on `workflow_call`.
- No path filters. A workflow skipped by a filter leaves a required check waiting, and a run costs minutes, not hours.
- Jobs:
  - `test`: prints `node --version`, then runs `npm test` on the Node the runner ships, with no `setup-node` step. It sets `NODE_USE_ENV_PROXY=1`, `HTTP_PROXY` and `HTTPS_PROXY` to `http://127.0.0.1:9`, where nothing listens, and `NO_PROXY` to `127.0.0.1,localhost`. That's the offline run the developer does by hand: the fake answers on loopback, and a request to anywhere else fails instead of leaving the runner. A Node without `NODE_USE_ENV_PROXY` ignores it, and the harness's own refusal of other hosts still holds.
  - `openspec`.
  - `plugin-version`, only on `pull_request`.
  - `tracked-paths`.
  - `checks`: `needs` all the others, runs `if: always()`, and fails when any of them ended as `failure` or `cancelled`. A skipped job is fine, which covers `plugin-version` outside pull requests.
- Why one `checks` job: a ruleset requires checks by name. Requiring `checks` alone lets jobs come and go without touching the ruleset.
- Why the runner's Node:
  - The plugin runs on readers and in browsers, never on Node. Only the tooling does.
  - It's what sd-plugins does. The project then declares no Node version, so there is nothing to pin, bump or keep in step.
- Runner: `ubuntu-latest`. Every job gets `timeout-minutes: 10`. The default of six hours would let one hung job eat a large part of the private plan's monthly minutes.
- Concurrency: the group is `ci-${{ github.event.pull_request.number || github.run_id }}`, with `cancel-in-progress: true`.
  - Runs for one pull request share a group, so a new push cancels the older run.
  - Every other run gets a group of its own and is never cancelled.
  - The release workflow will need its own group name, so the two never wait on each other.
- Alternatives considered:
  - One job running all three repository checks, which saves two billed minutes per run. Rejected: separate jobs run in parallel, and the pull request shows which check failed.
  - A matrix over Node 22, 24 and 26. Rejected: two more billed minutes per push, to test tooling the plugin doesn't ship.
  - `setup-node` with a fixed version. Rejected: a number to keep current, and one more action to pin.

### 2. Repository checks as Node scripts in `dev/ci/`

- Each check is a module with pure functions, behind one CLI, `dev/ci/cli.mjs`, run as `npm run ci`:
  - `npm run ci` runs all three, reports each, and exits non-zero if any failed;
  - `npm run ci -- <check>` runs one, which is how each job calls it;
  - `--base <ref>` sets the plugin version check's base, `origin/main` by default.
- Why Node rather than shell steps in the YAML:
  - it matches the rest of the tooling;
  - `npm test` can cover it offline;
  - it avoids differences between the runner's GNU tools and the BSD tools on the developer's Mac.
- The checks call `git` as a child process, as the simulator setup does, with arguments and never through a shell.

### 3. The versioning scheme

- A change that ships raises the highest part that applies:
  - **MAJOR** when a reader has to act after the update, or loses something the previous version kept: signing in again, choosing the Litres site again, books landing in another folder or under another file name, or the plugin needing firmware the previous version didn't.
  - **MINOR** when it adds something a reader can do: a list, search, a setting, a Litres site.
  - **PATCH** otherwise: fixes and wording, with the same features and the same files on the card.
- "Choosing the Litres site again" is the line for settings: every update already resets the rest of them, and only the site comes back.
- Needing newer firmware is MAJOR because readers on older firmware stay on the previous version. Once the catalog entry declares the firmware it needs, the store stops offering them the update. `prepare-release` writes that entry.
- **Before 1.0.0:** the parts mean the same, except that a change that would raise MAJOR raises MINOR instead, since nobody outside the project runs the plugin yet. The first public release ships as 1.0.0, a MAJOR step from whatever 0.x it follows.
- **Form:** digits only, without leading zeros. The firmware never offers a version with a suffix, so there are no pre-release versions. An unreleased build is tried from a branch, on the simulator or on a reader, as now. `test/manifest.test.mjs` already refuses suffixes, and now also leading zeros: `0.010.0` would be the same version as `0.10.0` to the firmware.
- **Where it's written:** a "Plugin versions" section at the end of `docs/development.md`, before "Continuous integration". It gives an example of each part.
- Alternatives considered:
  - Calendar versions (`2026.12.0`). Rejected: they say when a version shipped, not what it asks of a reader.
  - A plain counter. Rejected: it tells readers nothing.

### 4. The plugin version check

- **Changed files:** `git diff --name-only --no-renames $(git merge-base <base> HEAD) HEAD -- litres/`, without `litres/README.md`. With `--no-renames`, a moved file shows under both names, so moving a file into or out of `litres/` counts.
- **Versions:** `litres/manifest.json` at `<base>` and at `HEAD`.
  - Parsed as MAJOR.MINOR.PATCH, the form `test/manifest.test.mjs` enforces, and compared part by part as numbers.
  - The check passes when no counted file changed, or when HEAD's version is one step above the base's: PATCH raised by one; MINOR raised by one with PATCH 0; or MAJOR raised by one with MINOR and PATCH 0.
  - A failure names the changed files, both versions, and the three versions that would pass. From 0.10.0, those are 0.10.1, 0.11.0 and 1.0.0.
- **Why one step, rather than any higher version:**
  - A skipped number looks to readers like a release they missed.
  - A version with two parts raised, such as 0.11.1 from 0.10.0, doesn't say which kind of change it is.
  - Which part to raise stays the author's call. The check can't tell a fix from a feature.
- **In the workflow:** a pull request is checked out as GitHub's merge commit, whose first parent is the base branch's tip.
  - The job checks out with `fetch-depth: 2` and passes `--base HEAD^1`.
  - So the comparison is with the base branch as it is now: a pull request that another one overtook has to take the next version after the new base's.
- **Locally:** the default `--base origin/main` compares with what was last fetched.
  - The merge base makes a branch that is behind `main` count only its own changes.
  - It compares commits, so uncommitted edits don't count.
- **When it doesn't run:** on pushes to `main` and in called runs. The pull request already checked the change, and the release workflow compares the version with the last release itself.

### 5. The tracked-paths check

- It lists `git ls-files -z`. A file fails when its first path segment isn't one of `.claude`, `.github`, `dev`, `docs`, `litres`, `openspec`, `test`, `LICENSE`, `README.md` or `package.json`. The list is a constant in `dev/ci/`. It is still the whole of `main`'s top level. If `rename-to-litres-crosspoint` or `move-to-crosspoint-2-1` lands first with a new top-level entry, this branch's run names its files once rebased, and the entry goes into the list here.
- A failure names up to 20 files and counts the rest.
- Why list what belongs rather than what doesn't: a new file fails by default, whatever its name, and adding a top-level entry becomes a deliberate edit in the same pull request.
- It runs on every trigger, so it also covers the tree a release is built from.

### 6. OpenSpec validation

- The job installs the pinned CLI with `npm install --global --ignore-scripts @fission-ai/openspec@1.14.1`, then runs `npm run ci -- openspec`. That runs all of these with `--json`, and fails if any fails:
  - `openspec validate --specs --strict --no-interactive`;
  - `openspec validate --archived --no-interactive`;
  - `openspec validate <name> --type change --strict --no-interactive`, for each folder in `openspec/changes/`, other than `archive`, that has a `specs/` folder.
- **Which issues fail it:** every error and every warning, with two exceptions that the check prints by name:
  - "Requirement text is very long" for a requirement that `LONG_REQUIREMENTS` in `dev/ci/openspec.mjs` lists, by spec and name. Any other long requirement fails, and the failure says to shorten it, moving detail into its scenarios, or to list it in the same pull request.
  - An archived change's open tasks, when all of them sit under a `## ` heading that says they are for the developer, such as `## 7. For the developer`. Any other open task fails.
  - Why the list: under 1.14.1, six requirements on `main` fail strict mode on length alone, and nothing else. They state the fake's, the simulator check's and the README's behaviour in full, as the project wrote requirements before; the CLI's earlier releases rated the length a note. Listing them by name, rather than letting the warning through for every requirement, keeps a new long requirement from passing unnoticed. The sixth, in `supported-firmware`, came with `move-to-crosspoint-2-1`; keeping the list at five would mean rewording that change's requirement.
  - Why the developer's section: the project leaves what needs a real reader or the developer's phone as an open task in the change's `tasks.md`, and `move-to-crosspoint-2-1` was archived that way. A forgotten task elsewhere in `tasks.md` still fails.
  - Strict mode stays for everything else, such as a requirement without a scenario, which the CLI also rates a warning.
  - The check reads the CLI's JSON, so a change of the warning's wording in another CLI version fails the check rather than passing silently. The version is pinned, so that only happens with an upgrade.
  - Alternatives considered: shortening the six requirements in this change, which rewrites three other capabilities' specs for a CI change; letting the length warning through for every requirement, which this change first did, and which let `supported-firmware`'s pass unnoticed; validating the main specs without `--strict`, which lets a requirement without a scenario through; and dropping `--archived`, which stops catching a forgotten task. Shortening a listed requirement means removing it from the list in the same pull request, and a test fails while the list names a requirement no spec has.
- **The same CLI locally:** the check compares `openspec --version` with the pinned version, and fails if it differs or there is none, naming both and the install command. Two releases of the CLI judge the same specs differently: 1.6.0 has no `--archived` and passes the long requirements, so a local pass with another version means nothing for the pull request.
- **Why a global install rather than `npx`:** the command is then `openspec` both on the runner and on the developer's machine, so the check calls one command in both places.
- **The pin:** it lives in `ci.yml`, in the install step. The check reads it there at runtime, and a test compares it with `docs/updating-dev-dependencies.md`, so upgrading the CLI means changing both. The docs' OpenSpec section says so.
- **Telemetry:** the CLI turns it off when `CI` is set, which Actions does. The job also sets `DO_NOT_TRACK=1`, so it doesn't rely on that detection.

### 7. Lockdown

- `ci.yml` has `permissions: contents: read` for the whole workflow, the only permission any of its jobs needs. The watch needs one more (decision 9).
- `actions/checkout` runs with `persist-credentials: false` in both workflows, so no token stays in `.git/config` for later steps.
- Pull requests run through `pull_request`, never `pull_request_target`. A pull request from a fork then gets a read-only token and no secrets, and GitHub asks a maintainer to approve a first-time contributor's run.
- Every `uses:` names a full commit SHA, with the release in a comment, such as `# v7.0.1`. A test fails on any `uses:` in `.github/workflows/` that doesn't, local actions aside.
- No secrets: nothing either workflow runs needs one, and neither refers to any.

### 8. Dependabot for the pins

- `.github/dependabot.yml` covers the `github-actions` ecosystem:
  - It checks monthly.
  - With `cooldown: default-days: 7`, a release has been public for a week before a pull request proposes it.
  - Its commit messages start `ci(deps):`, matching the repository's Conventional Commits.
- Dependabot keeps the version comment next to each SHA up to date.
- Alternative considered: Renovate. Rejected: it's an app to install, for one action. A regex rule could also track the firmware pin, but it would open pull requests the harness work still has to fill in (decision 9).

### 9. The firmware watch

- **The workflow:** `.github/workflows/firmware-watch.yml`.
  - It triggers on `schedule`, daily at `17 6 * * *` (UTC), and on `workflow_dispatch`, and on nothing else.
  - Permissions: `contents: read` and `issues: write`.
  - Concurrency group `firmware-watch` with `cancel-in-progress: false`, so two runs never open the same issue twice.
  - One job on `ubuntu-latest` with `timeout-minutes: 10`: checkout, then `npm run firmware-watch -- --open-issues` on the runner's Node, with `GH_TOKEN: ${{ github.token }}` and `GH_REPO: ${{ github.repository }}`.
- **What it reads from the repository**, on every run:
  - `FIRMWARE_REPO` and `FIRMWARE_COMMIT`, imported from `test/harness/firmware.mjs`;
  - the watched files, from the two diff commands in "Re-checking against newer firmware" in `docs/development.md`: the paths after `git diff <pin> <tag> --` for the firmware, where `freeink-sdk` stands for the submodule, and after `git -C freeink-sdk diff <old> <new> --` for the SDK. It fails, naming the section, if it finds neither.
  - Why read the docs rather than keep two constants beside a test: the docs' list is the one a developer edits when moving the pin, and `move-to-crosspoint-2-1` changes it (`PluginHost.js.inc` is gone at 2.1.0). With constants, that change would fail this change's test, or the other way round, depending on which lands first.
- **Versions from tags:** a tag is a version when it reads `v` (optional, any case), three numbers, and an optional pre-release suffix: `1.6.0`, `v1.5.0`, `2.0.0rc`, `v1.5.0-rc-4`, `2.2.0-rc.1`. Versions compare by their numbers; a pre-release comes before the release with the same numbers; two suffixes compare as text, with runs of digits as numbers. The issue's title names the version without the `v`.
- **Which releases count:**
  1. List the firmware repository's 30 latest releases, pre-releases included, drafts left out.
  2. Walk the releases whose tags are versions from the highest down, resolving each tag to its commit and comparing the pin with it. Stop at the first the pin contains (`behind` or `identical`): that's the newest release the pin has, and nothing at or below it counts.
  3. A release above it counts when the comparison has commits ahead of the pin, whether `ahead` or `diverged`.
  4. A tag that isn't a version is compared too, and counts when it has commits ahead of the pin, since nothing orders it.
  - Why the version floor: `v1.5.0-rc-4` is `diverged` from every pin, with a release-branch commit of its own. "Commits the pin lacks" alone would open an issue for it at any pin. With the floor, the current pin's watch counts 2.0.0rc, 2.0.0, 2.1.0rc and 2.1.0, and at 2.1.0's commit it counts nothing.
  - Walking down from the highest stops early: at a pin that is a release's commit, one comparison settles the run.
- **Issues:** it skips a release that already has an issue, open or closed, with the label `firmware-release` and the title `Check the plugin against CrossPoint <version>`, comparing versions without their `v`. Closing an issue without moving the pin means "not this one". It reads issues by label rather than by search, so it sees an issue opened a moment before. It opens the missing issues, the oldest release first, and creates the label if it's missing.
- **The issue:**
  - the tag, whether it's a pre-release, the publication date, and a link to the release;
  - the release's commit, how many commits it has past the pin, and a link to the comparison;
  - which of the watched firmware files changed, were added or were removed, or that none did;
  - if `freeink-sdk` moved, its commit at the pin and at the release, and which of its watched files changed;
  - the re-check's diff commands, filled in with the pin and the release's commit;
  - a link to "Re-checking against newer firmware" in this repository.
- **Changed files** come from the two commits' file trees, compared path by path, rather than from the comparison's file list, which stops at 300 files. 2.1.0 changed more than 300 files since `83f9cc0`.
- **The release's notes aren't copied.** They're someone else's text, and the link reaches them.
- **Text from GitHub:** the tag is the only text from a release that reaches the issue, as a code span that its own backticks can't close. The commands name commits, which are hex, never the tag, so a pasted command can't run anything a tag holds. Everything goes to `gh` as arguments or as JSON on its standard input, never through a shell, and never into a `${{ }}` expression.
- **Talking to GitHub:** with `gh`, which the runners and the developer's machine have. The repository for issues is the one `gh` resolves: `GH_REPO` in the workflow, the checkout's remote locally.
- **Locally:** `npm run firmware-watch` prints the releases past the pin and the issue each would get, and opens none. `--open-issues` is what the workflow passes.
- **The pin's policy:** from now on, it moves to a release's commit, the firmware readers run, rather than to a `develop` commit. The pull request that moves it references the watch's issue. `move-to-crosspoint-2-1` does this for 2.1.0 before the watch exists; the watch's first run then finds nothing.
- **Cost:** one billed minute a day while the repository is private, some 30 a month.
- Alternatives considered:
  - A draft pull request that moves the pin. Rejected: it needs write access to contents and pull requests, no checks run on it until someone pushes, and the harness and simulator work stays manual anyway.
  - Renovate (decision 8).
  - Dependabot's `gitsubmodule` ecosystem. Rejected: it follows a branch, not releases, and needs the firmware as a submodule.
  - Ordering releases by publication date rather than version. Rejected: a fix release for an older line, published later, would count as newer than the pin's release.

### 10. Tests that keep the workflows honest

`test/ci.test.mjs` and `test/firmware-watch.test.mjs` run offline and read the workflow files as text. The repository has no YAML parser and doesn't need one for these lines. They cover:

- the plugin version rule: the spec's cases, on lists of paths and version strings;
- the tracked-paths rule, on lists of paths;
- which changes get validated, on a temporary `openspec/changes/` tree, and which of the CLI's issues fail the check, on recorded output;
- the OpenSpec version in `ci.yml`, which must equal the documented one;
- every `uses:`, which must be pinned to a 40-character SHA;
- `dependabot.yml`, which must cover `github-actions`;
- the watch's versions and selection, on recorded GitHub responses: tags with and without a `v` and with each kind of suffix, a release ahead, behind, identical and diverged, one below the pin's release, a pre-release, a release with an open or a closed issue, and a tag that isn't a version;
- the issue's text, with a tag holding backticks and shell syntax;
- the watched files, read from the real docs and from edited copies;
- the two workflows' permissions and triggers: `ci.yml` has `contents: read` alone, and the watch `contents: read` and `issues: write` alone, on `schedule` and `workflow_dispatch` only;
- the continuous integration section of `docs/development.md`, which must name each check, `npm run ci`, the OpenSpec version and the README exception.

`test/manifest.test.mjs` also refuses a version with leading zeros, and checks that the "Plugin versions" section names the three parts, 1.0.0 and the one-step rule.

### 11. Docs

- `docs/development.md` opens by asking for any supported Node release, rather than Node 22 or newer, and `package.json` drops `engines`. Like sd-plugins, the project names no Node version.
- `docs/development.md` gains a "Plugin versions" section and a "Continuous integration" section at the end.
  - "Plugin versions" covers the three parts with an example of each, 1.0.0 as the first public release, the digits-only form, and the one-step check.
  - "Continuous integration" covers:
    - what runs when, on the runner's Node;
    - the version rule and the list of top-level paths;
    - local runs, and the OpenSpec version they need;
    - what stays local, and why;
    - that while the repository is private, the checks show on pull requests without being required;
    - the watch, in a line that points to "Re-checking against newer firmware".
- "Re-checking against newer firmware" opens with the watch:
  - the issue it opens for each release past the pin;
  - that the pin moves to a release's commit, in a pull request that references the issue;
  - that the watch reads the files to look for from the diff commands below;
  - `npm run firmware-watch`, and starting the workflow by hand from the Actions tab;
  - turning it back on if GitHub has turned it off.

  Its diff command compares the pin with the release's tag, rather than with `origin/develop`.
- `docs/updating-dev-dependencies.md` gains a row for the GitHub Actions pins, which Dependabot keeps current. Its OpenSpec section notes that `ci.yml` pins the same CLI version.
- These edits stay inside the sections they name, and the new sections go at the end, since `rename-to-litres-crosspoint` and `move-to-crosspoint-2-1` edit `docs/development.md` in parallel. The move to 2.1.0 rewrites the re-check's commands; whichever lands second keeps both the watch's paragraph and the new pin and files.

## Risks / Trade-offs

- [The first run on Linux or the runner's Node fails in a way nobody has seen] → The scan and the tests' explicit platforms make it unlikely. Task 5.1 runs the workflow before merging and fixes whatever it shows.
- [Timing-sensitive tests fail on a loaded runner] → On 2026-12-22, one sign-in test that lets a code expire after 100 ms failed on the developer's machine under a load average above 100, and passes otherwise. A 2-vCPU runner runs one job at a time. If it shows up in CI, the test gets more slack rather than a retry.
- [The OpenSpec CLI's dependencies aren't locked: a global install resolves its dependencies afresh] → `--ignore-scripts` keeps install scripts from running. The job's token is read-only and it has no secrets, so a bad dependency can only read what the job checked out.
- [The listed long requirements stay long] → The check prints each one on every run, and a new one fails until someone shortens it or lists it on purpose (decision 6).
- [A task marked for the developer is never done] → The check prints it on every run, so it stays in sight until the developer checks it off.
- [A developer's `openspec` is another version, and `npm run ci` fails] → The failure names both versions and the install command. `npm run ci -- plugin-version tracked-paths` runs the other two meanwhile.
- [GitHub moves its runners past Node 22, and nothing tests older releases any more] → The plugin itself never runs on Node. The tooling uses nothing newer than Node 22 today, and a break on an older release shows up for whoever runs it there.
- [The runner's Node won't take a global install without elevated rights] → Task 5.1's first run shows it. The OpenSpec job then installs into a prefix inside the workspace and puts its `bin` on the PATH.
- [A hung job uses up the private plan's minutes] → Every job has a 10-minute limit, and a new push cancels the pull request's older run.
- [The local check compares with a stale `origin/main`] → The docs say to fetch first. The pull request's check compares with the base branch as it is.
- [A direct push to `main` skips the plugin version check] → Changes land through pull requests. Once the repository is public, a ruleset can require that.
- [The tracked-paths check only runs after a push] → It keeps stray files out of `main`. Staging explicit paths keeps them out of commits in the first place.
- [Dependabot's config can't be checked before it is on `main`] → A follow-up step checks its status page after the merge, where GitHub reports config errors.
- [The author raises the wrong part] → The check enforces one step only. The docs give an example of each part, and review catches the rest.
- [The watch can't run before it is on `main`: `schedule` and `workflow_dispatch` use the default branch's workflows] → Its logic is tested offline, and a local run shows what it would open. A follow-up step starts it by hand after the merge.
- [GitHub turns the watch off after 60 days without activity in a public repository] → GitHub emails before it does. The docs say how to turn it back on.
- [The re-check's diff commands change form, and the watch can't read them] → A test reads the real docs, so the pull request that changes them fails `npm test` and names the section.
- [CrossPoint tags a release in a form the watch doesn't read as a version] → It is still compared with the pin and counts when it has commits the pin lacks. The issue then needs a human to judge it.
- [The file trees are cut short past 100,000 entries] → The firmware has about 1,500. The watch fails, naming the tree, if GitHub says a tree was cut short.
- [The watch's token can write issues] → It runs only `main`'s code, on its schedule or by hand, and can't push code or touch pull requests.
