import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { LIBRARY_MARKER } from './harness/firmware.mjs';

const root = new URL('../', import.meta.url);

// MAJOR.MINOR.PATCH, digits only, without leading zeros: 0.010.0 is the same
// version as 0.10.0 to the firmware, and it never offers one with a suffix.
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

// A README section, from its heading to the next of its level, on one line.
function section(readme, heading) {
  const start = readme.indexOf(heading + '\n');
  assert.ok(start >= 0, 'the README has ' + heading);
  return readme.slice(start, readme.indexOf('\n## ', start + 1)).replace(/\s+/g, ' ');
}

// The same contract sd-plugins checks for every plugin it ships.
test('litres/manifest.json satisfies the sd-plugins manifest contract', async () => {
  const manifest = JSON.parse(await readFile(new URL('litres/manifest.json', root), 'utf8'));
  assert.equal(typeof manifest.title, 'string', 'needs a title');
  assert.ok(manifest.title.trim(), 'needs a non-empty title');
  assert.ok(['files', 'settings'].includes(manifest.mount), 'has an invalid mount');
  // The firmware only offers an update for a newer MAJOR.MINOR.PATCH.
  assert.match(String(manifest.version), VERSION);
});

test('a plugin version has three numbers without leading zeros, and nothing else', () => {
  for (const good of ['0.10.0', '1.0.0', '10.20.30']) assert.match(good, VERSION);
  for (const bad of ['0.010.0', '01.0.0', '1.1.0-rc.1', 'v1.0.0', '1.0', '1.0.0.0']) assert.doesNotMatch(bad, VERSION, bad);
});

// What "Plugin versions" in docs/development.md has to say, as a list of what
// a copy of the docs leaves out.
function pluginVersionsGaps(docs) {
  const start = docs.indexOf('\n## Plugin versions\n');
  if (start < 0) return ['the section'];
  const end = docs.indexOf('\n## ', start + 1);
  const section = docs.slice(start, end < 0 ? undefined : end).replace(/\s+/g, ' ');
  const wanted = {
    MAJOR: /\*\*MAJOR\*\* when a reader has to act/,
    MINOR: /\*\*MINOR\*\* when it adds something a reader can do/,
    PATCH: /\*\*PATCH\*\* for everything else/,
    'examples of each part': /takes 1\.4\.2 to 2\.0\.0.*takes 1\.4\.2 to 1\.5\.0.*takes 1\.4\.2 to 1\.4\.3/,
    '1.0.0 as the first public release': /first public release ships as 1\.0\.0/,
    'MINOR in place of MAJOR below 1.0.0': /below 1\.0\.0, and a change that would raise MAJOR raises MINOR instead/,
    'digits only': /A version has digits only/,
    'the one-step rule': /accepts only the next version after the base branch's: one part raised by one/,
    'the README exception': /changes only `litres\/README\.md` under `litres\/` keeps the version/,
  };
  return Object.keys(wanted).filter((name) => !wanted[name].test(section));
}

test('docs/development.md explains the plugin\'s versions: each part, 1.0.0, digits only and the one-step rule', async () => {
  const docs = await readFile(new URL('docs/development.md', root), 'utf8');
  assert.deepEqual(pluginVersionsGaps(docs), []);
  assert.deepEqual(pluginVersionsGaps(docs.replace('first public release ships as 1.0.0', 'first public release ships')),
    ['1.0.0 as the first public release']);
});

// The plugin ships the client Litres registered for it, so the README no
// longer warns that sign-in doesn't work with Litres.
test('litres/README.md no longer says sign-in doesn\'t work with Litres', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  assert.doesNotMatch(readme, /Sign-in doesn't work with Litres/i);
  assert.doesNotMatch(readme, /placeholder/i);
});

