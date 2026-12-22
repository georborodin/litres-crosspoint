// The firmware watch's rules, apart from GitHub: which CrossPoint releases
// are past the pinned firmware, which files the re-check diffs, and the issue
// each release gets. See docs/development.md, "Re-checking against newer
// firmware", and design decision 9 of add-ci.

export const LABEL = 'firmware-release';
export const TITLE_PREFIX = 'Check the plugin against CrossPoint ';
export const RECHECK_HEADING = '### Re-checking against newer firmware';
export const SDK_PATH = 'freeink-sdk';

// ---------------------------------------------------------------------------
// Versions from release tags.

// A tag such as `2.1.0`, `v1.5.0`, `2.0.0rc`, `v1.5.0-rc-4` or `2.2.0-rc.1`:
// an optional `v`, three numbers, and an optional pre-release suffix that
// starts with a letter. Null for any other tag.
export function parseTag(tag) {
  const match = /^[vV]?(\d+)\.(\d+)\.(\d+)(?:[-.]?([A-Za-z][0-9A-Za-z.-]*))?$/.exec(tag);
  if (!match) return null;
  return { numbers: match.slice(1, 4).map(Number), pre: match[4] ?? null };
}

// The tag as the issue's title names it: without a leading `v`.
export const versionName = (tag) => tag.replace(/^[vV](?=\d)/, '');

// Text with its runs of digits compared as numbers: `rc-4` before `rc-10`.
function compareNatural(a, b) {
  const chunks = (text) => text.match(/\d+|\D+/g) ?? [];
  const [x, y] = [chunks(a), chunks(b)];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    const bothNumbers = /^\d/.test(x[i]) && /^\d/.test(y[i]);
    return bothNumbers ? Number(x[i]) - Number(y[i]) : x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length;
}

// Negative when version `a` is older than `b`. A pre-release comes before the
// release with the same numbers.
export function compareVersions(a, b) {
  for (let i = 0; i < 3; i++) if (a.numbers[i] !== b.numbers[i]) return a.numbers[i] - b.numbers[i];
  if (a.pre === b.pre) return 0;
  if (a.pre === null) return 1;
  if (b.pre === null) return -1;
  return compareNatural(a.pre, b.pre);
}

// ---------------------------------------------------------------------------
// Which releases count.

const CONTAINED = new Set(['behind', 'identical']);

// The releases past the pin, oldest first, and the newest release the pin
// contains. `releases` are `{ tag, prerelease, draft, publishedAt }`.
// `compare(release)` resolves the release's tag to its commit and compares
// the pin with it: `{ sha, status, aheadBy }`, with GitHub's status. Releases
// are compared from the highest version down, and the walk stops at the first
// the pin contains: nothing at or below it counts. A tag that isn't a version
// is compared too, since nothing orders it.
export async function releasesPastPin(releases, compare) {
  const published = releases.filter((release) => !release.draft);
  const versioned = published
    .filter((release) => parseTag(release.tag))
    .sort((a, b) => compareVersions(parseTag(b.tag), parseTag(a.tag)));
  const past = [];
  let contained = null;
  for (const release of versioned) {
    const comparison = await compare(release);
    if (CONTAINED.has(comparison.status)) {
      contained = { ...release, ...comparison };
      break;
    }
    if (comparison.aheadBy > 0) past.push({ ...release, ...comparison });
  }
  for (const release of published.filter((release) => !parseTag(release.tag))) {
    const comparison = await compare(release);
    if (!CONTAINED.has(comparison.status) && comparison.aheadBy > 0) past.push({ ...release, ...comparison });
  }
  past.sort((a, b) => (a.publishedAt < b.publishedAt ? -1 : a.publishedAt > b.publishedAt ? 1 : 0));
  return { past, contained };
}

// ---------------------------------------------------------------------------
// Issues.

export const issueTitle = (tag) => TITLE_PREFIX + versionName(tag);

// The versions that already have an issue, from the titles of the issues
// labelled firmware-release, open or closed, with or without a `v`.
export function versionsWithIssues(titles) {
  return new Set(titles.filter((title) => title.startsWith(TITLE_PREFIX)).map((title) => versionName(title.slice(TITLE_PREFIX.length).trim())));
}

export const needsIssue = (release, withIssues) => !withIssues.has(versionName(release.tag));

// ---------------------------------------------------------------------------
// The files the re-check diffs, from docs/development.md.

