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

// The README describes the library on the web UI card: how to open it, where
// sent books go, what each send costs, and the reasons a book can't be sent,
// as the card words them.
test('litres/README.md explains the library on the web UI card', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  const device = JSON.parse(await readFile(new URL('litres/device.json', root), 'utf8'));
  const plugin = await readFile(new URL('litres/plugin.js', root), 'utf8');
  const start = readme.indexOf('## Your whole library in the web UI');
  assert.ok(start > 0, 'the README has a section on the library in the web UI');
  const section = readme.slice(start, readme.indexOf('\n## ', start + 1));
  assert.ok(section.includes('**Show my books**'));
  assert.ok(plugin.includes('>Show my books</button>'), 'the card has the button the README names');
  assert.ok(section.includes('`' + device.download.dest_dir + '`'), 'the section names ' + device.download.dest_dir);
  assert.match(section, /\*\*Each send uses one of the book's downloads on Litres\*\*/);
  for (const reason of ['Not available as EPUB', 'DRM-protected', 'No file yet', 'Not your own book']) {
    assert.ok(section.includes('**' + reason + '**'), 'the README names the reason ' + reason);
    assert.ok(plugin.includes("'" + reason + "'"), 'the card shows the reason ' + reason);
  }
  assert.match(section, /\*\*Browse Files\*\* right away/);
});

// The README describes the shelves and the sort orders, the covers, progress
// and series on each row, and the details, as the card names them.
test('litres/README.md explains the shelves, the sort orders, covers and details', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  const plugin = await readFile(new URL('litres/plugin.js', root), 'utf8');
  const start = readme.indexOf('## Your whole library in the web UI');
  const section = readme.slice(start, readme.indexOf('\n## ', start + 1));
  for (const name of ['All', 'Reading now', 'Not started', 'Finished', 'Archive', 'Recently acquired', 'Recently read',
    'Title', 'Author', 'Details']) {
    assert.ok(section.includes('**' + name + '**'), 'the README names ' + name);
    assert.ok(plugin.includes("'" + name + "'"), 'the card offers ' + name);
  }
  // Covers come from Litres to the browser, which needs internet access.
  assert.match(section, /covers show only when the browser has internet\s+access/);
  assert.match(section, /hotspot/);
  assert.match(section, /showing details uses none of the book's downloads/);
  assert.match(section, /% read/);
  assert.match(section, /series/);
});
