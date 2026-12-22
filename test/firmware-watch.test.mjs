// The firmware watch, offline: GitHub's answers are recorded from
// crosspoint-reader/crosspoint-reader on 2026-12-22, or made up after them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { LABEL_SPEC, runWatch } from '../dev/firmware-watch/run.mjs';
import {
  LABEL,
  changedFiles,
  codeSpan,
  compareVersions,
  issueBody,
  issueTitle,
  needsIssue,
  parseTag,
  releasesPastPin,
  versionName,
  versionsWithIssues,
  watchedFiles,
} from '../dev/firmware-watch/watch.mjs';
import { FIRMWARE_REPO } from './harness/firmware.mjs';
import { entries, topLevelBlock, unpinnedActions, workflowProblems } from './workflow-text.mjs';

const root = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');

const OLD_PIN = '83f9cc0583f9792817e6fb3f76277f8d12ac63e8';
const PIN_2_1_0 = '67cd59b8ee37008f0d766fd36ee4be4cebf0fb50';
const sha = (n) => n.toString(16).padStart(40, '0');

// Releases as GitHub listed them, newest first, with each tag's commit and
// the comparison from the old pin, 83f9cc0.
const RELEASES = [
  { tag: '2.1.0', prerelease: false, draft: false, publishedAt: '2026-12-15T06:41:05Z', sha: PIN_2_1_0, status: 'ahead', aheadBy: 301 },
  { tag: '2.1.0rc', prerelease: true, draft: false, publishedAt: '2026-11-25T21:16:54Z', sha: sha(0x210c), status: 'ahead', aheadBy: 231 },
  { tag: '2.0.0', prerelease: false, draft: false, publishedAt: '2026-11-01T13:52:36Z', sha: '42d58daaabcf469a2e5e1ba871714fb9dcf51d29', status: 'ahead', aheadBy: 124 },
  { tag: '2.0.0rc', prerelease: true, draft: false, publishedAt: '2026-10-19T18:05:23Z', sha: sha(0x200c), status: 'ahead', aheadBy: 35 },
  { tag: '1.6.5', prerelease: false, draft: false, publishedAt: '2026-09-27T09:22:02Z', sha: sha(0x165), status: 'behind', aheadBy: 0 },
  { tag: '1.6.5rc', prerelease: true, draft: false, publishedAt: '2026-09-14T12:34:59Z', sha: sha(0x165c), status: 'behind', aheadBy: 0 },
  { tag: '1.6.0', prerelease: false, draft: false, publishedAt: '2026-09-05T18:23:07Z', sha: sha(0x160), status: 'behind', aheadBy: 0 },
  { tag: 'v1.5.0', prerelease: false, draft: false, publishedAt: '2026-08-07T07:37:22Z', sha: sha(0x150), status: 'behind', aheadBy: 0 },
  { tag: 'v1.5.0-rc-4', prerelease: true, draft: false, publishedAt: '2026-07-23T20:33:16Z', sha: sha(0x1504), status: 'diverged', aheadBy: 1 },
];

// A comparison function over a table of releases, which records each tag it
// was asked about.
function comparer(table) {
  const asked = [];
  const compare = async (release) => {
    asked.push(release.tag);
    const { sha: commit, status, aheadBy } = table.find((r) => r.tag === release.tag);
    return { sha: commit, status, aheadBy };
  };
  return { compare, asked };
}

const listed = (table) => table.map(({ tag, prerelease, draft, publishedAt }) => ({ tag, prerelease, draft, publishedAt }));
const tags = (releases) => releases.map((release) => release.tag);

// ---------------------------------------------------------------------------
// Versions from tags.

