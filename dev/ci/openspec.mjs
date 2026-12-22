// OpenSpec validation, with the CLI version .github/workflows/ci.yml installs:
// the main specs and each active change with delta specs in strict mode, and
// the archived changes. See design decision 6 of add-ci.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

export const CI_WORKFLOW = '.github/workflows/ci.yml';

// Requirements longer than the CLI's 500 characters that the check lets
// through by name: the ones the specs had when the check came in. Any other
// long requirement fails. Shorten it, moving detail into its scenarios, or add
// it here in the same pull request.
export const LONG_REQUIREMENTS = [
  { spec: 'fake-litres-api', requirement: 'Page-number paging on the book lists' },
  { spec: 'fake-litres-api', requirement: 'Page-number errors' },
  { spec: 'fake-litres-api', requirement: 'Art-type filter on the book lists' },
  { spec: 'fake-litres-api', requirement: 'Art-type errors' },
  { spec: 'simulator-check', requirement: 'Scripted device check' },
  { spec: 'supported-firmware', requirement: 'Oldest supported firmware in the README' },
];

// The pinned CLI version, from the workflow's install step.
export function pinnedVersion(workflow) {
  const match = /@fission-ai\/openspec@(\d+\.\d+\.\d+)\b/.exec(workflow);
  if (!match) throw new Error(`${CI_WORKFLOW} installs no @fission-ai/openspec@<version>.`);
  return match[1];
}

export const installCommand = (version) => `npm install --global --ignore-scripts @fission-ai/openspec@${version}`;

// Folders in openspec/changes/, other than the archive, that have delta specs.
// Backlog proposals have none yet and aren't validated.
export function changesToValidate(changesDir) {
  if (!existsSync(changesDir)) return [];
  return readdirSync(changesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'archive')
    .filter((entry) => existsSync(path.join(changesDir, entry.name, 'specs')))
    .map((entry) => entry.name)
    .sort();
}

// The CLI's warning that a requirement's text is over 500 characters.
export function isLengthWarning(issue) {
  return issue.level === 'WARNING' && /Requirement text is very long/.test(issue.message);
}

// The CLI's error for an archived change whose tasks.md has open tasks.
export function isOpenTasksError(issue) {
  return issue.level === 'ERROR' && issue.path === 'tasks.md' && /incomplete task/.test(issue.message);
}

// The open tasks in a tasks.md, each with the `## ` heading it sits under.
export function openTasks(text) {
  let heading = '';
  const open = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('## ')) heading = line.slice(3).trim();
    const match = /^\s*- \[ \] (\S+)/.exec(line);
    if (match) open.push({ task: match[1], heading });
  }
  return open;
}

// A section of tasks.md that holds what only the developer can do, such as a
// check on a real reader: `## 7. For the developer`.
export const isDeveloperSection = (heading) => /\bfor the developer\b/i.test(heading);

// Sorts one `openspec validate --json` report. `allow(item, issue)` returns a
// note for an issue the check lets through, or null. An item fails on any
// error or warning not let through, or when the CLI calls it invalid without
// saying why.
export function judgeReport(report, allow = () => null) {
  const failed = [];
  const notes = [];
  for (const item of report.items ?? []) {
    const issues = (item.issues ?? []).filter((issue) => issue.level === 'ERROR' || issue.level === 'WARNING');
    const blocking = [];
    for (const issue of issues) {
      const note = allow(item, issue);
      if (note) notes.push(note);
      else blocking.push(issue);
    }
    if (blocking.length > 0 || (item.valid === false && issues.length === 0)) failed.push({ item, issues: blocking });
  }
  return { count: (report.items ?? []).length, failed, notes };
}

