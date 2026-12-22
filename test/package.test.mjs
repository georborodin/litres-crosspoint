// The repository as CrossPoint's Plugin Hub reads it. The Hub takes a public
// repository's latest release when the release's tag holds one folder named
// <name>.crosspoint-plugin, and installs the files its manifest lists. See
// docs/development.md, "Releasing".
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SUFFIX = '.crosspoint-plugin';
const folders = readdirSync(ROOT, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name.endsWith(SUFFIX)).map((e) => e.name);
const PLUGIN_DIR = path.join(ROOT, 'litres' + SUFFIX);
const manifest = JSON.parse(readFileSync(path.join(PLUGIN_DIR, 'manifest.json'), 'utf8'));

// Whether `files` names exactly the files in `dir`, each once.
const listsExactly = (files, dir) =>
  JSON.stringify([...files].sort()) === JSON.stringify(readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile()).map((e) => e.name).sort());

// The name is also the folder the plugin gets on the reader.
test('one top-level folder is a plugin, and its name is the manifest\'s', () => {
  assert.deepEqual(folders, ['litres' + SUFFIX]);
  assert.equal(manifest.name, 'litres');
});

// A file the manifest leaves out isn't installed.
test('the manifest lists exactly the plugin\'s files', () => {
  assert.ok(listsExactly(manifest.files, PLUGIN_DIR), `files: ${manifest.files.join(', ')}`);
  // Without a list, the Hub installs its four usual files, and this isn't one.
  assert.ok(manifest.files.includes('config.json'), 'sign-in reads the client_id from config.json');
  // A file added to the plugin and not to the list is caught.
  const copy = mkdtempSync(path.join(os.tmpdir(), 'package-test-'));
  try {
    cpSync(PLUGIN_DIR, copy, { recursive: true });
    writeFileSync(path.join(copy, 'scratch.txt'), 'not listed');
    assert.equal(listsExactly(manifest.files, copy), false);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

// The README asks for CrossPoint 2.0.0, which reports these to the Hub. Other
// firmware that reports them can run the plugin too, so it names none.
test('the manifest asks for the plugin API and the lists, on any firmware', () => {
  assert.deepEqual(manifest.compatibility, { plugin_api_min: 1, requires: ['catalog.lists'] });
});

// What the Hub's catalog shows of DETAILS.md: headings, list items of one line,
// paragraphs and bold text. It drops links and backticks, and refuses more
// than 16 KB.
test('DETAILS.md keeps to what Plugin Hub shows, in English and Russian', () => {
  const details = readFileSync(path.join(PLUGIN_DIR, 'DETAILS.md'), 'utf8');
  assert.ok(Buffer.byteLength(details) <= 16 * 1024, 'over 16 KB');
  assert.doesNotMatch(details, /`|\]\(|<|^#{4}|^[ \t]+\S|^\d+\. |^[+>|]|^\* /m);
  const [english, russian] = details.split(/^(?=# )/m);
  assert.match(english, /^# Litres\n/);
  assert.match(russian, /^# Литрес\n/);
  const shape = (text) => text.split('\n').map((line) => /^(#+|-)? ?/.exec(line)[1] ?? (line ? 'text' : '')).join(' ').trim();
  assert.equal(shape(russian), shape(english));
  assert.match(english, /uses one of the book's downloads/);
  assert.match(english, /Sign out .* before you hand the reader or its SD card over to someone else/);
});

// The Hub shows these in its list, and before an install.
test('the manifest has a title, a description and an author', () => {
  for (const key of ['title', 'description', 'author']) assert.ok(manifest[key]?.trim(), key);
});
