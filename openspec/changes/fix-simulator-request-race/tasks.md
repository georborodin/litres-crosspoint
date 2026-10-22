# Tasks

No task here talks to production. The simulator check runs against the fake. Part 1 (groups 1 and 2) patches this repository. Part 2 (groups 3 to 5) reports the race to crosspoint-simulator, and posts nothing to GitHub before the repository owner approves the drafts (4.4).

## 1. Part 1: the patch

- [ ] 1.1 In a clone of crosspoint-simulator at `a4397d2`, outside the setup's cache, change `src/WebServer.cpp` so that the worker reads each request and `handleClient()` answers it, with `stop()` waking a waiting worker (design §1 to §3). Export the diff as `dev/simulator/main-loop-handlers.patch` (design §4). Verify:
  - the patch applies with `git apply --check` to a clean `a4397d2`, alone and after `software-renderer.patch`;
  - it changes `src/WebServer.cpp` only, in that file's own formatting;
  - the simulator builds with both patches at firmware `83f9cc0`;
  - the simulator's own `test/web_manager_smoke.py`, unchanged, passes against that build.
- [ ] 1.2 Turn `PATCH_FILE` in `dev/simulator/lib.mjs` into the list `PATCH_FILES`, with `main-loop-handlers.patch` after `software-renderer.patch`, and apply each in `dev/simulator/setup.mjs` (design §4). Add a test in `test/simulator.test.mjs` that each patch exists and that "Running in the simulator" names it. Verify:
  - `npm run simulator:setup` applies both patches and builds, and a second run finds both applied and compiles nothing;
  - `npm test` passes.

## 2. Part 1: the check and the docs

- [ ] 2.1 In `dev/simulator/check.mjs`, have `openCard()` load the page once and wait up to 20 seconds, then fail naming what the card shows. Drop the comment about the simulator mishandling requests (design §5). Verify that `npm run simulator:check` passes.
- [ ] 2.2 In "Running in the simulator" in `docs/development.md`, list the patch among the setup's fixes, and drop the two paragraphs on mishandled and lost requests. In "Re-checking against newer firmware", speak of the setup's patches, and say to drop `main-loop-handlers.patch` once a simulator commit has the fix (design §6). Verify that `npm test` passes, including the tests that the docs name the pinned commits and the patches.
- [ ] 2.3 Run `npm run simulator:check` ten times in a row at firmware `83f9cc0` and simulator `a4397d2`, with both patches. All ten must pass. When a run fails, record its step and the cause its log shows, fix the cause, and start the count again. Record the outcome here: the runs, their durations, and any failure.

## 3. Part 2: the reproduction

- [ ] 3.1 In the clone from 1.1, add the step from design §7 to `test/web_manager_smoke.py`. In a separate cache (`LITRES_SIM_DIR`), build the simulator at `a4397d2` twice: unmodified, and with the fix alone. Run the smoke test ten times against each, starting from a few hundred requests. Pick the count so that the unmodified build fails nearly every run and the step takes seconds. Record, for each build, how many runs failed, after how many requests, and what the wrong answers listed. If `/api/files?path=` seldom fails, use another request that the web manager answers from its fields, and record which one.
- [ ] 3.2 Repeat 3.1's two builds at crosspoint-reader `develop`'s head on the day, if it builds with simulator `main`. Record the commit and the outcome, or the build error.

## 4. Part 2: the drafts

- [ ] 4.1 In the clone, commit the fix and then the test step, with the line in `CLAUDE.md`'s design notes, as two commits on upstream `main` (design §8). If `main` has moved past `a4397d2`, rebase onto it, and if `src/WebServer.cpp` changed, update the patch in `dev/simulator/` to match. Verify:
  - the first commit's diff is `dev/simulator/main-loop-handlers.patch`, byte for byte;
  - the smoke test fails at `main` and passes at the second commit, as in 3.1.
- [ ] 4.2 Draft the issue in `upstream/issue.md` in this change's folder, under Symptom, Root cause, Scope and Fix, with the reproduction and the numbers from 3.1 and 3.2 (design §8).
- [ ] 4.3 Draft the PR's title and description in `upstream/pull-request.md`, with the testing from 1.1, 2.3, 3.1 and 4.1 (design §8).
- [ ] 4.4 Show the repository owner both drafts and the branch's two commits. Make the changes they ask for, keeping the first commit equal to the patch. Go on only once they approve.

## 5. Part 2: filing

- [ ] 5.1 Once the owner approves: fork crosspoint-reader/crosspoint-simulator to their account, push the branch, file the issue from `upstream/issue.md`, then open the PR from `upstream/pull-request.md` with `Fixes #<issue>`. Comment on #16 in this repository with both links. Record the links here.
- [ ] 5.2 Add the links to the proposal's What Changes and Impact, and the PR's link to "Re-checking against newer firmware". Make the drafts in `upstream/` match what was posted. Verify that `npm test` passes.

## 6. Integration

- [ ] 6.1 On the branch rebased onto `main`, run `npm test` and confirm it passes offline, with `NODE_USE_ENV_PROXY=1` and every proxy set to `127.0.0.1:9`. Record the outcome here.
- [ ] 6.2 If `main` changed `dev/simulator/`, `litres/` or the pins since 2.3, run the check ten times again on the rebased branch. Record the outcome here.

## Workflow follow-up

- Open the implementation PR in this repository, referencing #16. #15, which planned the change, lands first or closes in its favour.
- Sync the main specs and archive `fix-simulator-request-race` in that PR. Merging it closes #16.
- Once the upstream PR merges, plan the change that moves `SIMULATOR_COMMIT` to a commit with the fix and drops the patch.