test('tags read as versions with or without a v, and with each kind of pre-release suffix', () => {
  assert.deepEqual(parseTag('2.1.0'), { numbers: [2, 1, 0], pre: null });
  assert.deepEqual(parseTag('v1.5.0'), { numbers: [1, 5, 0], pre: null });
  assert.deepEqual(parseTag('2.0.0rc'), { numbers: [2, 0, 0], pre: 'rc' });
  assert.deepEqual(parseTag('v1.5.0-rc-4'), { numbers: [1, 5, 0], pre: 'rc-4' });
  assert.deepEqual(parseTag('2.2.0-rc.1'), { numbers: [2, 2, 0], pre: 'rc.1' });
  assert.deepEqual(parseTag('V2.0.10'), { numbers: [2, 0, 10], pre: null });
  for (const tag of ['nightly', '2.0', '2.0.0.1', 'release-2.0.0', '2.0.0-', '']) assert.equal(parseTag(tag), null, tag);
  assert.equal(versionName('v1.5.0-rc-4'), '1.5.0-rc-4');
  assert.equal(versionName('2.0.0rc'), '2.0.0rc');
  assert.equal(versionName('vintage'), 'vintage');
});

test('a pre-release comes before its release, and versions compare by their numbers', () => {
  const shuffled = ['2.1.0', 'v1.5.0', '2.0.0rc', '1.6.5', 'v1.5.0-rc-4', '2.1.0rc', '1.6.0', '2.0.0', '1.6.5rc', '2.0.10', '2.0.9'];
  const sorted = [...shuffled].sort((a, b) => compareVersions(parseTag(a), parseTag(b)));
  assert.deepEqual(sorted, ['v1.5.0-rc-4', 'v1.5.0', '1.6.0', '1.6.5rc', '1.6.5', '2.0.0rc', '2.0.0', '2.0.9', '2.0.10', '2.1.0rc', '2.1.0']);
  const pre = (tag) => parseTag(tag);
  assert.ok(compareVersions(pre('2.2.0-rc-4'), pre('2.2.0-rc-10')) < 0);
  assert.ok(compareVersions(pre('2.2.0-rc.1'), pre('2.2.0-rc.2')) < 0);
  assert.ok(compareVersions(pre('2.2.0rc'), pre('2.2.0rc2')) < 0);
  assert.equal(compareVersions(pre('v2.2.0'), pre('2.2.0')), 0);
});

// ---------------------------------------------------------------------------
// Which releases count.

test('at the old pin, the four plugin releases count, oldest first, and the walk stops at 1.6.5', async () => {
  const { compare, asked } = comparer(RELEASES);
  const { past, contained } = await releasesPastPin(listed(RELEASES), compare);
  assert.deepEqual(tags(past), ['2.0.0rc', '2.0.0', '2.1.0rc', '2.1.0']);
  assert.equal(contained.tag, '1.6.5');
  // Nothing below the newest release the pin contains is compared, so the
  // diverged v1.5.0-rc-4 never counts.
  assert.deepEqual(asked, ['2.1.0', '2.1.0rc', '2.0.0', '2.0.0rc', '1.6.5']);
  assert.equal(past[0].sha, sha(0x200c));
  assert.equal(past[3].aheadBy, 301);
});

test('at 2.1.0\'s commit, one comparison settles it: nothing counts', async () => {
  const table = RELEASES.map((r) => ({ ...r, status: r.tag === '2.1.0' ? 'identical' : r.tag === 'v1.5.0-rc-4' ? 'diverged' : 'behind',
    aheadBy: r.tag === 'v1.5.0-rc-4' ? 1 : 0 }));
  const { compare, asked } = comparer(table);
  const { past, contained } = await releasesPastPin(listed(table), compare);
  assert.deepEqual(past, []);
  assert.equal(contained.tag, '2.1.0');
  assert.deepEqual(asked, ['2.1.0']);
});

