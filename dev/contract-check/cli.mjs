// `npm run contract-check -- [--target <base URL>] [--sid-file <path>] [request ...]`
// Compares the shapes of production's responses with the fake's. See
// docs/development.md, "Contract check".
import { parseArgs } from 'node:util';

import { PRODUCTION, runContractCheck } from './run.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    target: { type: 'string', default: PRODUCTION },
    'sid-file': { type: 'string' },
  },
});

process.exitCode = await runContractCheck({
  target: values.target.replace(/\/+$/, ''),
  sidFile: values['sid-file'],
  names: positionals,
});