// The README says how to install Litres from the Plugin Store, through this
// repository's catalog until the store's own lists it, and what an update
// keeps and resets.
test('litres/README.md explains installing and updating from the Plugin Store', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  const start = readme.indexOf('## Installing\n');
  assert.ok(start > 0 && start < readme.indexOf('## What it does'), 'the README opens with "Installing"');
  const section = readme.slice(start, readme.indexOf('\n## ', start + 1)).replace(/\s+/g, ' ');
  assert.ok(section.includes('**Plugin Store**'));
  // Plugin cards are on the web UI's Plugins page since CrossPoint 2.0.0, the
  // oldest version with plugins, not on its Settings page.
  assert.ok(section.includes('[what plugins need](#what-you-need)'));
  assert.ok(section.includes('In the CrossPoint web UI, open the **Plugins** page'));
  assert.doesNotMatch(section, /Settings/);
  assert.ok(section.includes('Press **Install** next to **Litres**'));
  assert.ok(section.includes('`https://raw.githubusercontent.com/georborodin/litres-crosspoint/main/catalog.json`'));
  assert.ok(section.includes('An update keeps you signed in'));
  assert.ok(section.includes('set the Litres site back to litres.ru until you next open the card'));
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
  assert.deepEqual(titles, ['Recent', 'Reading now', 'Finished']);
  for (const title of titles) assert.ok(readme.includes(`**${title}**`), `the README names the ${title} list`);
  assert.ok(!readme.includes('**Archive**'), 'the README names an Archive list or shelf');
  assert.ok(readme.includes('`' + device.download.dest_dir + '`'), 'the README names ' + device.download.dest_dir);
  const example = device.download.filename.replace('{author}', 'Leo Tolstoy').replace('{title}', 'War and Peace');
  assert.ok(readme.includes(example), 'the README shows a file name like ' + example);
  // The lists leave PDF books out, so the known gaps don't name them.
  const gaps = section(readme, '## Known gaps');
  assert.match(gaps, /The reader has no search\./);
  assert.match(gaps, /DRM-protected books/);
  assert.doesNotMatch(gaps, /PDF/);
});

// The README says which books the reader's lists hold: the two kinds Litres
// delivers as EPUB, without PDF books and audiobooks, which the web UI card's
// library still lists.
test('litres/README.md says the reader lists books in Litres\' own format and EPUB books, and the card PDF books too', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  for (const heading of ['## What it does', '## Your books']) {
    const text = section(readme, heading);
    assert.ok(text.includes('books in Litres\' own format') && text.includes('EPUB books'), heading + ': ' + text);
    assert.ok(text.includes('audiobooks and PDF books aren\'t listed') || text.includes('PDF books and audiobooks aren\'t listed'),
      heading + ': ' + text);
  }
  assert.ok(section(readme, '## Your books').includes('The web UI card\'s library lists your PDF books too, marked **Not available as EPUB**'));
  assert.ok(section(readme, '## Your whole library in the web UI').includes('PDF books included'));
});

// The README says plainly that archived books show nowhere in the plugin, on
// the reader or on the card, and how to get one back.
test('litres/README.md says archived books don\'t show in the plugin, and that taking one out of the archive brings it back', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  const books = section(readme, '## Your books');
  assert.ok(books.includes('Books you moved to the archive on Litres don\'t show in the plugin: not in any of the three ' +
    'lists, Reading now and Finished included, and not on the web UI card.'), books);
  assert.ok(books.includes('To get a book back, take it out of the archive on Litres.'), books);
  const card = section(readme, '## Your whole library in the web UI');
  assert.ok(card.includes('it leaves out the books you moved to the archive on Litres'), card);
  assert.ok(section(readme, '## What it does').includes('every text book in your Litres library but the archived ones'));
  const flat = readme.replace(/\s+/g, ' ');
  assert.doesNotMatch(flat, /four lists|then the archive|outside the archive|archived ones included|\(archived\)/);
});