test('an older pre-release off the pin\'s line doesn\'t count, while a diverged newer release does', async () => {
  const table = [
    { tag: '2.1.1', prerelease: false, draft: false, publishedAt: '2026-12-30T00:00:00Z', sha: sha(0x211), status: 'diverged', aheadBy: 2 },
    ...RELEASES.map((r) => ({ ...r, status: r.tag === '2.1.0' ? 'identical' : r.status === 'diverged' ? 'diverged' : 'behind' })),
  ];
  const { past } = await releasesPastPin(listed(table), comparer(table).compare);
  assert.deepEqual(tags(past), ['2.1.1']);
});

test('a pin that contains no listed release counts every release with commits past it', async () => {
  const table = RELEASES.filter((r) => r.status !== 'behind');
  const { past, contained } = await releasesPastPin(listed(table), comparer(table).compare);
  assert.equal(contained, null);
  assert.deepEqual(tags(past), ['v1.5.0-rc-4', '2.0.0rc', '2.0.0', '2.1.0rc', '2.1.0']);
});

test('drafts are left out, and a tag that isn\'t a version counts when it has commits past the pin', async () => {
  const table = [
    { tag: '2.2.0', prerelease: false, draft: true, publishedAt: null, sha: sha(0x220), status: 'ahead', aheadBy: 9 },
    { tag: 'nightly', prerelease: true, draft: false, publishedAt: '2026-12-20T00:00:00Z', sha: sha(0xa), status: 'ahead', aheadBy: 3 },
    { tag: 'old-nightly', prerelease: true, draft: false, publishedAt: '2026-01-01T00:00:00Z', sha: sha(0xb), status: 'behind', aheadBy: 0 },
    { tag: '2.1.0', prerelease: false, draft: false, publishedAt: '2026-12-15T06:41:05Z', sha: PIN_2_1_0, status: 'identical', aheadBy: 0 },
  ];
  const { compare, asked } = comparer(table);
  const { past } = await releasesPastPin(listed(table), compare);
  assert.deepEqual(tags(past), ['nightly']);
  assert.ok(!asked.includes('2.2.0'), 'a draft is never compared');
});

test('with the pin at v2.2.0, a release tagged 2.2.1 counts, and its title has no v', async () => {
  const table = [
    { tag: '2.2.1', prerelease: false, draft: false, publishedAt: '2027-02-01T00:00:00Z', sha: sha(0x221), status: 'ahead', aheadBy: 4 },
    { tag: 'v2.2.0', prerelease: false, draft: false, publishedAt: '2027-01-15T00:00:00Z', sha: sha(0x220), status: 'identical', aheadBy: 0 },
  ];
  const { past } = await releasesPastPin(listed(table), comparer(table).compare);
  assert.deepEqual(tags(past), ['2.2.1']);
  assert.equal(issueTitle('2.2.1'), 'Check the plugin against CrossPoint 2.2.1');
  assert.equal(issueTitle('v2.2.0'), 'Check the plugin against CrossPoint 2.2.0');
});

test('a pre-release and its release both past the pin each count, the pre-release first', async () => {
  const table = [
    { tag: '2.2.0', prerelease: false, draft: false, publishedAt: '2027-01-15T00:00:00Z', sha: sha(0x220), status: 'ahead', aheadBy: 40 },
    { tag: '2.2.0rc', prerelease: true, draft: false, publishedAt: '2027-01-02T00:00:00Z', sha: sha(0x22c), status: 'ahead', aheadBy: 30 },
    { tag: '2.1.0', prerelease: false, draft: false, publishedAt: '2026-12-15T06:41:05Z', sha: PIN_2_1_0, status: 'identical', aheadBy: 0 },
  ];
  const { past } = await releasesPastPin(listed(table), comparer(table).compare);
  assert.deepEqual(tags(past), ['2.2.0rc', '2.2.0']);
});

test('a release with an issue, open or closed, with or without a v in its title, gets no other', () => {
  const titles = ['Check the plugin against CrossPoint v2.2.0', 'Check the plugin against CrossPoint 2.1.0rc', 'Unrelated'];
  const withIssues = versionsWithIssues(titles);
  assert.equal(needsIssue({ tag: '2.2.0' }, withIssues), false);
  assert.equal(needsIssue({ tag: 'v2.1.0rc' }, withIssues), false);
  assert.equal(needsIssue({ tag: '2.2.1' }, withIssues), true);
});

