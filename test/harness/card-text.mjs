// The texts of the web UI card, read out of plugin.js, and what is wrong with
// them: see docs/development.md, "The card's text".
import assert from 'node:assert/strict';
import vm from 'node:vm';

const DECLARED = /\n {2}const STRINGS = (\{\n[\s\S]*?\n {2}\});\n/;

// plugin.js's STRINGS: {en: {key: text or {category: text}}, ru: {...}}.
export function cardTexts(source) {
  const declared = DECLARED.exec(source);
  assert.ok(declared, 'plugin.js declares STRINGS');
  return JSON.parse(vm.runInNewContext(`JSON.stringify(${declared[1]})`));
}

// A text as a list: its forms when it is a count, or itself alone.
export const formsOf = (entry) => (typeof entry === 'string' ? [entry] : Object.values(entry));

// What is wrong with the table, or with the code that uses it, by key.
export function tableFaults(source) {
  const texts = cardTexts(source);
  const code = source.replace(DECLARED, '\n');
  const faults = [];
  const valuesOf = (text) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join();
  for (const key of new Set([...Object.keys(texts.en), ...Object.keys(texts.ru)])) {
    const missing = ['en', 'ru'].filter((language) => texts[language][key] === undefined);
    if (missing.length) {
      faults.push(`${key}: no ${missing[0]} text`);
      continue;
    }
    // Every form of a count holds the values its English one does.
    const wanted = valuesOf(formsOf(texts.en[key])[0]);
    const counted = ['en', 'ru'].some((language) => typeof texts[language][key] !== 'string');
    for (const language of ['en', 'ru']) {
      const entry = texts[language][key];
      if (counted) {
        const { pluralCategories } = new Intl.PluralRules(language).resolvedOptions();
        for (const form of pluralCategories) if (typeof entry[form] !== 'string') faults.push(`${key}: no ${language} form "${form}"`);
      }
      if (formsOf(entry).some((text) => valuesOf(text) !== wanted)) faults.push(`${key}: other values in ${language}`);
      if (formsOf(entry).some((text) => /[<>&"]/.test(text))) faults.push(`${key}: markup in ${language}`);
    }
    if (formsOf(texts.ru[key]).some((text) => !/[а-яё]/i.test(text))) faults.push(`${key}: not in Russian`);
  }
  // A key is used as t('key'), or as the name of a shelf or a sort order.
  const lists = [...code.matchAll(/\n {2}const (?:SHELVES|SORTS) = \[\n([\s\S]*?)\n {2}\];\n/g)].map((m) => m[1]).join('\n');
  const used = new Set([...code.matchAll(/\bt\('(\w+)'/g), ...lists.matchAll(/\['\w+', '(\w+)'\]/g)].map((m) => m[1]));
  for (const key of Object.keys(texts.en)) if (!used.has(key)) faults.push(`${key}: not used`);
  for (const key of used) if (!(key in texts.en) && !(key in texts.ru)) faults.push(`${key}: not in the table`);
  return faults;
}

// The string literals of JavaScript source, without its comments and regular
// expressions. It knows only what plugin.js needs: no template literals.
function literals(source) {
  const found = [];
  // What a value can follow, so a slash there starts a regular expression.
  let valueNext = true;
  for (let i = 0; i < source.length;) {
    const rest = source.slice(i, i + 2);
    if (rest === '//') i = (source.indexOf('\n', i) + 1) || source.length;
    else if (rest === '/*') i = source.indexOf('*/', i) + 2;
    else if (source[i] === "'" || source[i] === '"' || (source[i] === '/' && valueNext)) {
      const quote = source[i];
      let inClass = false;
      let end = i + 1;
      for (; source[end] !== quote || inClass; end++) {
        assert.ok(end < source.length && source[end] !== '\n', 'an unfinished literal: ' + source.slice(i, i + 40));
        if (source[end] === '\\') end++;
        else if (quote === '/' && source[end] === '[') inClass = true;
        else if (quote === '/' && source[end] === ']') inClass = false;
      }
      if (quote !== '/') found.push(source.slice(i, end + 1));
      valueNext = false;
      i = end + 1;
    } else {
      assert.notEqual(source[i], '`', 'plugin.js has a template literal, which this scan can\'t read');
      if (/\S/.test(source[i])) valueNext = /[(,=:[!&|?{};+>]/.test(source[i]) || /\breturn$/.test(source.slice(i - 5, i + 1));
      i++;
    }
  }
  return JSON.parse(vm.runInNewContext(`JSON.stringify([${found.join()}])`));
}

// Literals outside the table that read like text but aren't the card's to
// translate: a directive, the reader's file name, and the plugin's own name.
const NOT_TEXT = ['use strict', '{author} - {title}.epub', '<h2>Litres</h2>'];

// The literals of plugin.js outside the table that look like text a user
// reads. It is a rule of thumb: two words with a space between them, any word
// next to a tag, a capitalised word alone, or a word in an attribute that
// browsers show or read out.
export function strayTexts(source) {
  const found = [];
  for (const literal of literals(source.replace(DECLARED, '\n'))) {
    if (NOT_TEXT.includes(literal)) continue;
    const attribute = /\b(?:placeholder|title|aria-label)="([^"]*\p{L}[^"]*)/u.exec(literal);
    // Without whole tags, the end of one opened in an earlier literal, and the
    // start of one that a later literal closes.
    const text = literal.replace(/<[^<>]*>/g, ' ').replace(/^[^<>]*>/, ' ').replace(/<[^<>]*$/, ' ').trim();
    const tagged = /[<>]/.test(literal) && /\p{L}/u.test(text);
    if (attribute) found.push(attribute[1]);
    else if (tagged || /\p{L}[,;:.!?]? \p{L}/u.test(text) || /^\p{Lu}\p{Ll}+[.:!?]*$/u.test(text)) found.push(text);
  }
  return found;
}
