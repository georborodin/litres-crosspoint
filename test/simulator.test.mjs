// The simulator tooling's offline parts. Building and running the simulator
// itself is never part of npm test.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';

import { PLUGIN_CLIENT_ID } from '../dev/fake-litres/routes/oauth.mjs';
import {
  FIRMWARE_COMMIT,
  PREREQUISITES,
  SIMULATOR_COMMIT,
  PLUGIN_DIR,
  PRODUCTION_API,
  READER_SETTINGS_FILE,
  SESSION_FILE,
  SITE_FILE,
  cacheDir,
  enablePlugins,
  installPlugin,
  layout,
  missingPrerequisites,
  productionClientId,
  runSteps,
  sampleFor,
  simulatorEnvironment,
} from '../dev/simulator/lib.mjs';
import { browserArguments, findChrome } from '../dev/simulator/browser.mjs';

const tempDirs = [];
after(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

function tempDir() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'simulator-test-'));
  tempDirs.push(dir);
  return dir;
}

// The parts of the simulator's sample PlatformIO file that the setup adapts.
const SAMPLE = `# macOS sample
[env:simulator]
platform = native
build_flags =
  -std=gnu++2a
  -DSIMULATOR
  -DFREEINK_DEVICE_X4=1
extra_scripts =
  pre:.pio/libdeps/$PIOENV/simulator/skip_device_content_protection.py
  pre:scripts/gen_i18n.py
lib_deps =
  simulator=https://github.com/crosspoint-reader/crosspoint-simulator
  bblanchon/ArduinoJson @ 7.4.2

[env:simulator_x3]
extends = env:simulator
`;

test('the cache lives outside the repository, at $LITRES_SIM_DIR when set', () => {
  assert.equal(cacheDir({}, '/home/dev'), '/home/dev/.cache/litres-crosspoint/simulator');
  assert.equal(cacheDir({ LITRES_SIM_DIR: '/tmp/sim' }, '/home/dev'), '/tmp/sim');
  const paths = layout('/tmp/sim');
  assert.equal(paths.binary, '/tmp/sim/firmware/.pio/build/simulator/program');
  assert.notEqual(paths.sd('fake'), paths.sd('production'));
});

test('missing tools are reported with how to install them', () => {
  const missing = missingPrerequisites((command) => !['uv', 'sdl2-config'].includes(command[0]));
  assert.deepEqual(missing.map((tool) => tool.name), ['uv', 'SDL2']);
  assert.match(missing[0].install, /docs\.astral\.sh\/uv/);
  assert.match(missing[1].install, /brew install sdl2/);
  assert.deepEqual(missingPrerequisites(() => true), []);
  assert.ok(PREREQUISITES.every((tool) => tool.install));
});

test('the sample file matches the host OS', () => {
  assert.equal(sampleFor('darwin'), 'sample-platformio-macos.ini');
  assert.equal(sampleFor('linux'), 'sample-platformio-linux-wsl.ini');
});

test('the build environment points at the local simulator and keeps the sample\'s build flags', () => {
  const env = simulatorEnvironment(SAMPLE, '/cache/simulator');
  assert.match(env, /^; Written by npm run simulator:setup in litres-crosspoint;/);
  assert.match(env, /\n\[env:simulator\]\n/);
  assert.doesNotMatch(env, /simulator_x3/);
  assert.match(env, /\n {2}simulator=symlink:\/\/\/cache\/simulator\n/);
  assert.match(env, /\n {2}pre:\/cache\/simulator\/skip_device_content_protection\.py\n/);
  // The simulator's esp_sntp.h includes <sys/time.h> itself since 98cb0da.
  assert.match(env, /\n {2}-DSIMULATOR\n {2}-DFREEINK_DEVICE_X4=1\n/);
  assert.doesNotMatch(env, /-include/);
  assert.doesNotMatch(env, /github\.com\/crosspoint-reader\/crosspoint-simulator|\.pio\/libdeps/);
});

test('a sample without the expected lines fails the setup', () => {
  assert.throws(() => simulatorEnvironment('[env:other]\n', '/s'), /no \[env:simulator\] section/);
  const changed = SAMPLE.replace('simulator=https://github.com/crosspoint-reader/crosspoint-simulator', 'simulator=other');
  assert.throws(() => simulatorEnvironment(changed, '/s'), /no longer contains: simulator=https/);
});