// ---------------------------------------------------------------------------
// The watched files, from docs/development.md.

const RECHECK = '### Re-checking against newer firmware';

test('the watched files are the ones the re-check\'s diff commands name', () => {
  const docs = read('docs/development.md');
  const watched = watchedFiles(docs);
  const start = docs.indexOf(RECHECK);
  const section = docs.slice(start, docs.indexOf('\n## ', start));
  assert.ok(watched.firmware.length > 0 && watched.sdk.length > 0);
  assert.equal(watched.submodule, true, 'the firmware diff names the freeink-sdk submodule');
  assert.ok(!watched.firmware.includes('freeink-sdk'));
  for (const file of [...watched.firmware, ...watched.sdk]) {
    assert.match(file, /^[\w./-]+\/[\w.-]+$/, 'a path: ' + file);
    assert.match(section, new RegExp(`^ {2}${file.replace(/[.]/g, '\\.')}(?: \\\\)?$`, 'm'), 'named in a diff command: ' + file);
  }
  // Every path line in the section's diff commands is watched.
  const listedLines = [...section.matchAll(/^ {2}([\w./-]+)(?: \\)?$/gm)].map((m) => m[1]);
  assert.deepEqual([...listedLines].sort(), [...watched.firmware, 'freeink-sdk', ...watched.sdk].sort());
});

test('a file added to the docs\' diff command is watched too, with no change to the watch', () => {
  const docs = read('docs/development.md');
  const [first] = watchedFiles(docs).firmware;
  const edited = docs.replace(`  ${first} \\\n`, `  ${first} \\\n  src/util/NewPluginThing.cpp \\\n`);
  assert.ok(watchedFiles(edited).firmware.includes('src/util/NewPluginThing.cpp'));
  const [firstSdk] = watchedFiles(docs).sdk;
  const sdkEdited = docs.replace(`  ${firstSdk} \\\n`, `  ${firstSdk} \\\n  libs/network/New.h \\\n`);
  assert.ok(watchedFiles(sdkEdited).sdk.includes('libs/network/New.h'));
});

test('without the diff commands or the section, the watch fails and names the section', () => {
  const docs = read('docs/development.md');
  const start = docs.indexOf(RECHECK);
  const end = docs.indexOf('\n## ', start);
  const withoutCommands = docs.slice(0, start) + RECHECK + '\n\nThe pin moves by hand.\n' + docs.slice(end);
  assert.throws(() => watchedFiles(withoutCommands), /no `git diff <pin> <tag> -- <files>` command in "Re-checking against newer firmware"/);
  const withoutSdk = docs.replace(/git -C freeink-sdk diff/, 'git -C freeink-sdk log');
  assert.throws(() => watchedFiles(withoutSdk), /no `git -C freeink-sdk diff <old> <new> -- <files>` command in "Re-checking against newer firmware"/);
  assert.throws(() => watchedFiles(docs.replace(RECHECK, '### Another heading')), /no "Re-checking against newer firmware" section/);
});

test('changed watched files are told apart from added and removed ones, and others are left out', () => {
  const before = new Map([['a.cpp', '1'], ['b.cpp', '2'], ['gone.inc', '3'], ['other.cpp', '4']]);
  const after = new Map([['a.cpp', '1'], ['b.cpp', '22'], ['new.h', '5'], ['other.cpp', '44']]);
  assert.deepEqual(changedFiles(before, after, ['a.cpp', 'b.cpp', 'gone.inc', 'new.h', 'nowhere.cpp']), [
    { file: 'b.cpp', change: 'changed' },
    { file: 'gone.inc', change: 'removed' },
    { file: 'new.h', change: 'added' },
  ]);
});

