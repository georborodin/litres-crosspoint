// `npm run contract-check -- [--site <host>] [--target <base URL>] [--sid-file <path>] [request ...]`
// Compares the shapes of production's responses with the fake's, for one of
// the plugin's Litres sites. See docs/development.md, "Contract check".
import { parseArgs } from 'node:util';

import { DEFAULT_SITE } from './registry.mjs';
import { runContractCheck } from './run.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    site: { type: 'string', default: DEFAULT_SITE },
    target: { type: 'string' },
    'sid-file': { type: 'string' },
  },
});

process.exitCode = await runContractCheck({
  site: values.site,
  target: values.target,
  sidFile: values['sid-file'],
  names: positionals,
});