test('docs/development.md names the pinned firmware and simulator commits', () => {
  const docs = readFileSync(new URL('../docs/development.md', import.meta.url), 'utf8');
  const start = docs.indexOf('## Running in the simulator');
  assert.ok(start > 0, 'docs/development.md should have a "Running in the simulator" section');
  const section = docs.slice(start, docs.indexOf('\n## ', start + 1));
  assert.ok(section.includes(SIMULATOR_COMMIT), 'the section should name ' + SIMULATOR_COMMIT);
  assert.ok(section.includes(FIRMWARE_COMMIT), 'the section should name ' + FIRMWARE_COMMIT);
});

test('docs/updating-dev-dependencies.md names the pinned firmware and simulator commits', () => {
  const docs = readFileSync(new URL('../docs/updating-dev-dependencies.md', import.meta.url), 'utf8');
  assert.ok(docs.includes(FIRMWARE_COMMIT), 'it should name ' + FIRMWARE_COMMIT);
  assert.ok(docs.includes(SIMULATOR_COMMIT), 'it should name ' + SIMULATOR_COMMIT);
});

test('plugins are turned on in the simulated reader\'s settings, without Plugin Hub\'s entry, and the rest is kept', () => {
  const on = { pluginsEnabled: 1, pluginHubPromptHidden: 1 };
  const sd = tempDir();
  const file = enablePlugins(sd);
  assert.equal(file, path.join(sd, READER_SETTINGS_FILE));
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), on);

  writeFileSync(file, JSON.stringify({ pluginsEnabled: 0, pluginHubPromptHidden: 0, uiTheme: 2, showHiddenFiles: 1 }));
  enablePlugins(sd);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { ...on, uiTheme: 2, showHiddenFiles: 1 });

  for (const broken of ['not json', '[1]', 'null']) {
    writeFileSync(file, broken);
    enablePlugins(sd);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), on, broken);
  }
});

// the plugin's config.json.
const SHIPPED_CONFIG = JSON.parse(readFileSync(new URL('../litres.crosspoint-plugin/config.json', import.meta.url), 'utf8'));

test('installing the plugin copies the current files and writes the shipped settings with the target\'s address and client', () => {
  const sd = tempDir();
  const dir = installPlugin(sd, { api: 'http://127.0.0.1:8787/foundation/api', clientId: PLUGIN_CLIENT_ID });
  assert.equal(dir, path.join(sd, PLUGIN_DIR));
  const shipped = readdirSync(new URL('../litres.crosspoint-plugin/', import.meta.url)).filter((name) => name !== 'config.json');
  for (const name of shipped) {
    assert.deepEqual(readFileSync(path.join(dir, name)), readFileSync(new URL('../litres.crosspoint-plugin/' + name, import.meta.url)), name);
  }
  assert.deepEqual(readdirSync(dir).sort(), [...shipped, 'config.json'].sort());
  const config = JSON.parse(readFileSync(path.join(dir, 'config.json'), 'utf8'));
  assert.deepEqual(config, { ...SHIPPED_CONFIG, api: 'http://127.0.0.1:8787/foundation/api', client_id: PLUGIN_CLIENT_ID });
  assert.equal(config.site, 'www.litres.ru');
});

test('installing again keeps the session and the kept site, and switches the settings', () => {
  const sd = tempDir();
  installPlugin(sd, { api: 'http://127.0.0.1:8787/foundation/api', clientId: PLUGIN_CLIENT_ID });
  writeFileSync(path.join(sd, SESSION_FILE), JSON.stringify({ sid: 'kept' }));
  writeFileSync(path.join(sd, SITE_FILE), JSON.stringify({ site: 'litres.pl' }));
  const dir = installPlugin(sd, { api: PRODUCTION_API, clientId: 12345 });
  assert.equal(readFileSync(path.join(sd, SESSION_FILE), 'utf8'), JSON.stringify({ sid: 'kept' }));
  assert.equal(readFileSync(path.join(sd, SITE_FILE), 'utf8'), JSON.stringify({ site: 'litres.pl' }));
  // The default site, until the card opens and restores the kept one, as after a plugin update.
  assert.deepEqual(JSON.parse(readFileSync(path.join(dir, 'config.json'), 'utf8')),
    { ...SHIPPED_CONFIG, api: PRODUCTION_API, client_id: '12345', site: 'www.litres.ru' });
});