// ---------------------------------------------------------------------------
// The issue.

const WATCHED = {
  firmware: ['src/util/PluginHttp.cpp', 'src/network/html/shared/PluginHost.js.inc', 'lib/LibraryIndex/LibraryBuilder.cpp'],
  sdk: ['libs/network/SecureNet/include/ResumableFetch.h'],
  submodule: true,
};
const DOCS_URL = 'https://github.com/owner/repo/blob/main/docs/development.md#re-checking-against-newer-firmware';
const bodyFor = (release, overrides = {}) =>
  issueBody({
    release,
    pin: OLD_PIN,
    firmwareRepo: FIRMWARE_REPO,
    docsUrl: DOCS_URL,
    watched: WATCHED,
    firmwareChanges: [{ file: 'src/util/PluginHttp.cpp', change: 'changed' }, { file: 'src/network/html/shared/PluginHost.js.inc', change: 'removed' }],
    sdk: { before: '55032b48f9af99467039304bcd5f7a7fff1a6f6e', after: 'f588436f25c226d4d9e9de53ab042d1871a885ac',
      changes: [{ file: 'libs/network/SecureNet/include/ResumableFetch.h', change: 'changed' }] },
    ...overrides,
  });
const codeBlock = (body) => /```bash\n([\s\S]*?)```/.exec(body)[1];

test('the issue names the release, its commit and the comparison, lists the changed watched files, and gives the re-check', () => {
  const release = RELEASES[1];
  const body = bodyFor(release);
  assert.ok(body.includes('CrossPoint published `2.1.0rc`, a pre-release, on 2026-11-25'));
  assert.ok(body.includes(`https://github.com/${FIRMWARE_REPO}/releases/tag/2.1.0rc`));
  assert.ok(body.includes(`Its commit, \`${release.sha}\`, has 231 commit(s)`));
  assert.ok(body.includes(`https://github.com/${FIRMWARE_REPO}/compare/${OLD_PIN}...${release.sha}`));
  assert.ok(body.includes('- `src/util/PluginHttp.cpp`\n- `src/network/html/shared/PluginHost.js.inc` (removed)'));
  assert.ok(!body.includes('LibraryBuilder.cpp`\n'), 'an unchanged file isn\'t listed as changed');
  assert.ok(body.includes('The submodule moved from `55032b4` to `f588436`.'));
  assert.ok(body.includes('- `libs/network/SecureNet/include/ResumableFetch.h`'));
  const commands = codeBlock(body);
  assert.ok(commands.includes(`git diff ${OLD_PIN} ${release.sha} -- \\\n  src/util/PluginHttp.cpp \\\n`));
  assert.ok(commands.includes('  lib/LibraryIndex/LibraryBuilder.cpp \\\n  freeink-sdk\n'));
  assert.ok(commands.includes('git -C freeink-sdk diff 55032b48f9af99467039304bcd5f7a7fff1a6f6e f588436f25c226d4d9e9de53ab042d1871a885ac -- \\\n' +
    '  libs/network/SecureNet/include/ResumableFetch.h\n'));
  assert.ok(body.includes(`[Re-checking against newer firmware](${DOCS_URL})`));
  assert.ok(body.includes('pull request that references this issue'));
  assert.ok(bodyFor(RELEASES[0]).includes('`2.1.0`, a release,'));
});

test('with no watched file changed and the SDK where it was, the issue says so and still gives the re-check', () => {
  const body = bodyFor(RELEASES[0], {
    firmwareChanges: [],
    sdk: { before: '55032b48f9af99467039304bcd5f7a7fff1a6f6e', after: '55032b48f9af99467039304bcd5f7a7fff1a6f6e', changes: [] },
  });
  assert.ok(body.includes('None of them changed since the pin.'));
  assert.ok(body.includes('The submodule didn\'t move: it is at `55032b4` in both.'));
  assert.ok(codeBlock(body).includes(`git diff ${OLD_PIN} ${PIN_2_1_0} -- \\`));
  assert.ok(!codeBlock(body).includes('git -C freeink-sdk'));
  assert.ok(body.includes(`(${DOCS_URL})`));
});

