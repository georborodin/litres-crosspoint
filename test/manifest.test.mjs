import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { cardTexts } from './harness/card-text.mjs';
import { LIBRARY_MARKER } from './harness/firmware.mjs';

const root = new URL('../', import.meta.url);
// The card's texts in English, which the English guide names.
const CARD = cardTexts(readFileSync(new URL('litres.crosspoint-plugin/plugin.js', root), 'utf8')).en;

// MAJOR.MINOR.PATCH, digits only, without leading zeros: 0.010.0 is the same
// version as 0.10.0 to the firmware, and it never offers one with a suffix.
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

// A README section, from its heading to the next of its level, on one line.
function section(readme, heading) {
  const start = readme.indexOf(heading + '\n');
  assert.ok(start >= 0, 'the README has ' + heading);
  return readme.slice(start, readme.indexOf('\n## ', start + 1)).replace(/\s+/g, ' ');
}

// What the firmware reads from a plugin's manifest. What Plugin Hub reads is
// in package.test.mjs.
test('the plugin\'s manifest has a title, a mount and a version', async () => {
  const manifest = JSON.parse(await readFile(new URL('litres.crosspoint-plugin/manifest.json', root), 'utf8'));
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
    'the README exception': /changes only the READMEs in the plugin's folder keeps the version/,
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
test('the plugin\'s README no longer says sign-in doesn\'t work with Litres', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
  assert.doesNotMatch(readme, /Sign-in doesn't work with Litres/i);
  assert.doesNotMatch(readme, /placeholder/i);
});

// The README says how to install, update and remove Litres with Plugin Hub, on
// the reader and in the web UI, and what an update keeps and resets each way.
test('the plugin\'s README explains installing, updating and removing with Plugin Hub', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
  assert.ok(readme.indexOf('## Installing\n') < readme.indexOf('## What it does'), 'the README opens with "Installing"');
  const text = section(readme, '## Installing');
  assert.ok(text.includes('[what plugins need](#what-you-need)'));
  // On the reader: the Hub first, then Litres from it.
  assert.ok(text.includes('open **Plugins**, then **Plugin Hub**. The first time, the reader offers to install the Hub itself: choose **Install**'));
  assert.ok(text.includes('haven\'t vetted these community plugins: choose **Continue**'));
  assert.ok(text.includes('Select **Litres**, then **Install**.'));
  // In the web UI, whose plugin cards are on its Plugins page since 2.0.0.
  assert.ok(text.includes('on the **Plugins** page, find the Plugin Hub card and press **Install** next to **Litres**'));
  assert.ok(text.includes('Both keep you signed in'));
  assert.ok(text.includes('updating on the reader sets the Litres site back to litres.ru until you next open the Litres card, and updating in the web UI keeps the site'));
  // Removing leaves the session behind, so signing out comes first.
  const removing = text.slice(text.indexOf('### Removing'));
  assert.ok(removing.indexOf('**Sign out on the Litres card first.**') < removing.indexOf('press **Remove**'), removing);
  assert.ok(removing.includes('Removing the plugin doesn\'t sign you out. Then,'), removing);
  // The older Plugin Store isn't a way to get Litres.
  assert.doesNotMatch(readme, /Plugin Store|sd-plugins|catalog\.json/);
});

// Without the Hub, the user makes the folder that the Hub would: one of the
// three the firmware looks in, with the manifest's name.
test('both guides explain installing by hand into a folder the reader finds', async () => {
  const { name } = JSON.parse(await readFile(new URL('litres.crosspoint-plugin/manifest.json', root), 'utf8'));
  for (const [file, heading] of [['README.md', '## Installing'], ['README.ru.md', '## Установка']]) {
    const guide = await readFile(new URL('litres.crosspoint-plugin/' + file, root), 'utf8');
    const text = section(guide, heading);
    for (const part of ['(https://github.com/georborodin/litres-crosspoint/releases/latest)', '**Assets**',
      `**${name}-1.0.0.crosspoint-plugin.zip**`, `\`${name}.crosspoint-plugin\``, `\`/plugins/${name}\``,
      '**File Manager**', '**New Folder**', '**Upload**']) assert.ok(text.includes(part), `${file}: ${part}`);
  }
});

// Every file the user-facing README names ships with the plugin.
test('the plugin\'s README names only files that ship with the plugin', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
  const named = [...readme.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((t) => !t.includes('://') && /\.\w+$/.test(t));
  assert.ok(named.length > 0);
  for (const file of named) await readFile(new URL('litres.crosspoint-plugin/' + file, root));
});

// The README describes what device.json does: its lists, where books go and
// what they are called, and the books it can't download.
test('the plugin\'s README names the reader\'s lists, the download folder and file name, and the known gaps', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
  const device = JSON.parse(await readFile(new URL('litres.crosspoint-plugin/device.json', root), 'utf8'));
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
test('the plugin\'s README says the reader lists books in Litres\' own format and EPUB books, and the card PDF books too', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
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
test('the plugin\'s README says archived books don\'t show in the plugin, and that taking one out of the archive brings it back', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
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
test('the plugin\'s README says the reader\'s lists page, and that a changing list can repeat or skip a book', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
  const device = JSON.parse(await readFile(new URL('litres.crosspoint-plugin/device.json', root), 'utf8'));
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
test('the plugin\'s README says the author\'s name in a file name is the one the chosen Litres site gives', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
  const start = readme.indexOf('## Downloading books');
  assert.ok(start > 0, 'the README has a section on downloading books');
  const section = readme.slice(start, readme.indexOf('\n## ', start + 1)).replace(/\s+/g, ' ');
  assert.ok(section.includes('The author\'s name is the one the Litres site you chose gives'), section);
});

// The README describes the library on the web UI card: how to open it, where
// sent books go, what each send costs, and the reasons a book can't be sent,
// as the card words them.
test('the plugin\'s README explains the library on the web UI card', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
  const device = JSON.parse(await readFile(new URL('litres.crosspoint-plugin/device.json', root), 'utf8'));
  const start = readme.indexOf('## Your whole library in the web UI');
  assert.ok(start > 0, 'the README has a section on the library in the web UI');
  const section = readme.slice(start, readme.indexOf('\n## ', start + 1));
  assert.ok(section.includes(`**${CARD.showBooks}**`));
  assert.match(section, /Use a Wi-Fi\s+network you trust: anyone else on it can open the web UI too\./);
  assert.ok(section.includes('`' + device.download.dest_dir + '`'), 'the section names ' + device.download.dest_dir);
  assert.ok(section.includes(`**${CARD.sendCost.replace(/\.$/, '')}**`));
  for (const reason of [CARD.notEpub, CARD.drmProtected, CARD.noFile, CARD.notYours]) {
    assert.ok(section.includes('**' + reason + '**'), 'the README names the reason ' + reason);
  }
  assert.match(section, /\*\*Browse Files\*\* right away/);
});

// The README says where downloaded and sent books show on the reader: in
// Library the next time it opens, and in Browse Files. It gives the steps for
// Refresh library once, for a book Library leaves out, and keeps the marker
// that makes Library list a book to itself.
test('the plugin\'s README says books show in Library the next time it opens, and how to refresh it', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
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
test('the plugin\'s README explains the shelves, the sort orders, covers and details', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
  const start = readme.indexOf('## Your whole library in the web UI');
  const section = readme.slice(start, readme.indexOf('\n## ', start + 1));
  for (const name of [CARD.shelfAll, CARD.shelfReading, CARD.shelfUnread, CARD.shelfFinished, CARD.sortAcquired, CARD.sortRead,
    CARD.sortTitle, CARD.sortAuthor, CARD.details]) {
    assert.ok(section.includes('**' + name + '**'), 'the README names ' + name);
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
test('the plugin\'s README explains the Litres site setting', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
  const plugin = await readFile(new URL('litres.crosspoint-plugin/plugin.js', root), 'utf8');
  const start = readme.indexOf('## Your Litres site');
  assert.ok(start > readme.indexOf('## Signing in') && readme.indexOf('## Signing in') > 0, 'the site section follows "Signing in"');
  const section = readme.slice(start, readme.indexOf('\n## ', start + 1)).replace(/\s+/g, ' ');
  for (const site of ['litres.ru', 'litres.com', 'litres.pl', 'litres.az', 'litres.uz', 'litres-tr.com']) {
    assert.ok(section.includes(site), 'the README names ' + site);
    assert.ok(plugin.includes("'" + site + "'"), 'the card offers ' + site);
  }
  assert.ok(section.includes(`**${CARD.siteHeading}**`), 'the README names the setting');
  // The API address the plugin talks to for a site, and the default one.
  assert.ok(section.includes('`https://api.litres.com/foundation/api` for litres.com'));
  assert.ok(section.includes('litres.ru, at `https://api.litres.ru/foundation/api`'));
  // What the site decides.
  assert.ok(section.includes('The site decides your catalog, and the language of authors\' names'));
  assert.ok(section.includes('the site decides the names of the files too'));
  // When to choose it, and what an update does.
  assert.ok(section.includes('choose it before you download books'));
  assert.ok(section.includes('Updating the plugin on the reader sets the site back to litres.ru'));
  assert.ok(section.includes('Updating from the Plugin Hub card in the web UI keeps `config.json`, and the site with it.'));
  assert.ok(section.includes('puts it back the next time you open it'));
  assert.ok(section.includes('Until then the reader uses litres.ru'));
});

// The README says how to end the reader's session: the Litres account can't
// end it, and support can end all of the account's sessions.
test('the plugin\'s README explains signing out', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
  const signingOut = section(readme, '## Signing out');
  assert.ok(signingOut.includes('Press **Sign out** on the Litres card'));
  assert.ok(signingOut.includes('the card says that you are signed out on this reader'));
  assert.ok(signingOut.includes('You can\'t end the session from your Litres account'));
  assert.ok(signingOut.includes('removing it there doesn\'t sign the reader out'));
  assert.ok(signingOut.includes('Litres support can end it by ending all of your account\'s sessions'));
  assert.ok(signingOut.includes('Sign out before you hand the reader or its SD card over to someone else.'));
  assert.doesNotMatch(readme, /revoke/i);
});

// What a user-facing page says of how long a session lasts, or, in "Removing",
// of where it is kept. The developer wants none of it (2026-12-23).
function sessionTalk(page) {
  const text = page.replace(/\s+/g, ' ');
  const removing = /### (?:Removing|Удаление) .*?(?= ## )/.exec(text)?.[0] ?? '';
  return [
    ...(text.match(/How long you stay signed in|Сколько действует вход|\b20 sessions|20 сеансов|for a year|up to a year|до года|продлевал\S+ год/g) || []),
    ...(removing.match(/session|сеанс\S*/g) || []),
  ];
}

test('neither guide nor the details page says how long a session lasts, and "Removing" doesn\'t mention one', async () => {
  const pages = {};
  for (const file of ['README.md', 'README.ru.md', 'DETAILS.md']) {
    pages[file] = await readFile(new URL('litres.crosspoint-plugin/' + file, root), 'utf8');
    assert.deepEqual(sessionTalk(pages[file]), [], file);
  }
  const removing = section(pages['README.ru.md'], '## Установка');
  assert.ok(removing.includes('**Сначала выйдите из аккаунта на карточке Litres.** Если просто удалить плагин, вы останетесь в аккаунте.'), removing);
  // Each part put back is caught, in either language.
  assert.deepEqual(sessionTalk(pages['README.md'] + '\n## How long you stay signed in\n'), ['How long you stay signed in']);
  assert.deepEqual(sessionTalk(pages['README.md'] + '\nLitres keeps up to 20\nsessions per account.\n'), ['20 sessions']);
  assert.deepEqual(sessionTalk(pages['README.ru.md'] + '\nЛитрес завершает сеанс, который не продлевался год.\n'), ['продлевался год']);
  assert.deepEqual(sessionTalk(pages['README.ru.md'] + '\nЛитрес хранит до 20 сеансов на аккаунт.\n'), ['20 сеансов']);
  assert.deepEqual(sessionTalk(pages['README.md'].replace('doesn\'t sign you out.', 'doesn\'t sign you out: the session\'s file stays.')), ['session']);
  assert.deepEqual(sessionTalk(pages['README.ru.md'].replace('вы останетесь\nв аккаунте.', 'файл сеанса останется.')), ['сеанса']);
});

// The fonts of CrossPoint 2.0.0, the oldest firmware the plugin supports, have
// Cyrillic letters.
test('the plugin\'s README asks for no font to show Russian titles', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
  assert.doesNotMatch(readme, /\bfonts?\b|Cyrillic/i);
});

// Changing the API address is left to docs/development.md.
test('the plugin\'s README no longer tells users to change the API address', async () => {
  const readme = await readFile(new URL('litres.crosspoint-plugin/README.md', root), 'utf8');
  for (const old of ['change the API address.', 'Saving a different address', 'Change it only to try the plugin',
    'set the address again']) {
    assert.ok(!readme.includes(old), 'the README still says: ' + old);
  }
  const start = readme.indexOf('## API address');
  const section = readme.slice(start, readme.indexOf('\n## ', start + 1) < 0 ? undefined : readme.indexOf('\n## ', start + 1));
  assert.match(section, /^## API address\n\nChanging the API address is for developers trying the plugin against a test server, as\n\[docs\/development\.md\]\(\.\.\/docs\/development\.md#api-address\) explains;/);
  assert.equal(section.trim().split('\n\n').length, 2, 'one paragraph under the heading');
});
