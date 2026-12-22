// `npm run firmware-watch [-- --open-issues]`
// Lists the CrossPoint releases past the pinned firmware and the issue each
// would get. Only the workflow passes --open-issues. See docs/development.md,
// "Re-checking against newer firmware".
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { FIRMWARE_COMMIT, FIRMWARE_REPO } from '../../test/harness/firmware.mjs';
import { github } from './github.mjs';
import { runWatch } from './run.mjs';

const { values } = parseArgs({ options: { 'open-issues': { type: 'boolean', default: false } } });

try {
  await runWatch({
    github,
    docs: readFileSync(new URL('../../docs/development.md', import.meta.url), 'utf8'),
    pin: FIRMWARE_COMMIT,
    firmwareRepo: FIRMWARE_REPO,
    openIssues: values['open-issues'],
  });
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
