// LAN mode: `npm run fake -- --port 8787 [--seed <seed>] [--generated-books <n>]`.
// Listens on every interface so a reader on the same network can use the fake
// as its API.
import os from 'node:os';
import { parseArgs } from 'node:util';

import { CONNECT_PATH } from './routes/oauth.mjs';
import { BASE_PATH, DEFAULT_SEED, createFakeLitres } from './server.mjs';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '8787' },
    seed: { type: 'string', default: DEFAULT_SEED },
    'generated-books': { type: 'string', default: '0' },
  },
});

const port = Number(values.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error('--port must be a number from 0 to 65535');
  process.exit(2);
}
const generatedBooks = Number(values['generated-books']);
if (!Number.isInteger(generatedBooks) || generatedBooks < 0) {
  console.error('--generated-books must be a whole number from 0 up');
  process.exit(2);
}

function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
}

const fake = createFakeLitres({ seed: values.seed, generatedBooks });
await fake.listen(port, '0.0.0.0');

const addresses = lanAddresses();
console.log('Fake Litres API (seed "' + values.seed + '"' + (generatedBooks ? ', ' + generatedBooks + ' generated books' : '') + ')');
if (addresses.length === 0) console.log('  No LAN address found; only ' + fake.baseUrl + ' works.');
for (const address of addresses) {
  console.log('  API:           http://' + address + ':' + fake.port + BASE_PATH);
  console.log('  Approval page: http://' + address + ':' + fake.port + CONNECT_PATH);
}
console.log('Seeded session id: ' + fake.seededSession);
console.log('Press Ctrl+C to stop.');

const stop = () => fake.close().then(() => process.exit(0));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
