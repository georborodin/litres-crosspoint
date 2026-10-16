# Design

## Context

- The tooling runs on Node 22 or newer with no packages. `npm test` runs offline: the fake runs in-process, and the harness refuses hosts other than loopback. On the developer's machine its 405 tests take under five seconds.
- The tests run on the developer's Mac with Node 26. Linux and Node 22 are untested, but there are reasons to expect them to work:
  - A scan for language and library features newer than Node 22 found none.
  - Tests that depend on the host OS pass it in explicitly (`sampleFor`, `findChrome`).
  - The contract check's tests give it an empty environment, and the one that starts its CLI removes `CI` first. So its refusal to run in CI doesn't trip them.
- What GitHub offers while the repository is private on the free plan:
  - Actions runs, with 2,000 Linux minutes a month, on 2-vCPU runners.
  - Branch protection and rulesets answer "Upgrade to GitHub Pro or make this repository public", so no check can be required yet.
  - Public repositories get unmetered minutes and 4-vCPU runners.
- Pull requests land by rebase, so every commit of a pull request lands on `main`.
- OpenSpec validation as it stands:
  - `openspec validate --changes` fails every backlog proposal for lack of deltas, as expected until a change is planned.
  - `--specs --strict` and `--archived` pass today, and so does this change with `--strict`.
- The OpenSpec CLI:
  - It is the npm package `@fission-ai/openspec`, 1.14.1 here, as `docs/updating-dev-dependencies.md` records.
  - It needs Node 20.19 or newer and has no install scripts.
  - It turns off its telemetry and its update check when `CI` is set.
- The workflow needs two actions. Their latest releases are `actions/checkout` v7.0.1 and `actions/setup-node` v7.1.0.

## Goals / Non-Goals

**Goals:**

- One workflow file that the release workflow can call as its gate.
- Each repository check runs locally with the same code the workflow runs.
- Nothing to revisit when the repository goes public: the lockdown and the single `checks` result are in place from the start.

**Non-Goals:**

- Running the simulator check in CI. A later change can run it on a schedule and on request, once the simulator's request race is fixed.
- Requiring the checks before a merge, which needs a public repository.
- macOS and Windows runners. The tests don't depend on the host OS, and macOS minutes cost about ten times as much on a private repository.
- Linters and formatters, which would be the repository's first package dependencies.
- A git hook. `npm run ci` runs the checks on demand.

## Decisions

### 1. One workflow, ending in one result

- `.github/workflows/ci.yml` triggers on `pull_request`, on `push` to `main`, and on `workflow_call`.
- No path filters. A workflow skipped by a filter leaves a required check waiting, and a run costs minutes, not hours.
- Jobs:
  - `test`: a matrix over Node 22, 24 and 26, named `test (Node <n>)`, with `fail-fast: false` so each version reports its own result.
  - `openspec`.
  - `plugin-version`, only on `pull_request`.
  - `tracked-paths`.
  - `checks`: `needs` all the others, runs `if: always()`, and fails when any of them ended as `failure` or `cancelled`. A skipped job is fine, which covers `plugin-version` outside pull requests.
- Why one `checks` job: a ruleset requires checks by name, and matrix jobs carry the Node version in theirs. Requiring `checks` alone lets the matrix change without touching the ruleset.
- Runner: `ubuntu-latest`. Every job gets `timeout-minutes: 10`. The default of six hours would let one hung job eat a large part of the private plan's monthly minutes.
- Concurrency: the group is `ci-${{ github.event.pull_request.number || github.run_id }}`, with `cancel-in-progress: true`.
  - Runs for one pull request share a group, so a new push cancels the older run.
  - Every other run gets a group of its own and is never cancelled.
  - The release workflow will need its own group name, so the two never wait on each other.
- Alternative considered: one job running all three repository checks, which saves two billed minutes per run. Rejected: separate jobs run in parallel, and the pull request shows which check failed.

### 2. Repository checks as Node scripts in `dev/ci/`

- Each check is a module with pure functions, behind one CLI, `dev/ci/cli.mjs`, run as `npm run ci`:
  - `npm run ci` runs all three, reports each, and exits non-zero if any failed;
  - `npm run ci -- <check>` runs one, which is how each job calls it;
  - `--base <ref>` sets the plugin version check's base, `origin/main` by default.
- Why Node rather than shell steps in the YAML:
  - it matches the rest of the tooling;
  - `npm test` can cover it offline;
  - it avoids differences between the runner's GNU tools and the BSD tools on the developer's Mac.
- The checks call `git` as a child process, as the simulator setup does.

### 3. The plugin version check

- **Changed files:** `git diff --name-only --no-renames $(git merge-base <base> HEAD) HEAD -- litres/`, without `litres/README.md`. With `--no-renames`, a moved file shows under both names, so moving a file into or out of `litres/` counts.
- **Versions:** `litres/manifest.json` at `<base>` and at `HEAD`.
  - Parsed as MAJOR.MINOR.PATCH, the format `test/manifest.test.mjs` already enforces, and compared part by part as numbers.
  - The check passes when no counted file changed, or when HEAD's version is higher.
  - A failure names the changed files, both versions, and the version to exceed.
- **In the workflow:** a pull request is checked out as GitHub's merge commit, whose first parent is the base branch's tip.
  - The job checks out with `fetch-depth: 2` and passes `--base HEAD^1`.
  - So the comparison is with the base branch as it is now: a pull request that another one overtook has to raise its version again.
