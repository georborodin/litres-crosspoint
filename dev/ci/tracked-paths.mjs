// Every tracked file sits under one of the project's own top-level entries.
// Adding an entry is a deliberate edit to TOP_LEVEL in the same pull request.
import { git } from './git.mjs';

export const TOP_LEVEL = ['.claude', '.github', 'dev', 'docs', 'litres.crosspoint-plugin', 'openspec', 'test', 'LICENSE', 'README.md', 'package.json'];

// The most stray files a failure names; it counts the rest.
export const MAX_NAMED = 20;

export function strayFiles(paths) {
  return paths.filter((file) => !TOP_LEVEL.includes(file.split('/')[0]));
}

export function trackedPathsVerdict(paths) {
  const stray = strayFiles(paths);
  if (stray.length === 0) return { ok: true, lines: [`All ${paths.length} tracked files are under the project's paths.`] };
  const named = stray.slice(0, MAX_NAMED).map((file) => '  ' + file);
  const rest = stray.length - named.length;
  return {
    ok: false,
    lines: [
      `${stray.length} tracked file(s) outside the project's paths:`,
      ...named,
      ...(rest > 0 ? [`  and ${rest} more`] : []),
      `The project's top-level paths are ${TOP_LEVEL.join(', ')}.`,
      'To add one, add it to TOP_LEVEL in dev/ci/tracked-paths.mjs.',
    ],
  };
}

export function checkTrackedPaths({ cwd = process.cwd() } = {}) {
  return trackedPathsVerdict(git(['ls-files', '-z'], cwd).split('\0').filter(Boolean));
}
