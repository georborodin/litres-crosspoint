// The user guide in English and in Russian, held together: what one has, the
// other has in the same place. See docs/development.md, "The user guide".
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const PLUGIN = 'litres.crosspoint-plugin/';
const english = read(PLUGIN + 'README.md');
const russian = read(PLUGIN + 'README.ru.md');

// Headings and list items in order, by level and kind: '##', '-', '1.'.
const outline = (text) => [...text.matchAll(/^(#+|-|\d+\.) /gm)].map((m) => m[1]);
const spans = (text) => [...new Set([...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]))].sort();
const links = (text) => [...text.replace(/\s+/g, ' ').matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]);
const bold = (text) => new Set([...text.replace(/\s+/g, ' ').matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1]));

// The name GitHub gives a heading in a link.
const slug = (heading) => heading.toLowerCase().replace(/[^\p{L}\p{N}\- ]/gu, '').replace(/ /g, '-');
const slugs = (text) => [...text.matchAll(/^#+ (.+)$/gm)].map((m) => slug(m[1]));

// The names in bold that the card or the reader's lists show, which are in
// English whatever the guide's language.
const shown = read(PLUGIN + 'plugin.js') + JSON.parse(read(PLUGIN + 'device.json')).browse.lists.map((l) => `'${l.title}'`).join();
const cardNames = (text) => [...bold(text)].filter((name) => [`'${name}'`, `>${name}<`, `'${name} `].some((s) => shown.includes(s)));

// Where the link goes: the heading's place in the guide, or the address.
const targets = (text) => links(text).filter((l) => !/^README(\.ru)?\.md$/.test(l))
  .map((l) => (l.startsWith('#') ? 'heading ' + slugs(text).indexOf(l.slice(1)) : l));

// What keeps `ru` from being the same guide as `en`.
function differences(en, ru) {
  const found = [];
  if (outline(en).join() !== outline(ru).join()) found.push('headings and lists');
  if (spans(en).join() !== spans(ru).join()) found.push('files and addresses');
  if (targets(en).sort().join() !== targets(ru).sort().join()) found.push('links');
  const names = bold(ru);
  for (const name of cardNames(en)) if (!names.has(name)) found.push(name);
  return found;
}

test('the Russian guide has the English one\'s headings, lists, files, links and names from the card', () => {
  assert.deepEqual(differences(english, russian), []);
  const names = cardNames(english);
  for (const name of ['Recent', 'Show my books', 'Not available as EPUB', 'Litres site', 'Sign out']) assert.ok(names.includes(name), name);
});

test('a section, a list item, a link or a card\'s name in only one guide is caught', () => {
  assert.deepEqual(differences(english + '\n## More\n', russian), ['headings and lists']);
  assert.deepEqual(differences(english, russian.replace(/^- .+\n/m, '')), ['headings and lists']);
  assert.deepEqual(differences(english, russian + '\n`/Books`\n'), ['files and addresses']);
  assert.deepEqual(differences(english + '\n[More](https://example.com)\n', russian), ['links']);
  assert.deepEqual(differences(english, russian.replaceAll('**Hide details**', '**Скрыть**')), ['Hide details']);
});

test('links inside each guide lead to a heading it has', () => {
  for (const [file, text] of [['README.md', english], ['README.ru.md', russian]]) {
    const inside = links(text).filter((l) => l.startsWith('#'));
    assert.ok(inside.length > 0, file);
    for (const link of inside) assert.ok(slugs(text).includes(link.slice(1)), `${file}: ${link}`);
  }
});

test('the guides link to each other, and the repository\'s README to both', () => {
  assert.ok(links(english).includes('README.ru.md'));
  assert.ok(links(russian).includes('README.md'));
  const front = links(read('README.md'));
  for (const file of ['README.md', 'README.ru.md']) assert.ok(front.includes(PLUGIN + file), file);
  for (const link of front.filter((l) => !l.includes('://'))) assert.ok(existsSync(fileURLToPath(new URL(link, root))), link);
});

// The names CrossPoint's Russian interface gives the menus, in lib/I18n's
// russian.yaml at 2.0.0 and 2.1.0.
test('the Russian guide names the reader\'s menus as CrossPoint does in Russian', () => {
  const names = bold(russian);
  for (const name of ['Плагины', 'Каталог плагинов', 'Установить', 'Обновление', 'Настройки → Подключения → Плагины → Включено',
    'Настройки → Система → Об устройстве', 'Войти', 'Следующая страница', 'Предыдущая страница', 'Библиотека', 'Обзор файлов',
    'Перестроить индекс библиотеки', 'Передача файлов']) assert.ok(names.has(name), name);
});