// The README says how the reader's lists page: as many books a page as
// device.json asks for, the rows the firmware adds before and after them,
// and what a list changing between two pages does. No part of it says a
// list shows only its first books.
test('litres/README.md says the reader\'s lists page, and that a changing list can repeat or skip a book', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  const device = JSON.parse(await readFile(new URL('litres/device.json', root), 'utf8'));
  const section = (heading) => {
    const start = readme.indexOf(heading);
    assert.ok(start > 0, 'the README has ' + heading);
    return readme.slice(start, readme.indexOf('\n## ', start + 1)).replace(/\s+/g, ' ');
  };
  const books = section('## Your books');
  assert.ok(books.includes(`Each list shows ${device.browse.page_size} books a page.`), books);
  // The firmware's own labels for the two rows.
  assert.ok(books.includes('**Next Page** comes after them') && books.includes('**Previous Page** comes before them'), books);
  assert.ok(books.includes('a book can show up twice or be skipped where two pages meet'), books);
  assert.match(section('## Known gaps'), /^## Known gaps - The reader has no search\./);
  assert.doesNotMatch(readme.replace(/\s+/g, ' '), /first 16 books|16 books each|only its first/);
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
  for (const name of ['All', 'Reading now', 'Not started', 'Finished', 'Recently acquired', 'Recently read',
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

// The README describes the Litres site setting after "Signing in": the six
// sites, the API address the plugin then talks to, what the site decides,
// when to choose it, and what a plugin update does to the choice.
test('litres/README.md explains the Litres site setting', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  const plugin = await readFile(new URL('litres/plugin.js', root), 'utf8');
  const start = readme.indexOf('## Your Litres site');
  assert.ok(start > readme.indexOf('## Signing in') && readme.indexOf('## Signing in') > 0, 'the site section follows "Signing in"');
  const section = readme.slice(start, readme.indexOf('\n## ', start + 1)).replace(/\s+/g, ' ');
  for (const site of ['litres.ru', 'litres.com', 'litres.pl', 'litres.az', 'litres.uz', 'litres-tr.com']) {
    assert.ok(section.includes(site), 'the README names ' + site);
    assert.ok(plugin.includes("'" + site + "'"), 'the card offers ' + site);
  }
  assert.ok(section.includes('**Litres site**') && plugin.includes('<h3>Litres site</h3>'), 'the README names the setting');
  // The API address the plugin talks to for a site, and the default one.
  assert.ok(section.includes('`https://api.litres.com/foundation/api` for litres.com'));
  assert.ok(section.includes('litres.ru, at `https://api.litres.ru/foundation/api`'));
  // What the site decides.
  assert.ok(section.includes('The site decides your catalog, and the language of authors\' names'));
  assert.ok(section.includes('the site decides the names of the files too'));
  // When to choose it, and what an update does.
  assert.ok(section.includes('choose it before you download books'));
  assert.ok(section.includes('Updating the plugin sets the site back to litres.ru'));
  assert.ok(section.includes('puts it back the next time you open it'));
  assert.ok(section.includes('Until then the reader uses litres.ru'));
});

// The README says how to end the reader's session and how it otherwise ends:
// the Litres account can't end it, support can end all of the account's
// sessions, and Litres ends it by eviction or a year without the card.
test('litres/README.md explains signing out and how long the reader stays signed in', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  const section = (heading) => {
    const start = readme.indexOf(heading + '\n');
    assert.ok(start >= 0, 'the README has the section ' + heading);
    return readme.slice(start, readme.indexOf('\n## ', start + 1)).replace(/\s+/g, ' ');
  };
  const signingOut = section('## Signing out');
  assert.ok(signingOut.includes('Press **Sign out** on the Litres card'));
  assert.ok(signingOut.includes('You can\'t end it from your Litres account'));
  assert.ok(signingOut.includes('removing it there doesn\'t sign the reader out'));
  assert.ok(signingOut.includes('Litres support can end it sooner by ending all of your account\'s sessions'));
  const lasting = section('## How long you stay signed in');
  assert.ok(lasting.includes('Litres keeps up to 20 sessions per account'));
  assert.ok(lasting.includes('Litres ends a session that hasn\'t been renewed for a year'));
  assert.ok(lasting.includes('Opening the Litres card in the web UI renews the reader\'s session; the reader\'s own requests don\'t'));
  assert.ok(lasting.includes('the reader shows the sign-in screen'));
  assert.doesNotMatch(readme, /revoke/i);
});

// Changing the API address is left to docs/development.md.
test('litres/README.md no longer tells users to change the API address', async () => {
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  for (const old of ['change the API address.', 'Saving a different address', 'Change it only to try the plugin',
    'set the address again']) {
    assert.ok(!readme.includes(old), 'the README still says: ' + old);
  }
  const start = readme.indexOf('## API address');
  const section = readme.slice(start, readme.indexOf('\n## ', start + 1) < 0 ? undefined : readme.indexOf('\n## ', start + 1));
  assert.match(section, /^## API address\n\nChanging the API address is for developers trying the plugin against a test server, as\n\[docs\/development\.md\]\(\.\.\/docs\/development\.md#api-address\) explains;/);
  assert.equal(section.trim().split('\n\n').length, 2, 'one paragraph under the heading');
});