test('a tag with shell or Markdown syntax shows as text, and the commands name only commits', () => {
  const tag = '2.2.0`$(touch /tmp/pwned)`<b>';
  const release = { tag, prerelease: false, publishedAt: '2027-01-01T00:00:00Z', sha: sha(0x220), aheadBy: 3 };
  const body = bodyFor(release);
  assert.ok(body.includes('CrossPoint published ``2.2.0`$(touch /tmp/pwned)`<b>``, a release'));
  assert.ok(body.includes('/releases/tag/' + encodeURIComponent(tag)));
  assert.ok(!codeBlock(body).includes('touch') && !codeBlock(body).includes('2.2.0'));
  assert.equal(codeSpan('`edge`'), '`` `edge` ``');
  assert.equal(codeSpan('plain'), '`plain`');
});

// ---------------------------------------------------------------------------
// A whole run, with GitHub replaced by recorded answers.

function fakeGitHub({ table = RELEASES, titles = [], labels = [LABEL] } = {}) {
  const calls = [];
  const trees = {
    [OLD_PIN]: new Map([['src/util/PluginHttp.cpp', 'p1'], ['src/network/html/shared/PluginHost.js.inc', 'h1'],
      ['lib/LibraryIndex/LibraryBuilder.cpp', 'l1'], ['freeink-sdk', '55032b48f9af99467039304bcd5f7a7fff1a6f6e']]),
    '55032b48f9af99467039304bcd5f7a7fff1a6f6e': new Map([['libs/network/SecureNet/include/ResumableFetch.h', 'r1']]),
    f588436f25c226d4d9e9de53ab042d1871a885ac: new Map([['libs/network/SecureNet/include/ResumableFetch.h', 'r2']]),
  };
  const github = {
    releases: async () => listed(table).map((release) => ({ ...release, notes: 'Release notes that stay on GitHub' })),
    commitOf: async (repo, tag) => table.find((r) => r.tag === tag).sha,
    compare: async (repo, base, head) => {
      const { status, aheadBy } = table.find((r) => r.sha === head);
      return { status, aheadBy };
    },
    tree: async (repo, commit) =>
      trees[commit] ?? new Map([['src/util/PluginHttp.cpp', 'p2'], ['lib/LibraryIndex/LibraryBuilder.cpp', 'l1'],
        ['freeink-sdk', 'f588436f25c226d4d9e9de53ab042d1871a885ac']]),
    submoduleRepo: async () => 'Free-Ink/freeink-sdk',
    thisRepo: async () => ({ fullName: 'owner/repo', defaultBranch: 'main' }),
    issueTitles: async (label) => (calls.push(['issueTitles', label]), titles),
    labels: async () => labels,
    createLabel: async (label) => calls.push(['createLabel', label]),
    createIssue: async (issue) => (calls.push(['createIssue', issue]), { number: 100 + calls.length, url: 'https://example.invalid' }),
  };
  return { github, calls };
}

const docs = read('docs/development.md');

// A re-check that names the files the recorded trees below hold, as the docs
// did at the old pin, so these runs don't depend on the files the real docs
// list today.
const RECORDED_DOCS = [
  RECHECK,
  '',
  '```bash',
  'git diff 83f9cc0 2.2.0 -- \\',
  '  src/util/PluginHttp.cpp \\',
  '  src/network/html/shared/PluginHost.js.inc \\',
  '  lib/LibraryIndex/LibraryBuilder.cpp \\',
  '  freeink-sdk',
  '```',
  '',
  '```bash',
  'git -C freeink-sdk diff <old> <new> -- \\',
  '  libs/network/SecureNet/include/ResumableFetch.h',
  '```',
  '',
].join('\n');

