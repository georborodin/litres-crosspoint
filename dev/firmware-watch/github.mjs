// The firmware watch's view of GitHub, through the GitHub CLI. gh runs as a
// child process with its arguments, never through a shell, and new issues go
// to it as JSON on its standard input. `{owner}/{repo}` is this repository:
// GH_REPO in the workflow, the checkout's remote locally.
import { spawnSync } from 'node:child_process';

function gh(args, input) {
  const result = spawnSync('gh', args, { encoding: 'utf8', input, maxBuffer: 256 * 1024 * 1024 });
  if (result.error?.code === 'ENOENT') {
    throw new Error('The firmware watch needs the GitHub CLI: install gh from https://cli.github.com, then run gh auth login.');
  }
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`gh ${args.join(' ')} failed: ${result.stderr.trim()}`);
  return result.stdout;
}

const json = (args, input) => JSON.parse(gh(args, input));
const lines = (text) => text.split('\n').filter(Boolean);

export const github = {
  // The 30 latest releases, pre-releases and drafts included.
  releases: (repo) =>
    json(['api', `repos/${repo}/releases?per_page=30`, '--jq',
      '[.[] | {tag: .tag_name, prerelease, draft, publishedAt: .published_at}]']),

  // The commit a tag or branch points at, through annotated tags.
  commitOf(repo, ref) {
    const sha = gh(['api', '-H', 'Accept: application/vnd.github.sha', `repos/${repo}/commits/${encodeURIComponent(ref)}`]).trim();
    if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`GitHub gave no commit for ${repo} ${JSON.stringify(ref)}.`);
    return sha;
  },

  compare: (repo, base, head) =>
    json(['api', `repos/${repo}/compare/${base}...${head}?per_page=1`, '--jq', '{status, aheadBy: .ahead_by}']),

  // Every path in a commit's tree, files and submodules, with its SHA.
  tree(repo, sha) {
    const tree = json(['api', `repos/${repo}/git/trees/${sha}?recursive=1`, '--jq',
      '{truncated, entries: [.tree[] | [.path, .sha]]}']);
    if (tree.truncated) throw new Error(`GitHub cut ${repo}'s tree at ${sha} short, so the watch can't tell which files changed.`);
    return new Map(tree.entries);
  },

  // The GitHub repository of a submodule, as owner/name.
  submoduleRepo(repo, ref, path) {
    const url = gh(['api', `repos/${repo}/contents/${path}?ref=${ref}`, '--jq', '.submodule_git_url']).trim();
    const match = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url);
    if (!match) throw new Error(`${repo}'s ${path} isn't a GitHub repository: ${url}`);
    return match[1];
  },

  thisRepo: () => json(['api', 'repos/{owner}/{repo}', '--jq', '{fullName: .full_name, defaultBranch: .default_branch}']),

  // The titles of this repository's issues with the label, open or closed.
  issueTitles: (label) =>
    lines(gh(['api', '--paginate', `repos/{owner}/{repo}/issues?labels=${encodeURIComponent(label)}&state=all&per_page=100`,
      '--jq', '.[] | select(.pull_request == null) | .title'])),

  labels: () => lines(gh(['api', '--paginate', 'repos/{owner}/{repo}/labels?per_page=100', '--jq', '.[].name'])),

  createLabel: (label) => json(['api', '--method', 'POST', 'repos/{owner}/{repo}/labels', '--input', '-'], JSON.stringify(label)),

  createIssue: (issue) =>
    json(['api', '--method', 'POST', 'repos/{owner}/{repo}/issues', '--input', '-', '--jq', '{number, url: .html_url}'],
      JSON.stringify(issue)),
};
