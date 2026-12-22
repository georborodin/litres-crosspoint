// `npm run ci -- [plugin-version] [tracked-paths] [openspec] [--base <ref>]`
// Runs the checks the CI workflow runs, all of them unless some are named.
// `--base` is the plugin version check's base, origin/main by default.
import { parseArgs } from 'node:util';

import { runChecks } from './run.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { base: { type: 'string', default: 'origin/main' } },
});

process.exitCode = await runChecks(positionals, { base: values.base });
