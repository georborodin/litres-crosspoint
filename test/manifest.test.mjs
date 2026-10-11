import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);

// The same contract sd-plugins checks for every plugin it ships.
test('litres/manifest.json satisfies the sd-plugins manifest contract', async () => {
  const manifest = JSON.parse(await readFile(new URL('litres/manifest.json', root), 'utf8'));
  assert.equal(typeof manifest.title, 'string', 'needs a title');
  assert.ok(manifest.title.trim(), 'needs a non-empty title');
  assert.ok(['files', 'settings'].includes(manifest.mount), 'has an invalid mount');
  // The firmware only offers an update for a newer MAJOR.MINOR.PATCH.
  assert.match(String(manifest.version), /^\d+\.\d+\.\d+$/);
});
