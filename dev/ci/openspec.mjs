// OpenSpec validation, with the CLI version .github/workflows/ci.yml installs:
// the main specs and each active change with delta specs in strict mode, and
// the archived changes. See design decision 6 of add-ci.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

export const CI_WORKFLOW = '.github/workflows/ci.yml';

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

// The CLI's warning that a requirement's text is over 500 characters. The
// project states requirements in full, so it is shown and doesn't fail.
export function isLengthWarning(issue) {
  return issue.level === 'WARNING' && /Requirement text is very long/.test(issue.message);
}

// Sorts one `openspec validate --json` report into failed items and long
// requirements. An item fails on an error, or a warning other than the
// length warning, or when the CLI calls it invalid without saying why.
export function judgeReport(report) {
  const failed = [];
  const long = [];
  for (const item of report.items ?? []) {
    const issues = item.issues ?? [];
    const blocking = issues.filter((issue) => issue.level === 'ERROR' || (issue.level === 'WARNING' && !isLengthWarning(issue)));
    for (const issue of issues.filter(isLengthWarning)) long.push({ item, issue });
    if (blocking.length > 0 || (item.valid === false && !issues.some(isLengthWarning))) failed.push({ item, issues: blocking });
  }
  return { count: (report.items ?? []).length, failed, long };
}

// The heading of a main spec's requirement that the CLI names by its index,
// such as `requirements[26]`.
export function requirementName(root, item, issuePath) {
  const index = /^requirements\[(\d+)\]/.exec(issuePath ?? '');
  if (item.type !== 'spec' || !index) return issuePath;
  const file = path.join(root, 'openspec', 'specs', item.id, 'spec.md');
  if (!existsSync(file)) return issuePath;
  const names = [...readFileSync(file, 'utf8').matchAll(/^### Requirement: (.+)$/gm)].map((m) => m[1].trim());
  return names[Number(index[1])] ? `"${names[Number(index[1])]}"` : issuePath;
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

  const lines = [`OpenSpec ${found}`];
  let ok = true;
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
    const { count, failed, long } = judgeReport(report);
    if (failed.length === 0) {
      lines.push(`${run.label}: ${count} valid`);
    } else {
      ok = false;
      lines.push(`${run.label}: ${failed.length} of ${count} invalid`);
      for (const { item, issues } of failed) {
        lines.push(`  ${item.type} ${item.id}:`);
        if (issues.length === 0) lines.push('    invalid, with no issue given');
        for (const issue of issues) lines.push(`    [${issue.level}] ${issue.path ? issue.path + ': ' : ''}${issue.message}`);
      }
    }
    for (const { item, issue } of long) {
      const warning = /^.*?very long \([^)]*\)/.exec(issue.message)?.[0] ?? issue.message;
      lines.push(`  allowed: ${item.type} ${item.id}, ${requirementName(cwd, item, issue.path)}: ${warning}`);
    }
  }
  return { ok, lines };
}