test('a local run prints the issue each release would get, and opens nothing', async () => {
  const { github, calls } = fakeGitHub();
  const out = [];
  const { past, opened } = await runWatch({ github, docs: RECORDED_DOCS, pin: OLD_PIN, firmwareRepo: FIRMWARE_REPO, out: (line) => out.push(line) });
  assert.deepEqual(tags(past), ['2.0.0rc', '2.0.0', '2.1.0rc', '2.1.0']);
  assert.deepEqual(opened, []);
  assert.deepEqual(calls.map(([name]) => name), ['issueTitles']);
  const log = out.join('\n');
  assert.match(log, /^Pinned firmware: crosspoint-reader\/crosspoint-reader at 83f9cc0, which contains 1\.6\.5\.$/m);
  assert.deepEqual([...log.matchAll(/^Would open: (.*)$/gm)].map((m) => m[1]),
    ['2.0.0rc', '2.0.0', '2.1.0rc', '2.1.0'].map((version) => 'Check the plugin against CrossPoint ' + version));
  assert.ok(!log.includes('Release notes'), 'the release notes aren\'t copied');
});

test('with --open-issues, it opens the missing issues, oldest first, labelled, and creates the label once', async () => {
  const { github, calls } = fakeGitHub({ titles: ['Check the plugin against CrossPoint 2.0.0rc'], labels: [] });
  const { opened } = await runWatch({ github, docs: RECORDED_DOCS, pin: OLD_PIN, firmwareRepo: FIRMWARE_REPO, openIssues: true, out: () => {} });
  assert.equal(opened.length, 3);
  const created = calls.filter(([name]) => name === 'createIssue').map(([, issue]) => issue);
  assert.deepEqual(created.map((issue) => issue.title), ['2.0.0', '2.1.0rc', '2.1.0'].map((v) => 'Check the plugin against CrossPoint ' + v));
  for (const issue of created) assert.deepEqual(issue.labels, [LABEL]);
  assert.deepEqual(calls.filter(([name]) => name === 'createLabel'), [['createLabel', LABEL_SPEC]]);
  assert.ok(created[2].body.includes('- `src/util/PluginHttp.cpp`'));
  assert.ok(created[2].body.includes('`src/network/html/shared/PluginHost.js.inc` (removed)'));
  assert.ok(created[2].body.includes('- `libs/network/SecureNet/include/ResumableFetch.h`'));
  assert.ok(!created[2].body.includes('Release notes'));
});

test('with the pin at 2.1.0\'s commit, a run reports nothing past the pin and asks for nothing else', async () => {
  const table = RELEASES.map((r) => ({ ...r, status: r.tag === '2.1.0' ? 'identical' : r.status === 'diverged' ? 'diverged' : 'behind',
    aheadBy: r.status === 'diverged' ? 1 : 0 }));
  const { github, calls } = fakeGitHub({ table });
  const out = [];
  const { past } = await runWatch({ github, docs: RECORDED_DOCS, pin: PIN_2_1_0, firmwareRepo: FIRMWARE_REPO, openIssues: true, out: (line) => out.push(line) });
  assert.deepEqual(past, []);
  assert.deepEqual(calls, []);
  assert.deepEqual(out, ['Pinned firmware: crosspoint-reader/crosspoint-reader at 67cd59b, which contains 2.1.0.', 'No release is past the pin.']);
});

// ---------------------------------------------------------------------------
// The docs.

