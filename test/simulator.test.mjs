// The simulator tooling's offline parts. Building and running the simulator
// itself is never part of npm test.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  FIRMWARE_COMMIT,
  PREREQUISITES,
  SIMULATOR_COMMIT,
  cacheDir,
  layout,
  missingPrerequisites,
  sampleFor,
  simulatorEnvironment,
} from '../dev/simulator/lib.mjs';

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
  assert.equal(cacheDir({}, '/home/dev'), '/home/dev/.cache/litres-sd-plugin/simulator');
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

test('the build environment points at the local simulator and adds the sys/time.h include', () => {
  const env = simulatorEnvironment(SAMPLE, '/cache/simulator');
  assert.match(env, /^; Written by npm run simulator:setup/);
  assert.match(env, /\n\[env:simulator\]\n/);
  assert.doesNotMatch(env, /simulator_x3/);
  assert.match(env, /\n {2}simulator=symlink:\/\/\/cache\/simulator\n/);
  assert.match(env, /\n {2}pre:\/cache\/simulator\/skip_device_content_protection\.py\n/);
  assert.match(env, /\n {2}-DSIMULATOR\n {2}; The simulator's esp_sntp\.h shim .*\n {2}-include sys\/time\.h\n {2}-DFREEINK_DEVICE_X4=1\n/);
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
