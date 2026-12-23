// The user guide in English and in Russian, held together: what one has, the
// other has in the same place. See docs/development.md, "The user guide".
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { cardTexts, formsOf } from './harness/card-text.mjs';

const root = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const PLUGIN = 'litres.crosspoint-plugin/';
const english = read(PLUGIN + 'README.md');
const russian = read(PLUGIN + 'README.ru.md');

// Headings and list items in order, by level and kind: '##', '-', '1.'.
const outline = (text) => [...text.matchAll(/^(#+|-|\d+\.) /gm)].map((m) => m[1]);
const spans = (text) => [...new Set([...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]))].sort();
const links = (text) => [...text.replace(/\s+/g, ' ').matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]);
// On one line, with no-break spaces as they are.
const flat = (text) => text.replace(/[ \n]+/g, ' ');
const bold = (text) => new Set([...flat(text).matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1]));

// The name GitHub gives a heading in a link.
const slug = (heading) => heading.toLowerCase().replace(/[^\p{L}\p{N}\- ]/gu, '').replace(/ /g, '-');
const slugs = (text) => [...text.matchAll(/^#+ (.+)$/gm)].map((m) => slug(m[1]));

// The reader's lists, which have English names in both guides, and the card's
// texts, which each guide gives in its own language.
const LISTS = JSON.parse(read(PLUGIN + 'device.json')).browse.lists.map((list) => list.title);
const TEXTS = cardTexts(read(PLUGIN + 'plugin.js'));
// A guide leaves out the period or the colon a text ends with.
const bare = (text) => text.replace(/[.:]$/, '');
// What a guide puts in bold or in quotes.
const named = (text) => new Set([...bold(text), ...[...flat(text).matchAll(/"([^"]+)"|«([^»]+)»/g)].map((m) => m[1] || m[2])].map(bare));

// The card's texts that the English guide names, each with what the Russian
// one may call it: "Finished" is a shelf and also what a finished book says.
function cardNames(en) {
  const names = new Map();
  for (const name of named(en)) {
    const keys = Object.keys(TEXTS.en).filter((key) => bare(String(TEXTS.en[key])) === name);
    if (keys.length) names.set(name, keys.map((key) => bare(TEXTS.ru[key])));
  }
  return names;
}

// The card's English texts in the Russian guide, but for those that are also
// a list's name: whole words, with a number in place of a number and anything
// in place of another value.
function leftInEnglish(ru) {
  const escaped = (text) => text.replace(/[.*+?^$()|[\]\\]/g, '\\$&')
    .replace(/\{(?:n|found|percent|size|status)\}/g, '[\\d.,]+').replace(/\{\w+\}/g, '[^.]{1,40}?');
  return Object.values(TEXTS.en).flatMap(formsOf).map(bare)
    .filter((text) => !LISTS.includes(text) && new RegExp(`(?<![\\w-])${escaped(text)}(?![\\w-])`).test(flat(ru)));
}

// Where the link goes: the heading's place in the guide, or the address.
const targets = (text) => links(text).filter((l) => !/^README(\.ru)?\.md$/.test(l))
  .map((l) => (l.startsWith('#') ? 'heading ' + slugs(text).indexOf(l.slice(1)) : l));

// What keeps `ru` from being the same guide as `en`.
function differences(en, ru) {
  const found = [];
  if (outline(en).join() !== outline(ru).join()) found.push('headings and lists');
  if (spans(en).join() !== spans(ru).join()) found.push('files and addresses');
  if (targets(en).sort().join() !== targets(ru).sort().join()) found.push('links');
  const names = named(ru);
  for (const [name, wanted] of cardNames(en)) if (!wanted.some((text) => names.has(text))) found.push(`${name}: ${wanted.join(' or ')}`);
  for (const title of LISTS) if (bold(en).has(title) !== bold(ru).has(title)) found.push(title);
  return [...found, ...leftInEnglish(ru).map((text) => `in English: ${text}`)];
}

test('the Russian guide has the English one\'s headings, lists, files, links and names from the card', () => {
  assert.deepEqual(differences(english, russian), []);
  const names = cardNames(english);
  for (const [name, russianName] of [['Show my books', 'Показать мои книги'], ['Not available as EPUB', 'Недоступна в EPUB'],
    ['Litres site', 'Сайт Литрес'], ['Sign out', 'Выйти'], ['On the reader', 'На ридере'], ['Shelf', 'Полка'],
    ['Already on the reader. Sending it again uses another download', 'Уже на ридере. Повторная отправка израсходует ещё одно скачивание']]) {
    assert.deepEqual(names.get(name), [russianName]);
  }
  for (const title of LISTS) assert.ok(bold(russian).has(title), title);
});

test('a section, a list item, a link or a card\'s name in only one guide is caught', () => {
  assert.deepEqual(differences(english + '\n## More\n', russian), ['headings and lists']);
  assert.deepEqual(differences(english, russian.replace(/^- .+\n/m, '')), ['headings and lists']);
  assert.deepEqual(differences(english, russian + '\n`/Books`\n'), ['files and addresses']);
  assert.deepEqual(differences(english + '\n[More](https://example.com)\n', russian), ['links']);
  assert.deepEqual(differences(english, russian.replaceAll('**Скрыть**', '**Свернуть**')), ['Hide details: Скрыть']);
  assert.deepEqual(differences(english, russian.replaceAll('**Показать мои книги**', '**Show my books**')),
    ['Show my books: Показать мои книги', 'in English: Show my books']);
  assert.deepEqual(differences(english, russian + '\nНажмите Send у книги.\n'), ['in English: Send']);
  assert.deepEqual(differences(english, russian + '\nУ книги видно «43% read».\n'), ['in English: {percent}% read']);
  assert.deepEqual(differences(english, russian.replaceAll('**Recent**', '**Недавние**')), ['Recent']);
});

test('both guides say what the card\'s language follows and how to change it, and the Russian one which shelf is which list', () => {
  assert.ok(flat(english).includes('The card is in Russian when your browser prefers Russian to English, and in English otherwise. ' +
    'To change it, change the order of languages in your browser\'s settings, or in your phone\'s. ' +
    'Safari tells pages only your first language, so there Russian has to come first.'));
  assert.ok(flat(russian).includes('Карточка показана на русском, если в вашем браузере русский язык стоит выше английского, ' +
    'а иначе — на английском. Чтобы это изменить, поменяйте порядок языков в настройках браузера или телефона. ' +
    'Safari сообщает страницам только первый язык, поэтому в нём русский должен стоять на первом месте.'));
  assert.ok(flat(russian).includes('Названия трёх списков на ридере в любом случае английские.'));
  assert.ok(flat(russian).includes('**Читаю сейчас**: книги из списка Reading now на Литрес, как на ридере.'));
  assert.ok(flat(russian).includes('**Прочитанные**: книги из списка Finished на Литрес, как на ридере.'));
  // Whoever has the card in the other language finds its names in the other guide.
  assert.ok(flat(russian).includes('Если карточка у вас на английском, её названия есть в [английском руководстве](README.md).'));
  assert.ok(flat(english).includes('the [Russian guide](README.ru.md) gives them in Russian'));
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