test('installing another copy of the plugin writes that copy\'s settings with the target\'s address and client', () => {
  const copy = tempDir();
  for (const name of readdirSync(new URL('../litres.crosspoint-plugin/', import.meta.url))) {
    writeFileSync(path.join(copy, name), readFileSync(new URL('../litres.crosspoint-plugin/' + name, import.meta.url)));
  }
  writeFileSync(path.join(copy, 'config.json'), JSON.stringify({ api: 'https://example.invalid', client_id: '9', site: 'litres.com', extra: 1 }));
  const dir = installPlugin(tempDir(), { api: 'http://127.0.0.1:8787/foundation/api', clientId: PLUGIN_CLIENT_ID }, copy);
  assert.deepEqual(JSON.parse(readFileSync(path.join(dir, 'config.json'), 'utf8')),
    { api: 'http://127.0.0.1:8787/foundation/api', client_id: PLUGIN_CLIENT_ID, site: 'litres.com', extra: 1 });
});

test('a run against production signs in with the plugin\'s client unless the developer names another', () => {
  assert.equal(productionClientId({ env: {} }), SHIPPED_CONFIG.client_id);
  assert.equal(productionClientId({ env: { LITRES_CLIENT_ID: '12345' } }), '12345');
  assert.equal(productionClientId({ option: '678', env: { LITRES_CLIENT_ID: '12345' } }), '678');

  // With the plugin's client, the card holds the shipped settings.
  const sd = tempDir();
  const dir = installPlugin(sd, { api: PRODUCTION_API, clientId: productionClientId({ env: {} }) });
  assert.deepEqual(JSON.parse(readFileSync(path.join(dir, 'config.json'), 'utf8')), { ...SHIPPED_CONFIG, api: PRODUCTION_API });

  // A test client goes only to the simulated card.
  const repoConfig = readFileSync(new URL('../litres.crosspoint-plugin/config.json', import.meta.url), 'utf8');
  installPlugin(sd, { api: PRODUCTION_API, clientId: productionClientId({ option: '678' }) });
  assert.equal(JSON.parse(readFileSync(path.join(dir, 'config.json'), 'utf8')).client_id, '678');
  assert.equal(readFileSync(new URL('../litres.crosspoint-plugin/config.json', import.meta.url), 'utf8'), repoConfig);
});

test('steps run in order, and the first failure is named and stops the run', async () => {
  const ran = [];
  const lines = [];
  const step = (name, fail) => ({ name, run: async () => { ran.push(name); if (fail) throw new Error('it broke'); } });
  assert.equal(await runSteps([step('one'), step('two')], (l) => lines.push(l)), 0);
  assert.match(lines.join('\n'), /^PASS {2}one \(\d+\.\d s\)\nPASS {2}two/);

  ran.length = 0;
  lines.length = 0;
  assert.equal(await runSteps([step('one'), step('two', true), step('three')], (l) => lines.push(l)), 1);
  assert.deepEqual(ran, ['one', 'two']);
  assert.equal(lines.at(-1), 'FAIL  two: it broke');
});

test('the browser\'s pages see English, or the languages a step gives', () => {
  const languages = (args) => args.filter((arg) => arg.startsWith('--accept-lang='));
  assert.deepEqual(languages(browserArguments('/tmp/profile')), ['--accept-lang=en-US,en']);
  assert.deepEqual(languages(browserArguments('/tmp/profile', 'ru-RU,ru')), ['--accept-lang=ru-RU,ru']);
  assert.ok(browserArguments('/tmp/profile').includes('--user-data-dir=/tmp/profile'));
});

test('the browser is $CHROME when set, or the first Chrome found in the usual places', () => {
  const only = (...files) => (file) => files.includes(file);
  assert.equal(findChrome({ CHROME: '/opt/chrome' }, 'darwin', only('/opt/chrome')), '/opt/chrome');
  assert.equal(findChrome({ CHROME: '/missing' }, 'darwin', only('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')), null);
  assert.equal(findChrome({}, 'darwin', only('/Applications/Chromium.app/Contents/MacOS/Chromium')),
    '/Applications/Chromium.app/Contents/MacOS/Chromium');
  assert.equal(findChrome({}, 'linux', only('/usr/bin/chromium')), '/usr/bin/chromium');
  assert.equal(findChrome({}, 'win32', only()), null);
});
