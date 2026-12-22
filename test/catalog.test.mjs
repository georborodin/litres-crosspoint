// The plugin's Plugin Store catalog, catalog.json at the repository root: the
// format of sd-plugins' CATALOG.md, with one entry that follows the manifest
// and installs every file in litres/ from the release's tag.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const PLUGIN_DIR = fileURLToPath(new URL('litres/', root));
const catalog = JSON.parse(await readFile(new URL('catalog.json', root), 'utf8'));
const manifest = JSON.parse(await readFile(new URL('litres/manifest.json', root), 'utf8'));
const [entry] = catalog.plugins;

// Whether `files` names exactly the files in `dir`.
const listsExactly = (files, dir) =>
  JSON.stringify([...files].sort()) === JSON.stringify(readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile()).map((e) => e.name).sort());

test('catalog.json is a Plugin Store catalog with one entry, named litres', () => {
  assert.equal(typeof catalog.name, 'string');
  assert.ok(catalog.name.trim(), 'the store needs a name to show');
  assert.equal(catalog.plugins.length, 1);
  assert.deepEqual(Object.keys(entry).sort(), ['author', 'base', 'description', 'files', 'name', 'title', 'version']);
  // The SD folder it installs to: lowercase letters, digits and `-`.
  assert.equal(entry.name, 'litres');
});

// The store offers an update when the catalog's version is newer than the
// installed manifest's, so the two must agree.
test('the entry\'s title, description, author and version are the manifest\'s', () => {
  for (const key of ['title', 'description', 'author', 'version']) assert.equal(entry[key], manifest[key], key);
});

test('the entry lists exactly the files in litres/', () => {
  assert.ok(listsExactly(entry.files, PLUGIN_DIR), `files: ${entry.files.join(', ')}`);
  // A file added to the plugin and not to the entry is caught.
  const copy = mkdtempSync(path.join(os.tmpdir(), 'catalog-test-'));
  try {
    cpSync(PLUGIN_DIR, copy, { recursive: true });
    writeFileSync(path.join(copy, 'scratch.txt'), 'not listed');
    assert.equal(listsExactly(entry.files, copy), false);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

// Users get the files of the release's tag, never work in progress on main.
test('the entry\'s base is litres/ at the tag of the manifest\'s version', () => {
  assert.equal(entry.base, `https://raw.githubusercontent.com/georborodin/litres-crosspoint/refs/tags/v${manifest.version}/litres/`);
});

test('the store listing, the manifest and the README say the plugin is unofficial', async () => {
  assert.match(manifest.description, /^Unofficial\b/);
  assert.equal(entry.description, manifest.description);
  const readme = await readFile(new URL('litres/README.md', root), 'utf8');
  const opening = readme.split('\n\n')[1].replace(/\s+/g, ' ');
  assert.match(opening, /^An unofficial plugin /);
  assert.ok(opening.includes('It isn\'t an official Litres product.'), opening);
});
