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

// Every file the user-facing README names ships in litres/.
test('litres/README.md names only files that exist in litres/', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  const named = [...readme.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((t) => !t.includes('://') && /\.\w+$/.test(t));
  assert.ok(named.length > 0);
  for (const file of named) await readFile(new URL('litres/' + file, root));
});

// The README describes what device.json does: its lists, where books go and
// what they are called, and the books it can't download.
test('litres/README.md names the reader\'s lists, the download folder and file name, and the known gaps', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  const device = JSON.parse(await readFile(new URL('litres/device.json', root), 'utf8'));
  const titles = device.browse.lists.map((list) => list.title);
  assert.deepEqual(titles, ['Recent', 'Reading now', 'Finished', 'Archive']);
  for (const title of titles) assert.ok(readme.includes(`**${title}**`), `the README names the ${title} list`);
  assert.ok(readme.includes('`' + device.download.dest_dir + '`'), 'the README names ' + device.download.dest_dir);
  const example = device.download.filename.replace('{author}', 'Leo Tolstoy').replace('{title}', 'War and Peace');
  assert.ok(readme.includes(example), 'the README shows a file name like ' + example);
  assert.match(readme, /PDF books/);
  assert.match(readme, /DRM-protected books/);
});