// The name of the requirement a length warning is about: from the main spec's
// headings by the index the CLI gives, such as `requirements[26]`, or from a
// change's `ADDED "<name>": ...` message. Null when it can't tell.
export function requirementName(root, item, issue) {
  const added = /^(?:ADDED|MODIFIED) "(.+?)": /.exec(issue.message);
  if (added) return added[1];
  const index = /^requirements\[(\d+)\]/.exec(issue.path ?? '');
  if (item.type !== 'spec' || !index) return null;
  const file = path.join(root, 'openspec', 'specs', item.id, 'spec.md');
  if (!existsSync(file)) return null;
  const names = [...readFileSync(file, 'utf8').matchAll(/^### Requirement: (.+)$/gm)].map((m) => m[1].trim());
  return names[Number(index[1])] ?? null;
}

// What the check lets through: a long requirement LONG_REQUIREMENTS names, and
// an archived change whose open tasks are all in a section for the developer.
export function allowance(root) {
  return (item, issue) => {
    if (isLengthWarning(issue)) {
      const name = requirementName(root, item, issue);
      const listed = LONG_REQUIREMENTS.some(({ spec, requirement }) =>
        requirement === name && (item.type !== 'spec' || spec === item.id));
      return listed ? `allowed: ${item.type} ${item.id}, "${name}": longer than 500 characters, and listed in LONG_REQUIREMENTS` : null;
    }
    if (isOpenTasksError(issue) && item.type === 'change') {
      const file = path.join(root, 'openspec', 'changes', 'archive', item.id, 'tasks.md');
      if (!existsSync(file)) return null;
      const open = openTasks(readFileSync(file, 'utf8'));
      if (open.length === 0 || !open.every(({ heading }) => isDeveloperSection(heading))) return null;
      return `left for the developer: change ${item.id}, task ${open.map(({ task }) => task).join(', ')}`;
    }
    return null;
  };
}

function runOpenSpec(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, DO_NOT_TRACK: '1' },
  });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '', error: result.error };
}

// Runs the validations with `command`, which must be the pinned version, and
// reports every one that fails. `exec` runs a command; tests replace it.
export function checkOpenSpec({ cwd = process.cwd(), command = 'openspec', exec = runOpenSpec } = {}) {
  const pinned = pinnedVersion(readFileSync(path.join(cwd, CI_WORKFLOW), 'utf8'));
  const version = exec(command, ['--version'], cwd);
  if (version.error || version.status !== 0) {
    return {
      ok: false,
      lines: [`No working \`${command}\` on the PATH. The checks use OpenSpec ${pinned}:`, `  ${installCommand(pinned)}`],
    };
  }
  const found = version.stdout.trim();
  if (found !== pinned) {
    return {
      ok: false,
      lines: [
        `OpenSpec ${found} is on the PATH, and the checks use ${pinned}. Another version judges the specs`,
        `differently, so install the checks' version:`,
        `  ${installCommand(pinned)}`,
      ],
    };
  }

  const runs = [
    { label: 'main specs', args: ['validate', '--specs', '--strict', '--json', '--no-interactive'] },
    { label: 'archived changes', args: ['validate', '--archived', '--json', '--no-interactive'] },
    ...changesToValidate(path.join(cwd, 'openspec', 'changes')).map((name) => ({
      label: `change ${name}`,
      args: ['validate', name, '--type', 'change', '--strict', '--json', '--no-interactive'],
    })),
  ];

  const allow = allowance(cwd);
  const lines = [`OpenSpec ${found}`];
  let ok = true;
  let longFailed = false;
  for (const run of runs) {
    const result = exec(command, run.args, cwd);
    let report;
    try {
      report = JSON.parse(result.stdout);
    } catch {
      ok = false;
      lines.push(`${run.label}: openspec ${run.args.join(' ')} gave no report (exit ${result.status}):`);
      lines.push(...(result.stderr || result.stdout).trim().split('\n').map((line) => '  ' + line));
      continue;
    }
    const { count, failed, notes } = judgeReport(report, allow);
    if (failed.length === 0) {
      lines.push(`${run.label}: ${count} valid`);
    } else {
      ok = false;
      lines.push(`${run.label}: ${failed.length} of ${count} invalid`);
      for (const { item, issues } of failed) {
        lines.push(`  ${item.type} ${item.id}:`);
        if (issues.length === 0) lines.push('    invalid, with no issue given');
        for (const issue of issues) {
          const name = isLengthWarning(issue) ? requirementName(cwd, item, issue) : null;
          lines.push(`    [${issue.level}] ${issue.path ? issue.path + ': ' : ''}${name ? `"${name}": ` : ''}${issue.message}`);
          longFailed ||= isLengthWarning(issue);
        }
      }
    }
    for (const note of notes) lines.push('  ' + note);
  }
  if (longFailed) {
    lines.push('A requirement over 500 characters fails unless LONG_REQUIREMENTS in dev/ci/openspec.mjs names it.');
    lines.push('Shorten it, moving detail into its scenarios, or name it there in the same pull request.');
  }
  return { ok, lines };
}
