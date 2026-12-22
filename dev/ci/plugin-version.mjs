// The plugin version rule: a change to a file in the plugin's folder other
// than its READMEs needs the next version after the base's in manifest.json.
// See docs/development.md, "Plugin versions" and "Continuous integration".
import { git } from './git.mjs';

export const PLUGIN_DIR = 'litres.crosspoint-plugin/';
export const READMES = ['litres.crosspoint-plugin/README.md', 'litres.crosspoint-plugin/README.ru.md'];
export const MANIFEST = 'litres.crosspoint-plugin/manifest.json';

// The changed paths that need a new version.
export function countedFiles(paths) {
  return paths.filter((file) => file.startsWith(PLUGIN_DIR) && !READMES.includes(file));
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
// changed, through `versions()`, which returns `{ base, head }`. A base of null
// has no manifest, so there is no version to come after.
export function pluginVersionVerdict({ changed, baseRef, versions }) {
  const files = countedFiles(changed);
  if (files.length === 0) {
    return { ok: true, lines: [`No file under ${PLUGIN_DIR} other than its READMEs changed since ${baseRef}.`] };
  }
  const { base, head } = versions();
  const listed = files.map((file) => '  ' + file);
  if (base === null) {
    return { ok: true, lines: [`${baseRef} has no ${MANIFEST}, so the version, ${head}, has none to come after.`] };
  }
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

// The plugin's files that changed between the merge base with `base` and HEAD. With --no-renames, a moved file counts under both names.
export function changedPluginFiles(base, cwd) {
  const mergeBase = git(['merge-base', base, 'HEAD'], cwd).trim();
  return git(['diff', '--name-only', '--no-renames', '-z', mergeBase, 'HEAD', '--', PLUGIN_DIR], cwd)
    .split('\0')
    .filter(Boolean);
}

// Whether `ref` has the plugin's manifest. A ref git doesn't know throws.
export function hasManifest(ref, cwd) {
  return git(['ls-tree', '--name-only', '--full-tree', ref, '--', MANIFEST], cwd).trim() !== '';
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
    versions: () => ({ base: hasManifest(base, cwd) ? manifestVersion(base, cwd) : null, head: manifestVersion('HEAD', cwd) }),
  });
}
