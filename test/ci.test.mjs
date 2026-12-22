// The repository checks in dev/ci/ and the workflows that run them. All of it
// runs offline: git runs on temporary repositories, and the OpenSpec CLI is
// replaced by recorded output.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';

import {
  LONG_REQUIREMENTS,
  changesToValidate,
  checkOpenSpec,
  installCommand,
  isDeveloperSection,
  isLengthWarning,
  judgeReport,
  openTasks,
  pinnedVersion,
} from '../dev/ci/openspec.mjs';
import { checkPluginVersion, countedFiles, nextVersions, parseVersion, pluginVersionVerdict } from '../dev/ci/plugin-version.mjs';
import { runChecks } from '../dev/ci/run.mjs';
import { MAX_NAMED, TOP_LEVEL, strayFiles, trackedPathsVerdict } from '../dev/ci/tracked-paths.mjs';
import { entries, topLevelBlock, unpinnedActions, workflowProblems } from './workflow-text.mjs';

const root = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');

const tempDirs = [];
after(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

function tempDir() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ci-test-'));
  tempDirs.push(dir);
  return dir;
}

// ---------------------------------------------------------------------------
// The plugin version rule, on path lists and version strings.

const verdict = (changed, base, head) =>
  pluginVersionVerdict({ changed, baseRef: 'main', versions: () => ({ base, head }) });
const text = (result) => result.lines.join('\n');

test('a plugin file changed without a new version fails, naming the file and the three next versions', () => {
  const result = verdict(['litres.crosspoint-plugin/plugin.js'], '0.10.0', '0.10.0');
  assert.equal(result.ok, false);
  assert.match(text(result), /litres\.crosspoint-plugin\/plugin\.js/);
  assert.match(text(result), /0\.10\.1, 0\.11\.0 or 1\.0\.0/);
  assert.match(text(result), /0\.10\.0 here and 0\.10\.0 on main/);
});

test('a plugin file changed with the next version passes, for each part', () => {
  assert.equal(verdict(['litres.crosspoint-plugin/device.json'], '0.10.0', '0.11.0').ok, true);
  for (const head of ['1.2.4', '1.3.0', '2.0.0']) assert.equal(verdict(['litres.crosspoint-plugin/plugin.js'], '1.2.3', head).ok, true, head);
  assert.match(text(verdict(['litres.crosspoint-plugin/plugin.js'], '1.2.3', '1.3.0')), /the next MINOR/);
});

test('versions compare as numbers: 0.10.0 follows 0.9.0', () => {
  assert.equal(verdict(['litres.crosspoint-plugin/plugin.js'], '0.9.0', '0.10.0').ok, true);
});

test('a skipped version, two parts raised, or a lower version fails', () => {
  const skipped = verdict(['litres.crosspoint-plugin/plugin.js'], '0.10.0', '0.12.0');
  assert.equal(skipped.ok, false);
  assert.match(text(skipped), /0\.10\.1, 0\.11\.0 or 1\.0\.0/);
  assert.equal(verdict(['litres.crosspoint-plugin/plugin.js'], '0.10.0', '0.11.1').ok, false);
  assert.equal(verdict(['litres.crosspoint-plugin/plugin.js'], '0.10.0', '0.9.0').ok, false);
  assert.equal(verdict(['litres.crosspoint-plugin/plugin.js'], '0.10.0', '0.10.0-rc.1').ok, false);
});

test('a base branch that moved on needs the version after its own', () => {
  // main went to 0.11.0 while this branch also went from 0.10.0 to 0.11.0.
  const result = verdict(['litres.crosspoint-plugin/plugin.js'], '0.11.0', '0.11.0');
  assert.equal(result.ok, false);
  assert.match(text(result), /0\.11\.1, 0\.12\.0 or 1\.0\.0/);
});

test('the READMEs alone need no new version, and nothing in the plugin\'s folder passes without reading the versions', () => {
  const unread = () => assert.fail('the versions should not be read');
  for (const changed of [['litres.crosspoint-plugin/README.md'], ['litres.crosspoint-plugin/README.ru.md'],
    ['litres.crosspoint-plugin/README.md', 'litres.crosspoint-plugin/README.ru.md'], [], ['docs/development.md']]) {
    const result = pluginVersionVerdict({ changed, baseRef: 'main', versions: unread });
    assert.equal(result.ok, true, changed.join());
  }
  assert.equal(verdict(['litres.crosspoint-plugin/README.md', 'litres.crosspoint-plugin/plugin.js'], '0.10.0', '0.10.0').ok, false);
  // The Hub shows one DETAILS.md for each version, so that one counts.
  assert.deepEqual(countedFiles(['litres.crosspoint-plugin/README.md', 'litres.crosspoint-plugin/plugin.js', 'litres.crosspoint-plugin/DETAILS.md', 'docs/x.md']),
    ['litres.crosspoint-plugin/plugin.js', 'litres.crosspoint-plugin/DETAILS.md']);
});

