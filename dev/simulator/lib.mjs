// Shared by the simulator commands: the pins, the cache outside the
// repository, the tools the setup needs, and the build environment it writes
// into the firmware checkout. See docs/development.md, "Running in the
// simulator".
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { FIRMWARE_COMMIT, FIRMWARE_REPO } from '../../test/harness/firmware.mjs';
import { PLUGIN_CLIENT_ID } from '../fake-litres/routes/oauth.mjs';

export { FIRMWARE_COMMIT, FIRMWARE_REPO };
export const SIMULATOR_REPO = 'crosspoint-reader/crosspoint-simulator';
export const SIMULATOR_COMMIT = '841f1db957b4210a9807fb6f4d8fdaef4fd499e5';
export const PLATFORMIO_VERSION = '6.2.0';
export const PYTHON_VERSION = '3.13';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const PATCH_FILE = path.join(REPO_ROOT, 'dev', 'simulator', 'software-renderer.patch');

// $LITRES_SIM_DIR, or ~/.cache/litres-crosspoint/simulator.
export function cacheDir(env = process.env, home = os.homedir()) {
  return path.resolve(env.LITRES_SIM_DIR || path.join(home, '.cache', 'litres-crosspoint', 'simulator'));
}

export function layout(root) {
  const firmware = path.join(root, 'firmware');
  return {
    root,
    firmware,
    simulator: path.join(root, 'simulator'),
    // PlatformIO's own packages (PLATFORMIO_CORE_DIR).
    platformio: path.join(root, 'platformio'),
    buildLog: path.join(root, 'build.log'),
    binary: path.join(firmware, '.pio', 'build', 'simulator', 'program'),
    // One simulated SD card per target, so sessions don't mix.
    sd: (target) => path.join(root, 'sd', target),
    checks: path.join(root, 'checks'),
  };
}

export const PREREQUISITES = [
  { name: 'git', command: ['git', '--version'], install: 'install Git: https://git-scm.com/downloads' },
  { name: 'curl', command: ['curl', '--version'], install: 'install curl with your package manager' },
  {
    name: 'a C++ compiler',
    command: ['c++', '--version'],
    install: 'macOS: xcode-select --install; Debian/Ubuntu: sudo apt install build-essential',
  },
  { name: 'uv', command: ['uv', '--version'], install: 'install uv: https://docs.astral.sh/uv/getting-started/installation/' },
  {
    name: 'SDL2',
    command: ['sdl2-config', '--version'],
    install: 'macOS: brew install sdl2; Debian/Ubuntu: sudo apt install libsdl2-dev libssl-dev',
  },
];

const runs = (command) => spawnSync(command[0], command.slice(1), { stdio: 'ignore' }).status === 0;

// The prerequisites whose command doesn't run. `run` is replaceable for tests.
export function missingPrerequisites(run = runs) {
  return PREREQUISITES.filter((tool) => !run(tool.command));
}

// The simulator's sample PlatformIO file for this host.
export function sampleFor(platform = process.platform) {
  return platform === 'darwin' ? 'sample-platformio-macos.ini' : 'sample-platformio-linux-wsl.ini';
}

// platformio.local.ini for the firmware checkout: the [env:simulator] section
// of the pinned simulator's sample, pointed at the local simulator checkout,
// plus the include the pinned firmware needs. The firmware's platformio.ini
// reads this file through extra_configs, so no tracked file changes.
export function simulatorEnvironment(sample, simulatorDir) {
  const start = sample.indexOf('[env:simulator]');
  if (start < 0) throw new Error('the simulator sample has no [env:simulator] section');
  const next = sample.indexOf('\n[env:', start);
  let env = sample.slice(start, next < 0 ? undefined : next + 1);
  const replace = (from, to) => {
    if (!env.includes(from)) throw new Error('the simulator sample no longer contains: ' + from.trim());
    env = env.replace(from, to);
  };
  replace('simulator=https://github.com/crosspoint-reader/crosspoint-simulator', 'simulator=symlink://' + simulatorDir);
  replace('pre:.pio/libdeps/$PIOENV/simulator/skip_device_content_protection.py',
    'pre:' + path.join(simulatorDir, 'skip_device_content_protection.py'));
  return '; Written by npm run simulator:setup in litres-crosspoint; rewritten on every setup.\n' + env;
}

export const PRODUCTION_API = 'https://api.litres.ru/foundation/api';

// The OAuth client a run against production signs in with: a test client the
// developer names, as --client-id or in LITRES_CLIENT_ID, or else the one the
// plugin ships in its config.json.
export function productionClientId({ option, env = process.env } = {}) {
  return option || env.LITRES_CLIENT_ID || PLUGIN_CLIENT_ID;
}
// Where the firmware looks for plugins and keeps the session, and where the
// card keeps the chosen Litres site, inside the simulated SD card's `fs_`
// folder.
export const PLUGIN_DIR = path.join('fs_', '.crosspoint', 'plugins', 'litres');
export const SESSION_FILE = path.join('fs_', '.crosspoint', 'litres-session.json');
export const SITE_FILE = path.join('fs_', '.crosspoint', 'litres-site.json');
// The simulated reader's own settings, which hold whether plugins are on.
export const READER_SETTINGS_FILE = path.join('fs_', '.crosspoint', 'settings.json');

// Installs the plugin's files from `source`, the repository's by default, on
// the simulated SD card at `sdRoot`, the folder the simulator runs in. Its
// config.json gets `api` and `clientId` over the shipped one, so
// the default site and any other setting come along. As a plugin update does,
// it leaves the session file and the site the card keeps alone.
export function installPlugin(sdRoot, { api, clientId }, source = path.join(REPO_ROOT, 'litres.crosspoint-plugin')) {
  const target = path.join(sdRoot, PLUGIN_DIR);
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    if (entry.isFile() && entry.name !== 'config.json') copyFileSync(path.join(source, entry.name), path.join(target, entry.name));
  }
  const shipped = JSON.parse(readFileSync(path.join(source, 'config.json'), 'utf8'));
  writeFileSync(path.join(target, 'config.json'), JSON.stringify({ ...shipped, api, client_id: String(clientId) }) + '\n');
  return target;
}

// Turns plugins on in the simulated reader's settings at `sdRoot`, and hides
// Plugin Hub's install entry, keeping its other settings. Since CrossPoint
// 2.0.0, Settings > Connectivity > Plugins turns the plugin system on and
// off, and a reader without a settings file starts with it off: no Plugins on
// the home screen, and no card in the web UI. With plugins on and no Plugin
// Hub installed, the plugin picker lists an entry to install it first, ahead
// of Litres. A settings file that isn't a JSON object is replaced.
export function enablePlugins(sdRoot) {
  const file = path.join(sdRoot, READER_SETTINGS_FILE);
  let settings = {};
  try {
    const read = JSON.parse(readFileSync(file, 'utf8'));
    if (read && typeof read === 'object' && !Array.isArray(read)) settings = read;
  } catch {
    // Missing or unreadable: the reader starts from its defaults.
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ ...settings, pluginsEnabled: 1, pluginHubPromptHidden: 1 }, null, 2) + '\n');
  return file;
}

// Runs the steps in order and stops at the first that throws. Returns the
// exit status: 0 when every step passed, 1 otherwise.
export async function runSteps(steps, out = console.log) {
  for (const { name, run } of steps) {
    const start = Date.now();
    try {
      await run();
    } catch (err) {
      out(`FAIL  ${name}: ${err.message}`);
      return 1;
    }
    out(`PASS  ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  }
  return 0;
}
