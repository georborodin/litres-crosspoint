// npm run simulator:setup: fetches the pinned firmware and simulator into the
// cache outside the repository, applies the fixes they need, and builds the
// simulator. Safe to run again: it reuses what is already at the pins.
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import {
  FIRMWARE_COMMIT,
  FIRMWARE_REPO,
  PATCH_FILES,
  PLATFORMIO_VERSION,
  PYTHON_VERSION,
  SIMULATOR_COMMIT,
  SIMULATOR_REPO,
  cacheDir,
  layout,
  missingPrerequisites,
  sampleFor,
  simulatorEnvironment,
} from './lib.mjs';

function git(args, cwd) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed in ${cwd}:\n${result.stderr}`);
  return result.stdout.trim();
}

// A checkout of exactly `commit`, fetched at depth 1. The setup owns these
// checkouts: moving a pin discards local edits in them.
function checkout(dir, repo, commit, submodules = []) {
  const label = `${repo} at ${commit.slice(0, 7)}`;
  const current = existsSync(path.join(dir, '.git')) ? git(['rev-parse', 'HEAD'], dir) : null;
  if (current === commit) {
    console.log(`${label}: already there`);
  } else {
    console.log(`${label}: fetching`);
    mkdirSync(dir, { recursive: true });
    if (current === null) {
      git(['init', '-q'], dir);
      git(['remote', 'add', 'origin', `https://github.com/${repo}.git`], dir);
    }
    git(['fetch', '-q', '--depth', '1', 'origin', commit], dir);
    git(['checkout', '-q', '--force', '--detach', commit], dir);
  }
  for (const submodule of submodules) git(['submodule', 'update', '-q', '--init', '--depth', '1', submodule], dir);
}

// Applies the patch unless it is already applied.
function applyPatch(dir, patch) {
  const applied = spawnSync('git', ['apply', '--check', '--reverse', patch], { cwd: dir, stdio: 'ignore' }).status === 0;
  if (applied) return console.log(`${path.basename(patch)}: already applied`);
  git(['apply', patch], dir);
  console.log(`${path.basename(patch)}: applied`);
}

function build(paths) {
  console.log(`Building the simulator (the first build takes a few minutes); log: ${paths.buildLog}`);
  const log = openSync(paths.buildLog, 'w');
  const result = spawnSync('uvx', [
    '--python', PYTHON_VERSION, '--from', 'platformio==' + PLATFORMIO_VERSION, 'pio', 'run', '-e', 'simulator',
  ], { cwd: paths.firmware, env: { ...process.env, PLATFORMIO_CORE_DIR: paths.platformio }, stdio: ['ignore', log, log] });
  closeSync(log);
  if (result.status !== 0 || !existsSync(paths.binary)) {
    const tail = readFileSync(paths.buildLog, 'utf8').trimEnd().split('\n').slice(-20).join('\n');
    throw new Error(`the build failed; the end of ${paths.buildLog}:\n${tail}`);
  }
  console.log(`Simulator built: ${paths.binary}`);
}

const missing = missingPrerequisites();
if (missing.length) {
  console.error('The simulator setup needs:');
  for (const tool of missing) console.error(`  ${tool.name}: ${tool.install}`);
  process.exit(2);
}

const paths = layout(cacheDir());
try {
  console.log(`Simulator cache: ${paths.root}`);
  checkout(paths.firmware, FIRMWARE_REPO, FIRMWARE_COMMIT, ['freeink-sdk']);
  checkout(paths.simulator, SIMULATOR_REPO, SIMULATOR_COMMIT);
  for (const patch of PATCH_FILES) applyPatch(paths.simulator, patch);
  const sample = readFileSync(path.join(paths.simulator, sampleFor()), 'utf8');
  writeFileSync(path.join(paths.firmware, 'platformio.local.ini'), simulatorEnvironment(sample, paths.simulator));
  build(paths);
} catch (err) {
  console.error('Simulator setup failed: ' + err.message);
  process.exit(1);
}