test('a base version that isn\'t MAJOR.MINOR.PATCH fails, saying so', () => {
  const result = verdict(['litres.crosspoint-plugin/plugin.js'], '0.10', '0.11.0');
  assert.equal(result.ok, false);
  assert.match(text(result), /"0\.10", which isn't MAJOR\.MINOR\.PATCH/);
});

test('versions have digits only, without leading zeros, and each part steps on its own', () => {
  assert.deepEqual(parseVersion('0.10.0'), [0, 10, 0]);
  for (const bad of ['0.010.0', '01.0.0', 'v1.0.0', '1.0.0-rc.1', '1.0', '1.0.0.0', ' 1.0.0']) assert.equal(parseVersion(bad), null, bad);
  assert.deepEqual(nextVersions('0.10.0'), ['0.10.1', '0.11.0', '1.0.0']);
  assert.deepEqual(nextVersions('1.2.3'), ['1.2.4', '1.3.0', '2.0.0']);
});

// ---------------------------------------------------------------------------
// The plugin version check's git side, on a temporary repository.

function git(cwd, ...args) {
  const result = spawnSync('git', ['-c', 'user.name=CI test', '-c', 'user.email=ci@example.invalid', '-c', 'commit.gpgsign=false',
    '-c', 'core.hooksPath=/dev/null', ...args], { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
}

function write(dir, file, content) {
  mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  writeFileSync(path.join(dir, file), content);
}

const manifest = (version) => JSON.stringify({ title: 'Litres', mount: 'settings', version }) + '\n';

function pluginRepo() {
  const dir = tempDir();
  git(dir, 'init', '-q', '-b', 'main');
  write(dir, 'litres.crosspoint-plugin/manifest.json', manifest('0.10.0'));
  write(dir, 'litres.crosspoint-plugin/plugin.js', '// card\n');
  write(dir, 'litres.crosspoint-plugin/README.md', '# Litres\n');
  write(dir, 'docs/development.md', '# Development\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'main');
  git(dir, 'checkout', '-q', '-b', 'feature');
  return dir;
}

const commit = (dir, message) => {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', message);
};

test('on a branch, a committed plugin change without a new version fails and names the file', () => {
  const dir = pluginRepo();
  write(dir, 'litres.crosspoint-plugin/plugin.js', '// card, changed\n');
  commit(dir, 'change the card');
  const result = checkPluginVersion({ base: 'main', cwd: dir });
  assert.equal(result.ok, false);
  assert.match(text(result), /litres\.crosspoint-plugin\/plugin\.js/);
  assert.match(text(result), /0\.10\.1, 0\.11\.0 or 1\.0\.0/);

  write(dir, 'litres.crosspoint-plugin/manifest.json', manifest('0.11.0'));
  commit(dir, 'bump');
  assert.equal(checkPluginVersion({ base: 'main', cwd: dir }).ok, true);
});

test('on a branch, uncommitted edits and README changes don\'t count', () => {
  const dir = pluginRepo();
  write(dir, 'litres.crosspoint-plugin/README.md', '# Litres, reworded\n');
  commit(dir, 'reword');
  write(dir, 'litres.crosspoint-plugin/plugin.js', '// not committed\n');
  assert.equal(checkPluginVersion({ base: 'main', cwd: dir }).ok, true);
});

test('moving a file out of the plugin\'s folder counts as a plugin change', () => {
  const dir = pluginRepo();
  mkdirSync(path.join(dir, 'dev'));
  renameSync(path.join(dir, 'litres.crosspoint-plugin/plugin.js'), path.join(dir, 'dev/plugin.js'));
  commit(dir, 'move');
  const result = checkPluginVersion({ base: 'main', cwd: dir });
  assert.equal(result.ok, false);
  assert.match(text(result), /litres\.crosspoint-plugin\/plugin\.js/);
});

test('a branch behind main counts only its own changes, and needs the version after main\'s', () => {
  const dir = pluginRepo();
  write(dir, 'litres.crosspoint-plugin/plugin.js', '// card, changed here\n');
  write(dir, 'litres.crosspoint-plugin/manifest.json', manifest('0.11.0'));
  commit(dir, 'feature at 0.11.0');
  git(dir, 'checkout', '-q', 'main');
  write(dir, 'litres.crosspoint-plugin/device.json', '{}\n');
  write(dir, 'litres.crosspoint-plugin/manifest.json', manifest('0.11.0'));
  commit(dir, 'another change takes 0.11.0');
  git(dir, 'checkout', '-q', 'feature');
  // Against the merge base, only the branch's own file counts; against main's
  // version, 0.11.0 is no longer the next one.
  const result = checkPluginVersion({ base: 'main', cwd: dir });
  assert.equal(result.ok, false);
  assert.match(text(result), /litres\.crosspoint-plugin\/plugin\.js/);
  assert.doesNotMatch(text(result), /litres\.crosspoint-plugin\/device\.json/);
  assert.match(text(result), /0\.11\.1, 0\.12\.0 or 1\.0\.0/);
});

test('on a merge commit, HEAD^1 is the base, as in the pull request\'s job', () => {
  const dir = pluginRepo();
  write(dir, 'litres.crosspoint-plugin/plugin.js', '// card, changed\n');
  commit(dir, 'change the card');
  git(dir, 'checkout', '-q', 'main');
  git(dir, 'merge', '-q', '--no-ff', '--no-edit', 'feature');
  const result = checkPluginVersion({ base: 'HEAD^1', cwd: dir });
  assert.equal(result.ok, false);
  assert.match(text(result), /0\.10\.0 here and 0\.10\.0 on HEAD\^1/);
});

// The base branch has no manifest in the plugin's folder before the change
// that names the folder lands.
test('a base branch without the plugin\'s manifest accepts the version, and says so', () => {
  const dir = tempDir();
  git(dir, 'init', '-q', '-b', 'main');
  write(dir, 'litres/manifest.json', manifest('0.13.0'));
  commit(dir, 'main, with the plugin in litres/');
  git(dir, 'checkout', '-q', '-b', 'feature');
  renameSync(path.join(dir, 'litres'), path.join(dir, 'litres.crosspoint-plugin'));
  write(dir, 'litres.crosspoint-plugin/manifest.json', manifest('1.0.0'));
  commit(dir, 'name the folder for Plugin Hub');
  const result = checkPluginVersion({ base: 'main', cwd: dir });
  assert.equal(result.ok, true, text(result));
  assert.match(text(result), /main has no litres\.crosspoint-plugin\/manifest\.json, so the version, 1\.0\.0, has none to come after/);
  // A base git doesn't know is an error, not a base without a manifest.
  assert.throws(() => checkPluginVersion({ base: 'nowhere', cwd: dir }), /nowhere/);
});

test('a manifest the check can\'t read fails, naming where', () => {
  const dir = pluginRepo();
  write(dir, 'litres.crosspoint-plugin/plugin.js', '// card, changed\n');
  rmSync(path.join(dir, 'litres.crosspoint-plugin/manifest.json'));
  commit(dir, 'drop the manifest');
  assert.throws(() => checkPluginVersion({ base: 'main', cwd: dir }), /Can't read litres\.crosspoint-plugin\/manifest\.json at HEAD/);
});

// ---------------------------------------------------------------------------
// The tracked-paths rule.

test('every top-level entry of the project is listed, and only those pass', () => {
  assert.deepEqual(TOP_LEVEL, ['.claude', '.github', 'dev', 'docs', 'litres.crosspoint-plugin', 'openspec', 'test', 'LICENSE', 'README.md', 'package.json']);
  const listed = ['LICENSE', 'README.md', 'package.json', '.claude/skills/x/SKILL.md', '.github/workflows/ci.yml', 'dev/ci/cli.mjs',
    'docs/development.md', 'litres.crosspoint-plugin/device.json', 'openspec/config.yaml', 'test/ci.test.mjs'];
  assert.deepEqual(strayFiles(listed), []);
  assert.equal(trackedPathsVerdict(listed).ok, true);
});

test('a stray file at the root fails and is named', () => {
  const result = trackedPathsVerdict(['README.md', 'notes.md']);
  assert.equal(result.ok, false);
  assert.match(text(result), /^ {2}notes\.md$/m);
  assert.match(text(result), /TOP_LEVEL in dev\/ci\/tracked-paths\.mjs/);
});

test('files under a stray folder fail and are named', () => {
  const result = trackedPathsVerdict(['dev/a.mjs', 'scratch/a.txt', 'scratch/b/c.txt', 'litresX/x']);
  assert.equal(result.ok, false);
  for (const file of ['scratch/a.txt', 'scratch/b/c.txt', 'litresX/x']) assert.ok(result.lines.includes('  ' + file), file);
});

test('past 20 stray files, the failure names 20 and counts the rest', () => {
  const stray = Array.from({ length: 23 }, (_, i) => `stray-${i}.txt`);
  const result = trackedPathsVerdict(stray);
  assert.equal(result.lines.filter((line) => /^ {2}stray-/.test(line)).length, MAX_NAMED);
  assert.match(text(result), /and 3 more/);
});

// ---------------------------------------------------------------------------
// OpenSpec validation.

const LONG = 'Requirement text is very long (>500 characters). Move examples and edge cases into scenarios, or split it into separate requirements that each state one behavior.';

test('the changes validated are the active ones with delta specs', () => {
  const dir = tempDir();
  for (const name of ['with-deltas', 'backlog', 'archive', 'another']) mkdirSync(path.join(dir, name));
  mkdirSync(path.join(dir, 'with-deltas', 'specs'));
  mkdirSync(path.join(dir, 'another', 'specs'));
  mkdirSync(path.join(dir, 'archive', 'specs'));
  writeFileSync(path.join(dir, 'backlog', 'proposal.md'), '# Proposal\n');
  writeFileSync(path.join(dir, 'stray.md'), '');
  assert.deepEqual(changesToValidate(dir), ['another', 'with-deltas']);
  assert.deepEqual(changesToValidate(path.join(dir, 'missing')), []);
});

test('only the listed long requirements are let through; errors, other warnings and unexplained failures fail', () => {
  assert.equal(isLengthWarning({ level: 'WARNING', message: LONG }), true);
  assert.equal(isLengthWarning({ level: 'WARNING', message: `ADDED "Something": ${LONG}` }), true);
  assert.equal(isLengthWarning({ level: 'ERROR', message: LONG }), false);
  const report = {
    items: [
      { id: 'long-only', type: 'spec', valid: false, issues: [{ level: 'WARNING', path: 'requirements[1]', message: LONG }] },
      { id: 'no-scenario', type: 'spec', valid: false, issues: [{ level: 'WARNING', path: 'requirements[0].scenarios', message: 'Requirement must have at least one scenario' }] },
      { id: 'error', type: 'spec', valid: false, issues: [{ level: 'ERROR', path: 'file', message: 'Spec must have a Purpose section' }] },
      { id: 'note', type: 'spec', valid: true, issues: [{ level: 'INFO', path: 'x', message: 'a note' }] },
      { id: 'unexplained', type: 'change', valid: false, issues: [] },
      { id: 'fine', type: 'spec', valid: true, issues: [] },
    ],
  };
  const allow = (item, issue) => (item.id === 'long-only' && isLengthWarning(issue) ? 'let through' : null);
  const { count, failed, notes } = judgeReport(report, allow);
  assert.equal(count, 6);
  assert.deepEqual(failed.map(({ item }) => item.id), ['no-scenario', 'error', 'unexplained']);
  assert.deepEqual(notes, ['let through']);
  // Without an allowance, the long requirement fails too.
  assert.deepEqual(judgeReport(report).failed.map(({ item }) => item.id), ['long-only', 'no-scenario', 'error', 'unexplained']);
});

test('LONG_REQUIREMENTS names the six long requirements the specs had, each in a spec that has it', () => {
  assert.deepEqual(LONG_REQUIREMENTS.map(({ spec, requirement }) => `${spec}: ${requirement}`), [
    'fake-litres-api: Page-number paging on the book lists',
    'fake-litres-api: Page-number errors',
    'fake-litres-api: Art-type filter on the book lists',
    'fake-litres-api: Art-type errors',
    'simulator-check: Scripted device check',
    'supported-firmware: Oldest supported firmware in the README',
  ]);
  for (const { spec, requirement } of LONG_REQUIREMENTS) {
    assert.ok(read(`openspec/specs/${spec}/spec.md`).includes(`\n### Requirement: ${requirement}\n`), `${spec}: ${requirement}`);
  }
});

test('open tasks are let through in an archived change only when they are all in a section for the developer', () => {
  const tasks = (body) => `# Tasks\n\n## 1. Code\n\n- [x] 1.1 Done.\n${body}`;
  assert.deepEqual(openTasks(tasks('\n## 7. For the developer\n\n- [ ] 7.1 On a reader.\n')), [{ task: '7.1', heading: '7. For the developer' }]);
  assert.ok(isDeveloperSection('7. For the developer') && !isDeveloperSection('2. Workflow'));
  const dir = openSpecRepo();
  write(dir, 'openspec/changes/archive/2026-12-22-on-a-reader/tasks.md', tasks('\n## 7. For the developer\n\n- [ ] 7.1 On a reader.\n'));
  write(dir, 'openspec/changes/archive/2026-12-22-forgotten/tasks.md', tasks('- [ ] 1.2 Forgotten.\n\n## 7. For the developer\n\n- [ ] 7.1 On a reader.\n'));
  const open = (id, n) => ({ id, valid: false, issues: [{ level: 'ERROR', path: 'tasks.md', message: `${n} incomplete task${n > 1 ? 's' : ''} (1/${n + 1} completed)` }] });

  const passing = checkOpenSpec({ cwd: dir, exec: fakeCli({ archived: [open('2026-12-22-on-a-reader', 1)] }).exec });
  assert.equal(passing.ok, true, text(passing));
  assert.match(text(passing), /left for the developer: change 2026-12-22-on-a-reader, task 7\.1/);

  const failing = checkOpenSpec({ cwd: dir, exec: fakeCli({ archived: [open('2026-12-22-forgotten', 2)] }).exec });
  assert.equal(failing.ok, false);
  assert.match(text(failing), /change 2026-12-22-forgotten:\n {4}\[ERROR\] tasks\.md: 2 incomplete tasks/);
});

// A repository with ci.yml's install step and two main specs, each with a
// requirement the CLI will call long: one LONG_REQUIREMENTS names, one not.
function openSpecRepo(version = '1.14.1') {
  const dir = tempDir();
  write(dir, '.github/workflows/ci.yml', `      - run: npm install --global --ignore-scripts @fission-ai/openspec@${version}\n`);
  write(dir, 'openspec/specs/fake-litres-api/spec.md', '# fake\n\n## Requirements\n\n### Requirement: First\nx\n\n### Requirement: Page-number paging on the book lists\ny\n');
  write(dir, 'openspec/specs/sign-in/spec.md', '# sign-in\n\n## Requirements\n\n### Requirement: A new and wordy one\nz\n');
  mkdirSync(path.join(dir, 'openspec/changes/add-ci/specs'), { recursive: true });
  mkdirSync(path.join(dir, 'openspec/changes/backlog'), { recursive: true });
  return dir;
}

const report = (type, items) => JSON.stringify({ items: items.map((item) => ({ type, valid: true, issues: [], ...item })) });

function fakeCli({ version = '1.14.1', specs = [{ id: 'fake-litres-api' }], archived = [{ id: '2026-10-11-add-dev-tooling' }], changes = {} } = {}) {
  const calls = [];
  const exec = (command, args) => {
    calls.push(args.join(' '));
    if (args[0] === '--version') return { status: 0, stdout: version + '\n', stderr: '' };
    if (args.includes('--specs')) return { status: 0, stdout: report('spec', specs), stderr: '' };
    if (args.includes('--archived')) return { status: 0, stdout: report('change', archived), stderr: '' };
    return { status: 0, stdout: report('change', [changes[args[1]] ?? { id: args[1] }]), stderr: '' };
  };
  return { exec, calls };
}

test('the OpenSpec check runs the three kinds of validation, strict where it should, and passes', () => {
  const dir = openSpecRepo();
  const { exec, calls } = fakeCli();
  const result = checkOpenSpec({ cwd: dir, exec });
  assert.equal(result.ok, true, text(result));
  assert.deepEqual(calls, [
    '--version',
    'validate --specs --strict --json --no-interactive',
    'validate --archived --json --no-interactive',
    'validate add-ci --type change --strict --json --no-interactive',
  ]);
  assert.match(text(result), /^OpenSpec 1\.14\.1$/m);
  assert.match(text(result), /change add-ci: 1 valid/);
});

test('a long requirement LONG_REQUIREMENTS names passes and is named; any other fails, saying how to fix it', () => {
  const dir = openSpecRepo();
  const listed = checkOpenSpec({ cwd: dir, exec: fakeCli({
    specs: [{ id: 'fake-litres-api', valid: false, issues: [{ level: 'WARNING', path: 'requirements[1]', message: LONG }] }],
  }).exec });
  assert.equal(listed.ok, true, text(listed));
  assert.match(text(listed), /allowed: spec fake-litres-api, "Page-number paging on the book lists": longer than 500 characters, and listed in LONG_REQUIREMENTS/);

  const unlisted = checkOpenSpec({ cwd: dir, exec: fakeCli({
    specs: [{ id: 'sign-in', valid: false, issues: [{ level: 'WARNING', path: 'requirements[0]', message: LONG }] }],
  }).exec });
  assert.equal(unlisted.ok, false);
  assert.match(text(unlisted), /spec sign-in:\n {4}\[WARNING\] requirements\[0\]: "A new and wordy one": Requirement text is very long/);
  assert.match(text(unlisted), /unless LONG_REQUIREMENTS in dev\/ci\/openspec\.mjs names it/);

  // A change's new requirement is named in the CLI's message.
  const change = checkOpenSpec({ cwd: dir, exec: fakeCli({
    changes: { 'add-ci': { id: 'add-ci', valid: false, issues: [{ level: 'WARNING', path: 'specs/x', message: `ADDED "Another wordy one": ${LONG}` }] } },
  }).exec });
  assert.equal(change.ok, false);
  assert.match(text(change), /"Another wordy one": ADDED "Another wordy one": Requirement text is very long/);
});

test('a requirement without a scenario and an archived change with a forgotten task both fail, and both are named', () => {
  const dir = openSpecRepo();
  const { exec } = fakeCli({
    specs: [{ id: 'sign-in', valid: false, issues: [{ level: 'WARNING', path: 'requirements[2].scenarios', message: 'Requirement must have at least one scenario' }] }],
    archived: [{ id: '2026-10-22-page-reader-lists', valid: false, issues: [{ level: 'ERROR', path: 'tasks.md', message: '1 incomplete task (11/12 completed)' }] }],
  });
  const result = checkOpenSpec({ cwd: dir, exec });
  assert.equal(result.ok, false);
  assert.match(text(result), /main specs: 1 of 1 invalid\n {2}spec sign-in:\n {4}\[WARNING\] requirements\[2\]\.scenarios: Requirement must have at least one scenario/);
  assert.match(text(result), /archived changes: 1 of 1 invalid\n {2}change 2026-10-22-page-reader-lists:\n {4}\[ERROR\] tasks\.md: 1 incomplete task \(11\/12 completed\)/);
});

test('a CLI that gives no report fails with what it printed', () => {
  const dir = openSpecRepo();
  const exec = (command, args) =>
    args[0] === '--version' ? { status: 0, stdout: '1.14.1\n' } : { status: 1, stdout: '', stderr: "error: unknown option '--archived'" };
  const result = checkOpenSpec({ cwd: dir, exec });
  assert.equal(result.ok, false);
  assert.match(text(result), /unknown option '--archived'/);
});

test('without an openspec, or with another version, the check fails and gives the install command', () => {
  const dir = openSpecRepo();
  const missing = checkOpenSpec({ cwd: dir, command: path.join(dir, 'no-such-openspec') });
  assert.equal(missing.ok, false);
  assert.match(text(missing), /No working `.*no-such-openspec` on the PATH\. The checks use OpenSpec 1\.14\.1/);
  assert.ok(missing.lines.includes('  ' + installCommand('1.14.1')));

  const { exec, calls } = fakeCli({ version: '1.6.0' });
  const other = checkOpenSpec({ cwd: dir, exec });
  assert.equal(other.ok, false);
  assert.match(text(other), /OpenSpec 1\.6\.0 is on the PATH, and the checks use 1\.14\.1/);
  assert.ok(other.lines.includes('  npm install --global --ignore-scripts @fission-ai/openspec@1.14.1'));
  assert.deepEqual(calls, ['--version'], 'nothing validated with another version');
});

test('the pinned version is read from the workflow\'s install step', () => {
  assert.equal(pinnedVersion('run: npm install --global --ignore-scripts @fission-ai/openspec@1.14.1\n'), '1.14.1');
  assert.throws(() => pinnedVersion('run: npm install --global @fission-ai/openspec\n'), /installs no @fission-ai\/openspec@<version>/);
});

// ---------------------------------------------------------------------------
// npm run ci.

test('every named check runs, and every failure is reported', async () => {
  const out = [];
  const ran = [];
  const checks = {
    first: () => (ran.push('first'), { ok: false, lines: ['first went wrong'] }),
    second: () => (ran.push('second'), { ok: true, lines: ['fine'] }),
    third: () => {
      ran.push('third');
      throw new Error('third threw');
    },
  };
  const code = await runChecks([], {}, { checks, out: (line) => out.push(line) });
  assert.equal(code, 1);
  assert.deepEqual(ran, ['first', 'second', 'third']);
  const log = out.join('\n');
  assert.match(log, /^FAIL {2}first\n {6}first went wrong$/m);
  assert.match(log, /^PASS {2}second$/m);
  assert.match(log, /^FAIL {2}third\n {6}third threw$/m);
  assert.match(log, /2 check\(s\) failed: first, third/);

  ran.length = 0;
  assert.equal(await runChecks(['second'], {}, { checks, out: () => {} }), 0);
  assert.deepEqual(ran, ['second']);
  assert.equal(await runChecks(['fourth'], {}, { checks, out: () => {} }), 2);
});

test('the checks get the options npm run ci passes', async () => {
  let seen;
  await runChecks(['one'], { base: 'HEAD^1' }, { checks: { one: (options) => ((seen = options), { ok: true, lines: [] }) }, out: () => {} });
  assert.deepEqual(seen, { base: 'HEAD^1' });
});

// ---------------------------------------------------------------------------
// The workflow files.

// The OpenSpec version the workflow installs and the one the docs record,
// when they differ.
function openSpecVersionMismatch(workflow, docs) {
  const installed = pinnedVersion(workflow);
  const recorded = /\| OpenSpec skills and commands \|.*\| CLI (\d+\.\d+\.\d+) \|/.exec(docs)?.[1];
  return installed === recorded ? null : `ci.yml installs OpenSpec ${installed}, and docs/updating-dev-dependencies.md records ${recorded}`;
}

const CI_RULES = { permissions: ['contents: read'], triggers: ['pull_request', 'push', 'workflow_call'] };

test('ci.yml reads contents and nothing else, on pull requests, pushes to main and calls', () => {
  const ci = read('.github/workflows/ci.yml');
  assert.deepEqual(workflowProblems(ci, CI_RULES), []);
  assert.match(ci, /^ {2}push:\n {4}branches: \[main\]$/m);
  assert.doesNotMatch(ci, /pull_request_target|secrets\./);
  assert.deepEqual(workflowProblems(ci.replace('  contents: read\n', '  contents: read\n  pull-requests: write\n'), CI_RULES),
    ['permission pull-requests: write']);
  assert.deepEqual(workflowProblems(ci.replace('  workflow_call:\n', '  workflow_call:\n  pull_request_target:\n'), CI_RULES),
    ['trigger pull_request_target']);
});

test('ci.yml has the five jobs, each with a time limit and a checkout that keeps no credentials', () => {
  const ci = read('.github/workflows/ci.yml');
  const jobs = entries(topLevelBlock(ci, 'jobs')).map((entry) => entry.replace(/:.*$/, ''));
  assert.deepEqual(jobs, ['test', 'openspec', 'plugin-version', 'tracked-paths', 'checks']);
  assert.equal(ci.match(/timeout-minutes: 10$/gm).length, 5);
  assert.equal(ci.match(/uses: actions\/checkout@/g).length, 4);
  assert.equal(ci.match(/persist-credentials: false$/gm).length, 4);
  assert.doesNotMatch(ci, /setup-node/);
  assert.match(ci, /^ {4}if: github\.event_name == 'pull_request'\n(?: {4}.*\n)*? {6}- run: npm run ci -- plugin-version --base HEAD\^1$/m);
  assert.match(ci, /fetch-depth: 2/);
  assert.match(ci, /^ {4}if: always\(\)\n {4}needs: \[test, openspec, plugin-version, tracked-paths\]$/m);
  assert.match(ci, /contains\(needs\.\*\.result, 'failure'\) \|\| contains\(needs\.\*\.result, 'cancelled'\)/);
  assert.match(ci, /group: ci-\$\{\{ github\.event\.pull_request\.number \|\| github\.run_id \}\}\n {2}cancel-in-progress: true/);
  // The tests run offline, behind a proxy that isn't there.
  assert.match(ci, /NODE_USE_ENV_PROXY: '1'\n\s+HTTP_PROXY: http:\/\/127\.0\.0\.1:9\n\s+HTTPS_PROXY: http:\/\/127\.0\.0\.1:9\n\s+NO_PROXY: 127\.0\.0\.1,localhost/);
  assert.match(ci, /DO_NOT_TRACK: '1'/);
  assert.match(ci, /npm install --global --ignore-scripts @fission-ai\/openspec@/);
});

test('the OpenSpec version ci.yml installs is the one docs/updating-dev-dependencies.md records', () => {
  const ci = read('.github/workflows/ci.yml');
  const docs = read('docs/updating-dev-dependencies.md');
  assert.equal(openSpecVersionMismatch(ci, docs), null);
  assert.equal(openSpecVersionMismatch(ci, docs.replace(/CLI \d+\.\d+\.\d+/, 'CLI 2.4.2')),
    `ci.yml installs OpenSpec ${pinnedVersion(ci)}, and docs/updating-dev-dependencies.md records 2.4.2`);
});

test('every action in .github/workflows/ is pinned to a full commit SHA, with its release in a comment', () => {
  const dir = new URL('.github/workflows/', root);
  const files = readdirSync(dir).filter((file) => /\.ya?ml$/.test(file));
  assert.ok(files.includes('ci.yml'));
  for (const file of files) assert.deepEqual(unpinnedActions(readFileSync(new URL(file, dir), 'utf8')), [], file);
  assert.deepEqual(unpinnedActions('    steps:\n      - uses: actions/checkout@v7\n      - uses: ./local\n'), ['actions/checkout@v7']);
  assert.deepEqual(unpinnedActions(`      - uses: actions/checkout@${'a'.repeat(40)}\n`), [`actions/checkout@${'a'.repeat(40)}`]);
});

// What Dependabot's config leaves out of keeping the action pins current.
function dependabotGaps(yaml) {
  const wanted = {
    'the github-actions ecosystem': /^ {2}- package-ecosystem: github-actions$/m,
    'a monthly check': /^ {6}interval: monthly$/m,
    'a 7-day cooldown': /^ {4}cooldown:\n {6}default-days: 7$/m,
    'ci(deps) commit messages': /^ {4}commit-message:\n {6}prefix: ci\n {6}include: scope$/m,
  };
  return Object.keys(wanted).filter((name) => !wanted[name].test(yaml));
}

test('Dependabot proposes new pins for the workflows\' actions, a week after each release', () => {
  const config = read('.github/dependabot.yml');
  assert.deepEqual(dependabotGaps(config), []);
  assert.deepEqual(dependabotGaps(config.replace('github-actions', 'npm')), ['the github-actions ecosystem']);
});

// ---------------------------------------------------------------------------
// The continuous integration section of docs/development.md.

function ciSection() {
  const docs = read('docs/development.md');
  const start = docs.indexOf('\n## Continuous integration\n');
  assert.ok(start > 0, 'docs/development.md has a "Continuous integration" section');
  const end = docs.indexOf('\n## ', start + 1);
  return docs.slice(start, end < 0 ? undefined : end);
}

test('the continuous integration docs name each check, npm run ci, the OpenSpec version and the exception for READMEs', () => {
  const section = ciSection();
  const flat = section.replace(/\s+/g, ' ');
  for (const check of ['plugin-version', 'tracked-paths', 'openspec']) assert.ok(section.includes(`**${check}**`), check);
  assert.match(section, /^npm run ci$/m);
  assert.ok(flat.includes('`npm run ci -- <check> ...`'));
  assert.ok(flat.includes('`--base <ref>`'));
  assert.ok(flat.includes('under `litres.crosspoint-plugin/` other than its `README.md` and `README.ru.md` needs the next version'));
  for (const entry of TOP_LEVEL) assert.ok(section.includes('`' + entry + '`'), entry);
  assert.ok(flat.includes('add it to `TOP_LEVEL` in `dev/ci/tracked-paths.mjs`'));
  const pinned = pinnedVersion(read('.github/workflows/ci.yml'));
  assert.ok(flat.includes(`the workflow installs, ${pinned}`), 'the section names OpenSpec ' + pinned);
  assert.ok(section.includes(installCommand(pinned)));
  // What the OpenSpec check lets through, and how.
  assert.ok(flat.includes('a requirement longer than 500 characters that `LONG_REQUIREMENTS` in `dev/ci/openspec.mjs` names'));
  assert.ok(flat.includes('when all of them sit under a heading such as `## 7. For the developer`'));
});

test('the continuous integration docs name the workflow\'s jobs, and say what stays local and why', () => {
  const section = ciSection();
  const flat = section.replace(/\s+/g, ' ');
  const jobs = entries(topLevelBlock(read('.github/workflows/ci.yml'), 'jobs')).map((entry) => entry.replace(/:.*$/, ''));
  for (const job of jobs) assert.match(section, new RegExp(`^- \\*\\*${job}\\*\\*: `, 'm'), job);
  assert.ok(flat.includes('for every pull request, on the result of merging it into its base branch, for every push to `main`, and when another workflow'));
  assert.ok(flat.includes('on the Node release the runner ships'));
  assert.ok(flat.includes('It\'s the one job a ruleset needs to require.'));
  assert.ok(flat.includes('cancels the run for its previous commit, and every job stops after 10 minutes'));
  assert.ok(flat.includes('show on each pull request without being required'));
  assert.ok(flat.includes('The contract check needs your Litres session, and refuses to run when `CI` is set.'));
  assert.ok(flat.includes('The simulator check needs a native build, SDL2 and Chrome'));
});

test('the project names no Node version: package.json has no engines, and the docs ask for any supported release', () => {
  assert.equal(JSON.parse(read('package.json')).engines, undefined);
  assert.match(read('docs/development.md'), /^Everything here runs on any supported Node release, with no packages to install\.$/m);
});
