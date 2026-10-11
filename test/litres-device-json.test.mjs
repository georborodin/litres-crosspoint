// litres/device.json and litres/config.json, run through the device.json
// checker against the fake API the way the reader runs them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { PLACEHOLDER_CLIENT_ID } from '../dev/fake-litres/routes/oauth.mjs';
import { MAX_TOKEN_FILE_SIZE } from './harness/firmware.mjs';

const CONFIG = readFileSync(new URL('../litres/config.json', import.meta.url), 'utf8');

// --- Settings ----------------------------------------------------------------

test('litres/config.json holds production\'s API and the placeholder client', () => {
  const config = JSON.parse(CONFIG);
  assert.deepEqual(Object.keys(config).sort(), ['api', 'client_id']);
  const api = new URL(config.api);
  assert.equal(api.protocol, 'https:');
  assert.equal(config.api, 'https://api.litres.ru/foundation/api');
  assert.equal(config.client_id, PLACEHOLDER_CLIENT_ID);
  // The reader reads config files of at most 2 KB.
  assert.ok(Buffer.byteLength(CONFIG) <= MAX_TOKEN_FILE_SIZE);
});
