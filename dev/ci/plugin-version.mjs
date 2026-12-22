// The plugin version rule: a change to a file under litres/ other than its
// README needs the next version after the base's in litres/manifest.json.
// See docs/development.md, "Plugin versions" and "Continuous integration".
import { git } from './git.mjs';

export const PLUGIN_DIR = 'litres/';
export const README = 'litres/README.md';
export const MANIFEST = 'litres/manifest.json';

// The changed paths that need a new version.
export function countedFiles(paths) {
  return paths.filter((file) => file.startsWith(PLUGIN_DIR) && file !== README);
}

// MAJOR.MINOR.PATCH as three numbers, or null for any other form: digits
// only, without leading zeros, as test/manifest.test.mjs enforces.
export function parseVersion(text) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(String(text));
  return match ? match.slice(1).map(Number) : null;
}

// The three versions one step above `version`: PATCH, MINOR and MAJOR.
export function nextVersions(version) {
  const [major, minor, patch] = parseVersion(version);
  return [`${major}.${minor}.${patch + 1}`, `${major}.${minor + 1}.0`, `${major + 1}.0.0`];
}

// The rule on its own. `changed` lists the paths that changed since the
// merge base with `baseRef`. The versions are read only when a counted file
// changed, through `versions()`, which returns `{ base, head }`.
export function pluginVersionVerdict({ changed, baseRef, versions }) {
  const files = countedFiles(changed);
  if (files.length === 0) {
    return { ok: true, lines: [`No file under ${PLUGIN_DIR} other than ${README} changed since ${baseRef}.`] };
  }
  const { base, head } = versions();
  const listed = files.map((file) => '  ' + file);
  if (!parseVersion(base)) {
    return { ok: false, lines: [`${MANIFEST} on ${baseRef} has the version "${base}", which isn't MAJOR.MINOR.PATCH.`] };
  }
  const next = nextVersions(base);
  if (next.includes(head)) {
    const part = ['PATCH', 'MINOR', 'MAJOR'][next.indexOf(head)];
    return {
      ok: true,
      lines: [`${files.length} plugin file(s) changed, and the version goes from ${base} to ${head}, the next ${part}.`],
    };
  }
  return {
    ok: false,
    lines: [
      `These files under ${PLUGIN_DIR} changed since ${baseRef}:`,
      ...listed,
      `The version is ${head} here and ${base} on ${baseRef}. A change to the plugin needs the next version:`,
      `${next[0]}, ${next[1]} or ${next[2]}. See "Plugin versions" in docs/development.md.`,
    ],
  };
}

// The files under litres/ that changed between the merge base with `base`
// and HEAD. With --no-renames, a moved file counts under both names.
export function changedPluginFiles(base, cwd) {
  const mergeBase = git(['merge-base', base, 'HEAD'], cwd).trim();
  return git(['diff', '--name-only', '--no-renames', '-z', mergeBase, 'HEAD', '--', PLUGIN_DIR], cwd)
    .split('\0')
    .filter(Boolean);
}

export function manifestVersion(ref, cwd) {
  let manifest;
  try {
    manifest = JSON.parse(git(['show', `${ref}:${MANIFEST}`], cwd));
  } catch (err) {
    throw new Error(`Can't read ${MANIFEST} at ${ref}: ${err.message.trim()}`);
  }
  return String(manifest.version);
}

export function checkPluginVersion({ base = 'origin/main', cwd = process.cwd() } = {}) {
  return pluginVersionVerdict({
    changed: changedPluginFiles(base, cwd),
    baseRef: base,
    versions: () => ({ base: manifestVersion(base, cwd), head: manifestVersion('HEAD', cwd) }),
  });
}
