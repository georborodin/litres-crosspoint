# Updating dev dependencies

This repo keeps copies of tooling that comes from other sources. These copies are not
updated automatically, so refresh them by hand when upstream changes.

| Dependency | Location in this repo | Source | Pinned at |
|---|---|---|---|
| `create-plugin` Claude Code skill | `.claude/skills/create-plugin/` | [itsthisjustin/sd-plugins](https://github.com/itsthisjustin/sd-plugins/tree/main/.claude/skills/create-plugin) | `389a89f` |
| OpenSpec skills and commands | `.claude/skills/openspec-*`, `.claude/commands/` | [OpenSpec CLI](https://github.com/Fission-AI/OpenSpec) | CLI 1.14.1 |

## `create-plugin` skill

The skill is a plain copy of upstream's `.claude/skills/create-plugin/`. Don't edit it in
this repo: an update overwrites any local changes. To adapt it, make a separate skill
instead.

To update it:

```bash
tmp=$(mktemp -d)
git clone --depth 1 https://github.com/itsthisjustin/sd-plugins.git "$tmp"
git -C "$tmp" rev-parse --short HEAD   # new commit to record in the table above

rsync -a --delete "$tmp/.claude/skills/create-plugin/" .claude/skills/create-plugin/
rm -rf "$tmp"

git diff --stat .claude/skills/create-plugin   # review what changed upstream
```

Then update the **Pinned at** column above. Commit the skill and this doc together.

## OpenSpec

The OpenSpec CLI generated the `openspec-*` skills and the `.claude/commands/` files. To
refresh them after you upgrade the CLI:

```bash
brew upgrade openspec   # or however you installed the CLI
openspec update         # regenerates the generated skill and command files
```

Check the diff and update the CLI version in the table above. `openspec/config.yaml`
and the files under `openspec/specs/` and `openspec/changes/` belong to this project.
`openspec update` doesn't overwrite them.
