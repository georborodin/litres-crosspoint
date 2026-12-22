// The workflow files, read as text: the repository has no YAML parser, and
// the lines the tests look at don't need one.

// A top-level block, such as `on:` or `permissions:`, as its indented lines.
export function topLevelBlock(yaml, key) {
  const lines = yaml.split('\n');
  const start = lines.findIndex((line) => line === key + ':');
  if (start < 0) return null;
  const end = lines.findIndex((line, i) => i > start && /^\S/.test(line));
  return lines.slice(start + 1, end < 0 ? undefined : end).filter((line) => line.trim() && !line.trim().startsWith('#'));
}

// The keys of a block at two spaces, with their values: `contents: read`.
export const entries = (block) => (block ?? []).filter((line) => /^ {2}\S/.test(line)).map((line) => line.trim());

// What's wrong with a workflow's permissions and triggers, against the ones
// it should have alone. A job's own permissions block counts as wrong too.
export function workflowProblems(yaml, { permissions, triggers }) {
  const problems = [];
  const granted = entries(topLevelBlock(yaml, 'permissions'));
  for (const extra of granted.filter((entry) => !permissions.includes(entry))) problems.push(`permission ${extra}`);
  for (const missing of permissions.filter((entry) => !granted.includes(entry))) problems.push(`no permission ${missing}`);
  const nested = yaml.split('\n').filter((line) => /^\s+permissions:/.test(line));
  if (nested.length > 0) problems.push(`a job's own permissions: ${nested.map((line) => line.trim()).join(', ')}`);
  const on = entries(topLevelBlock(yaml, 'on')).map((entry) => entry.replace(/:.*$/, ''));
  for (const extra of on.filter((trigger) => !triggers.includes(trigger))) problems.push(`trigger ${extra}`);
  for (const missing of triggers.filter((trigger) => !on.includes(trigger))) problems.push(`no trigger ${missing}`);
  return problems;
}

// Every `uses:` that doesn't name a full commit SHA with its release in a
// comment. Local actions, `./...`, are fine.
export function unpinnedActions(yaml) {
  return yaml
    .split('\n')
    .map((line) => /^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/.exec(line))
    .filter(Boolean)
    .filter(([, action, rest]) => !action.startsWith('./') && !(/@[0-9a-f]{40}$/.test(action) && /#\s*v\d/.test(rest)))
    .map(([, action]) => action);
}
