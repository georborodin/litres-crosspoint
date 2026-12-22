// Runs the repository checks by name and reports each one. See
// docs/development.md, "Continuous integration".
import { checkOpenSpec } from './openspec.mjs';
import { checkPluginVersion } from './plugin-version.mjs';
import { checkTrackedPaths } from './tracked-paths.mjs';

export const CHECKS = {
  'plugin-version': checkPluginVersion,
  'tracked-paths': checkTrackedPaths,
  openspec: checkOpenSpec,
};

// Runs every check in `names`, or all of them, even after one fails, and
// returns the exit code: 0 when all passed, 1 when any failed, 2 for a name
// that isn't a check.
export async function runChecks(names, options = {}, { checks = CHECKS, out = console.log } = {}) {
  const unknown = names.filter((name) => !Object.hasOwn(checks, name));
  if (unknown.length > 0) {
    out(`Unknown check: ${unknown.join(', ')}. The checks are ${Object.keys(checks).join(', ')}.`);
    return 2;
  }
  const failed = [];
  for (const name of names.length > 0 ? names : Object.keys(checks)) {
    let result;
    try {
      result = await checks[name](options);
    } catch (err) {
      result = { ok: false, lines: [err.message] };
    }
    out(`${result.ok ? 'PASS' : 'FAIL'}  ${name}`);
    for (const line of result.lines) out('      ' + line);
    if (!result.ok) failed.push(name);
  }
  if (failed.length > 0) out(`\n${failed.length} check(s) failed: ${failed.join(', ')}`);
  return failed.length > 0 ? 1 : 0;
}
