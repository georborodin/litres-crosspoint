// One run of the firmware watch: find the CrossPoint releases past the pinned
// firmware, and print, or open, the issue each one without an issue gets.
// `github` talks to GitHub (github.mjs); tests pass recorded answers.
import {
  LABEL,
  SDK_PATH,
  changedFiles,
  issueBody,
  issueTitle,
  needsIssue,
  releasesPastPin,
  versionName,
  versionsWithIssues,
  watchedFiles,
} from './watch.mjs';

export const LABEL_SPEC = {
  name: LABEL,
  color: '1d76db',
  description: 'A CrossPoint release the pinned firmware lacks',
};

export async function runWatch({ github, docs, pin, firmwareRepo, openIssues = false, out = console.log }) {
  const watched = watchedFiles(docs);
  const releases = await github.releases(firmwareRepo);
  const { past, contained } = await releasesPastPin(releases, async (release) => {
    const sha = await github.commitOf(firmwareRepo, release.tag);
    return { sha, ...(await github.compare(firmwareRepo, pin, sha)) };
  });
  out(
    `Pinned firmware: ${firmwareRepo} at ${pin.slice(0, 7)}, ` +
      (contained ? `which contains ${versionName(contained.tag)}.` : `which contains none of its ${releases.length} latest releases.`),
  );
  if (past.length === 0) {
    out('No release is past the pin.');
    return { past: [], opened: [] };
  }

  const withIssues = versionsWithIssues(await github.issueTitles(LABEL));
  const repo = await github.thisRepo();
  const docsUrl = `https://github.com/${repo.fullName}/blob/${repo.defaultBranch}/docs/development.md#re-checking-against-newer-firmware`;
  const pinTree = await github.tree(firmwareRepo, pin);
  const sdkTrees = new Map();
  let sdkRepo;
  const sdkTree = async (sha) => {
    if (!sdkTrees.has(sha)) sdkTrees.set(sha, await github.tree(sdkRepo, sha));
    return sdkTrees.get(sha);
  };

  const opened = [];
  let labelReady = false;
  for (const release of past) {
    const title = issueTitle(release.tag);
    if (!needsIssue(release, withIssues)) {
      out(`\n${title}: has an issue already.`);
      continue;
    }
    const tree = await github.tree(firmwareRepo, release.sha);
    const sdk = { before: pinTree.get(SDK_PATH), after: tree.get(SDK_PATH), changes: [] };
    if (sdk.before && sdk.after && sdk.before !== sdk.after) {
      sdkRepo ??= await github.submoduleRepo(firmwareRepo, release.sha, SDK_PATH);
      sdk.changes = changedFiles(await sdkTree(sdk.before), await sdkTree(sdk.after), watched.sdk);
    }
    const body = issueBody({
      release,
      pin,
      firmwareRepo,
      docsUrl,
      watched,
      firmwareChanges: changedFiles(pinTree, tree, watched.firmware),
      sdk,
    });
    if (!openIssues) {
      out(`\nWould open: ${title}\n\n${body.replace(/^(?=.)/gm, '    ')}`);
      continue;
    }
    if (!labelReady) {
      if (!(await github.labels()).includes(LABEL)) await github.createLabel(LABEL_SPEC);
      labelReady = true;
    }
    const issue = await github.createIssue({ title, body, labels: [LABEL] });
    out(`\nOpened #${issue.number}: ${title} ${issue.url}`);
    opened.push(issue);
  }
  return { past, opened };
}