// The section's text, up to the next heading of its level or above.
function recheckSection(docs) {
  const start = docs.indexOf(RECHECK_HEADING + '\n');
  if (start < 0) throw new Error(`docs/development.md has no "${RECHECK_HEADING.replace(/^#+ /, '')}" section.`);
  const rest = docs.slice(start + RECHECK_HEADING.length);
  const end = rest.search(/\n#{1,3} /);
  return end < 0 ? rest : rest.slice(0, end);
}

// The paths that the re-check's two diff commands name: `git diff <pin>
// <tag> -- <files>` for the firmware, where `freeink-sdk` stands for the
// submodule, and `git -C freeink-sdk diff <old> <new> -- <files>` for the SDK.
export function watchedFiles(docs) {
  const section = recheckSection(docs);
  const commands = [...section.matchAll(/```(?:bash|sh)?\n([\s\S]*?)```/g)]
    .flatMap((block) => block[1].replace(/\\\n/g, ' ').split('\n'))
    .map((line) => line.trim());
  const pathsAfterDashes = (line) => line.split(/\s+--\s+/)[1]?.split(/\s+/).filter(Boolean) ?? [];
  const firmware = commands.filter((line) => /^git diff\s/.test(line)).flatMap(pathsAfterDashes);
  const sdk = commands.filter((line) => new RegExp(`^git -C ${SDK_PATH} diff\\s`).test(line)).flatMap(pathsAfterDashes);
  const where = '"Re-checking against newer firmware" in docs/development.md';
  if (firmware.length === 0) throw new Error(`Found no \`git diff <pin> <tag> -- <files>\` command in ${where}.`);
  if (sdk.length === 0) throw new Error(`Found no \`git -C ${SDK_PATH} diff <old> <new> -- <files>\` command in ${where}.`);
  return { firmware: firmware.filter((file) => file !== SDK_PATH), sdk, submodule: firmware.includes(SDK_PATH) };
}

// The watched files that differ between two file trees, each a Map from path
// to blob SHA: changed, added or removed. A file in neither tree is left out.
export function changedFiles(before, after, files) {
  const changes = [];
  for (const file of files) {
    const [was, is] = [before.get(file), after.get(file)];
    if (was === is) continue;
    changes.push({ file, change: was === undefined ? 'added' : is === undefined ? 'removed' : 'changed' });
  }
  return changes;
}

// ---------------------------------------------------------------------------
// The issue's body.

// Text as an inline code span that its own backticks can't close.
export function codeSpan(text) {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return fence + pad + text + pad + fence;
}

const short = (sha) => sha.slice(0, 7);
const listChanges = (changes) =>
  changes.map(({ file, change }) => `- \`${file}\`${change === 'changed' ? '' : ` (${change})`}`).join('\n');

function diffCommand(prefix, from, to, files) {
  return [`${prefix} ${from} ${to} -- \\`, ...files.map((file, i) => `  ${file}${i < files.length - 1 ? ' \\' : ''}`)].join('\n');
}

// The issue for one release. Only the tag comes from the release's own text,
// as a code span. The commands name commits, never the tag.
export function issueBody({ release, pin, firmwareRepo, docsUrl, watched, firmwareChanges, sdk }) {
  const tagUrl = `https://github.com/${firmwareRepo}/releases/tag/${encodeURIComponent(release.tag)}`;
  const compareUrl = `https://github.com/${firmwareRepo}/compare/${pin}...${release.sha}`;
  const kind = release.prerelease ? 'a pre-release' : 'a release';
  const lines = [
    `CrossPoint published ${codeSpan(release.tag)}, ${kind}, on ${release.publishedAt.slice(0, 10)}: ${tagUrl}`,
    '',
    `Its commit, \`${release.sha}\`, has ${release.aheadBy} commit(s) that the pinned firmware, \`${short(pin)}\` ` +
      `(\`FIRMWARE_COMMIT\` in \`test/harness/firmware.mjs\`), lacks: ${compareUrl}`,
    '',
    '## Firmware files the re-check diffs',
    '',
    firmwareChanges.length > 0 ? `Changed since the pin:\n\n${listChanges(firmwareChanges)}` : 'None of them changed since the pin.',
    '',
    '## freeink-sdk',
    '',
  ];
  const sdkMoved = Boolean(sdk.before && sdk.after && sdk.before !== sdk.after);
  if (sdk.before === sdk.after) {
    lines.push(sdk.before ? `The submodule didn't move: it is at \`${short(sdk.before)}\` in both.` : 'Neither commit has the submodule.');
  } else if (!sdkMoved) {
    lines.push(sdk.before ? `The release has no submodule; the pin has it at \`${short(sdk.before)}\`.` : `The release adds the submodule, at \`${short(sdk.after)}\`.`);
  } else {
    lines.push(`The submodule moved from \`${short(sdk.before)}\` to \`${short(sdk.after)}\`.`, '');
    lines.push(sdk.changes.length > 0 ? `Its watched files that changed:\n\n${listChanges(sdk.changes)}` : 'None of its watched files changed.');
  }
  const commands = [
    'git clone --recurse-submodules https://github.com/' + firmwareRepo + '.git /tmp/crosspoint',
    'cd /tmp/crosspoint',
    diffCommand('git diff', pin, release.sha, [...watched.firmware, ...(watched.submodule ? [SDK_PATH] : [])]),
  ];
  if (sdkMoved) commands.push(diffCommand(`git -C ${SDK_PATH} diff`, sdk.before, sdk.after, watched.sdk));
  lines.push(
    '',
    '## Re-check',
    '',
    '```bash',
    ...commands,
    '```',
    '',
    `Then follow [Re-checking against newer firmware](${docsUrl}). Move the pin to this release's commit in a ` +
      'pull request that references this issue. To skip this release, close the issue: the watch opens no other for it.',
  );
  return lines.join('\n') + '\n';
}