test('"Re-checking against newer firmware" opens with the watch: its issue, the pin\'s pull request, local and manual runs', () => {
  const start = docs.indexOf(RECHECK);
  const section = docs.slice(start, docs.indexOf('\n## ', start)).replace(/\s+/g, ' ');
  const intro = section.slice(0, section.indexOf('```bash git clone'));
  assert.ok(intro.includes('`.github/workflows/firmware-watch.yml`'));
  assert.ok(intro.includes('pre-releases included, that is newer than every release the pinned commit contains and has commits the pin lacks'));
  assert.ok(intro.includes(`\`${issueTitle('<version>')}\`, labelled \`${LABEL}\``));
  assert.ok(intro.includes('The watch reads the pin from `FIRMWARE_COMMIT`, and the files from these diff commands'));
  assert.ok(intro.includes('The pin moves by hand, from one CrossPoint release to a newer one, in a pull request that references the watch\'s issue.'));
  assert.ok(intro.includes('the pin is always the commit a release tag points at'));
  assert.ok(intro.includes('```bash npm run firmware-watch ```'));
  assert.ok(intro.includes('**Actions** tab on GitHub, choose **Firmware watch**, then **Run workflow**'));
  assert.ok(intro.includes('To turn the watch back on, choose **Enable workflow**'));
  assert.match(section, /git diff [0-9a-f]{7} [\w.-]+ -- /, 'the diff compares the pin with a release\'s tag');
  assert.ok(!section.includes('origin/develop'));
});

test('the continuous integration docs end with the watch, pointing to the re-check', () => {
  const start = docs.indexOf('\n## Continuous integration\n');
  const end = docs.indexOf('\n## ', start + 1);
  const section = docs.slice(start, end < 0 ? undefined : end);
  const last = section.slice(section.lastIndexOf('\n### ')).replace(/\s+/g, ' ');
  assert.ok(last.startsWith(' ### The firmware watch '), last);
  assert.ok(last.includes('never for a pull request') && last.includes('See "Re-checking against newer firmware".'));
});

// ---------------------------------------------------------------------------
// The watch's workflow.

const WATCH_RULES = { permissions: ['contents: read', 'issues: write'], triggers: ['schedule', 'workflow_dispatch'] };

test('the watch runs only on its schedule and by hand, and can only read contents and write issues', () => {
  const watch = read('.github/workflows/firmware-watch.yml');
  assert.deepEqual(workflowProblems(watch, WATCH_RULES), []);
  assert.deepEqual(workflowProblems(watch.replace('  workflow_dispatch:\n', '  workflow_dispatch:\n  pull_request:\n'), WATCH_RULES),
    ['trigger pull_request']);
  assert.deepEqual(workflowProblems(watch.replace('  issues: write\n', '  issues: write\n  pull-requests: write\n'), WATCH_RULES),
    ['permission pull-requests: write']);
  assert.deepEqual(workflowProblems(watch.replace('  issues: write\n', '  issues: read\n'), WATCH_RULES),
    ['permission issues: read', 'no permission issues: write']);
  assert.doesNotMatch(watch, /secrets\./);
});

test('the watch\'s one job opens issues on the runner\'s Node, with the checkout ci.yml pins and no stored credentials', () => {
  const watch = read('.github/workflows/firmware-watch.yml');
  assert.match(watch, /^ {4}- cron: '17 6 \* \* \*'$/m);
  assert.match(watch, /^concurrency:\n {2}group: firmware-watch\n {2}cancel-in-progress: false$/m);
  assert.deepEqual(entries(topLevelBlock(watch, 'jobs')), ['watch:']);
  assert.match(watch, /timeout-minutes: 10$/m);
  assert.match(watch, /persist-credentials: false$/m);
  assert.match(watch, /- run: npm run firmware-watch -- --open-issues\n {8}env:\n {10}GH_TOKEN: \$\{\{ github\.token \}\}\n {10}GH_REPO: \$\{\{ github\.repository \}\}$/m);
  assert.doesNotMatch(watch, /setup-node/);
  assert.deepEqual(unpinnedActions(watch), []);
  const checkout = (yaml) => [...new Set(yaml.match(/uses: actions\/checkout@\S+ # \S+/g))];
  assert.deepEqual(checkout(watch), checkout(read('.github/workflows/ci.yml')));
});
