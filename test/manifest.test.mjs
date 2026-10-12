import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { LIBRARY_MARKER } from './harness/firmware.mjs';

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

// The README says that the author's name in a downloaded book's file name
// follows the chosen Litres site.
test('litres/README.md says the author\'s name in a file name is the one the chosen Litres site gives', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  const start = readme.indexOf('## Downloading books');
  assert.ok(start > 0, 'the README has a section on downloading books');
  const section = readme.slice(start, readme.indexOf('\n## ', start + 1)).replace(/\s+/g, ' ');
  assert.ok(section.includes('The author\'s name is the one the Litres site you chose gives'), section);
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

// The README says where downloaded and sent books show on the reader: in
// Library the next time it opens, and in Browse Files. It gives the steps for
// Refresh library once, for a book Library leaves out, and keeps the marker
// that makes Library list a book to itself.
test('litres/README.md says books show in Library the next time it opens, and how to refresh it', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  // A section up to the next heading of any level.
  const section = (heading) => {
    const start = readme.indexOf(heading + '\n');
    assert.ok(start >= 0, 'the README has the section ' + heading);
    return readme.slice(start, readme.indexOf('\n#', start + 1));
  };
  const downloading = section('## Downloading books');
  assert.match(downloading, /\*\*Library\*\* on the home screen the next time you\s+open Library/);
  assert.match(downloading, /\*\*Browse Files\*\*/);
  assert.match(downloading, /hold the\s+button that opens it, and choose \*\*Refresh library\*\*/);
  const sent = section('### Finding sent books on the reader');
  assert.match(sent, /\*\*Browse Files\*\* right away/);
  assert.match(sent, /\*\*Library\*\* the\s+next time you open Library/);
  assert.match(sent, /\*\*Refresh library\*\* as\s+\[Downloading books\]\(#downloading-books\)/);
  // The steps are written once.
  assert.equal(readme.match(/hold the\s+button that opens it/g).length, 1);
  assert.ok(!readme.includes(LIBRARY_MARKER.split('/').pop()), 'the README names the Library marker');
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