- **Locally:** the default `--base origin/main` compares with what was last fetched.
  - The merge base makes a branch that is behind `main` count only its own changes.
  - It compares commits, so uncommitted edits don't count.
- **When it doesn't run:** on pushes to `main` and in called runs. The pull request already checked the change, and the release workflow compares the version with the last release itself.

### 4. The tracked-paths check

- It lists `git ls-files -z`. A file fails when its first path segment isn't one of `.claude`, `.github`, `dev`, `docs`, `litres`, `openspec`, `test`, `LICENSE`, `README.md` or `package.json`. The list is a constant in `dev/ci/`.
- A failure names up to 20 files and counts the rest.
- Why list what belongs rather than what doesn't: a new file fails by default, whatever its name, and adding a top-level entry becomes a deliberate edit in the same pull request.
- It runs on every trigger, so it also covers the tree a release is built from.

### 5. OpenSpec validation

- The job installs the pinned CLI with `npm install --global --ignore-scripts @fission-ai/openspec@1.14.1`, then runs `npm run ci -- openspec`. That runs all of these, and fails if any fails:
  - `openspec validate --specs --strict --no-interactive`;
  - `openspec validate --archived --no-interactive`;
  - `openspec validate <name> --type change --strict --no-interactive`, for each folder in `openspec/changes/`, other than `archive`, that has a `specs/` folder.
- Locally, the check runs the `openspec` on the PATH and prints its version. Without one, it fails and says how to install the pinned version.
- **Why a global install rather than `npx`:** the command is then `openspec` both on the runner and on the developer's machine, so the check calls one command in both places.
- **The pin:** it lives in `ci.yml`. A test reads it there and compares it with `docs/updating-dev-dependencies.md`, so upgrading the CLI means changing both. The docs' OpenSpec section says so.
- **Telemetry:** the CLI turns it off when `CI` is set, which Actions does. The job also sets `DO_NOT_TRACK=1`, so it doesn't rely on that detection.

### 6. Lockdown

- `permissions: contents: read` for the whole workflow, the only permission any job needs.
- `actions/checkout` runs with `persist-credentials: false`, so no token stays in `.git/config` for later steps.
- Pull requests run through `pull_request`, never `pull_request_target`. A pull request from a fork then gets a read-only token and no secrets, and GitHub asks a maintainer to approve a first-time contributor's run.
- Every `uses:` names a full commit SHA, with the release in a comment, such as `# v7.0.1`. A test fails on any `uses:` in `.github/workflows/` that doesn't, local actions aside.
- No secrets: nothing the checks run needs one, and the workflow refers to none.
- `actions/setup-node` gets no dependency cache, since there is nothing to install.

### 7. Dependabot for the pins

- `.github/dependabot.yml` covers the `github-actions` ecosystem:
  - It checks monthly.
  - With `cooldown: default-days: 7`, a release has been public for a week before a pull request proposes it.
  - Its commit messages start `ci(deps):`, matching the repository's Conventional Commits.
- Dependabot keeps the version comment next to each SHA up to date.
- Alternative considered: Renovate. Rejected: it's an app to install, for two actions.

### 8. Tests that keep the workflow honest

`test/ci.test.mjs` runs offline and reads the workflow files as text. The repository has no YAML parser and doesn't need one for these lines. It covers:

- the plugin version rule: the spec's cases, on lists of paths and version strings;
- the tracked-paths rule, on lists of paths;
- which changes get validated, on a temporary `openspec/changes/` tree;
- the workflow's Node versions, which must include the oldest one `engines` accepts;
- the OpenSpec version in `ci.yml`, which must equal the documented one;
- every `uses:`, which must be pinned to a 40-character SHA;
- `dependabot.yml`, which must cover `github-actions`;
- the continuous integration section of `docs/development.md`, which must name each check, `npm run ci` and the README exception.

### 9. Docs

- `docs/development.md` gains a "Continuous integration" section at the end. It covers:
  - what runs when;
  - the version rule and the list of top-level paths;
  - local runs;
  - what stays local, and why;
  - that while the repository is private, the checks show on pull requests without being required.
- `docs/updating-dev-dependencies.md` gains a row for the GitHub Actions pins, which Dependabot keeps current. Its OpenSpec section notes that `ci.yml` pins the same CLI version.

## Risks / Trade-offs

- [The first run on Linux or Node 22 fails in a way nobody has seen] → The scan and the tests' explicit platforms make it unlikely. Task 4.1 runs the workflow before merging and fixes whatever it shows.
- [The OpenSpec CLI's dependencies aren't locked: a global install resolves its ten dependencies afresh] → `--ignore-scripts` keeps install scripts from running. The job's token is read-only and it has no secrets, so a bad dependency can only read what the job checked out.
- [A hung job uses up the private plan's minutes] → Every job has a 10-minute limit, and a new push cancels the pull request's older run.
- [The local check compares with a stale `origin/main`] → The docs say to fetch first. The pull request's check compares with the base branch as it is.
- [A direct push to `main` skips the plugin version check] → Changes land through pull requests. Once the repository is public, a ruleset can require that.
- [The tracked-paths check only runs after a push] → It keeps stray files out of `main`. Staging explicit paths keeps them out of commits in the first place.
- [Dependabot's config can't be checked before it is on `main`] → A follow-up step checks its status page after the merge, where GitHub reports config errors.
