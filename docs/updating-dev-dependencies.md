# Updating dev dependencies

This repo keeps copies of tooling that comes from other sources. These copies are not
updated automatically, so refresh them by hand when upstream changes.

| Dependency | Location in this repo | Source | Pinned at |
|---|---|---|---|
| `create-plugin` Claude Code skill | `.claude/skills/create-plugin/` | [itsthisjustin/sd-plugins](https://github.com/itsthisjustin/sd-plugins/tree/main/.claude/skills/create-plugin) | `389a89f` |
| OpenSpec skills and commands | `.claude/skills/openspec-*`, `.claude/commands/` | [OpenSpec CLI](https://github.com/Fission-AI/OpenSpec) | CLI 1.14.1 |
| CrossPoint firmware, which the test harness models and the simulator builds | `FIRMWARE_COMMIT` in `test/harness/firmware.mjs` | [crosspoint-reader](https://github.com/crosspoint-reader/crosspoint-reader) | release 2.1.0, `67cd59b8ee37008f0d766fd36ee4be4cebf0fb50` |
| CrossPoint simulator | `SIMULATOR_COMMIT` in `dev/simulator/lib.mjs`, with `dev/simulator/software-renderer.patch` | [crosspoint-simulator](https://github.com/crosspoint-reader/crosspoint-simulator) | `841f1db957b4210a9807fb6f4d8fdaef4fd499e5` |

The two CrossPoint pins aren't copies: the harness models the firmware, and
`npm run simulator:setup` fetches both into a cache outside the repository. They move
together, to a CrossPoint release and a simulator commit that builds it. "Re-checking
against newer firmware" in [development.md](development.md#re-checking-against-newer-firmware)
says how, and what to check before the pin moves.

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
