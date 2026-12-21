# pstack for OpenCode

An OpenCode port of [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan (MIT). This repository is a fork of `cursor/plugins`. Everything outside `opencode/`, `harness/pstack-opencode/`, and `.github/workflows/opencode-sync.yml` is upstream, unchanged, so upstream merges never conflict.

## Install

Add the plugin to `~/.config/opencode/opencode.json`:

```jsonc
{
  "plugins": ["git+ssh://git@personal.github.com/theseifhassan/pstack-oc.git#main::path:harness/pstack-opencode"]
}
```

The plugin follows `main`, so OpenCode picks up a new port within 24 hours, or right away with `opencode plugin update`. It registers all pstack skills and the `poteto-agent` and `comment-sicko` subagents.

Then:

- Run `@setup-pstack` once to choose models per role. It writes `~/.config/opencode/pstack-models.md`. Until then, every subagent runs on the session model.
- Start work with `@poteto-mode`, or any other pstack skill by `@<name>`.
- Optional: set `"todo": true` in `opencode.json` so skills can keep a `todowrite` list.

**Remove older pstack copies.** OpenCode layers skill folders over plugin skills. A same-ID skill in `~/.agents/skills`, `~/.claude/skills`, or `~/.config/opencode/skills` hides the port's version. The plugin logs a `[pstack]` warning that lists each one.

For local development, point `plugins` at `<clone>/harness/pstack-opencode` instead. OpenCode reloads it on change.

## How it works

| Path | Role |
| --- | --- |
| `opencode/adapter.md` | Maps every Cursor name in pstack (`Task`, `AskQuestion`, `readonly`, model slugs, paths, and so on) to OpenCode. It ships as `docs/harness/opencode.md`, and every skill that uses a Cursor name gets a line telling the agent to read it. This mirrors upstream's own Claude Code adapter. |
| `opencode/generate.mjs` | Builds `harness/pstack-opencode/` from `pstack/`. It fails when a skill uses a Cursor term the adapter has no row for. It reads that term list out of upstream's generator, so terms upstream adds are covered automatically. |
| `opencode/plugin/server.js` | The OpenCode plugin. No dependencies. Registers skills with their absolute paths, so relative links and the base directory work, and registers the subagents. |
| `opencode/upstream.lock.json` | The upstream Claude Code adapter hash and term list this adapter was last reviewed against. |
| `harness/pstack-opencode/` | The generated tree that OpenCode installs. Do not edit it by hand. |

## Staying in sync

`.github/workflows/opencode-sync.yml` runs every 6 hours and on demand:

1. Merges `cursor/plugins` `main`.
2. Regenerates the tree and runs `opencode/test/`.
3. Pushes only if everything passes. Otherwise it opens a **pstack OpenCode sync is blocked** issue, and installs keep the last good port.
4. When upstream's Claude Code adapter changes, it still ships, and opens **Review the OpenCode adapter against upstream** so the OpenCode adapter can get the same change.

Upstream sometimes edits its own workflow files. Pushing a merge that contains those edits needs a token with the `workflow` scope. Add one as the `SYNC_TOKEN` repository secret: a fine-grained PAT for this repository with Contents and Workflows set to read and write. Without it, those particular merges fail to push and the run reports it.

Manual sync:

```sh
git fetch upstream && git merge upstream/main
node opencode/generate.mjs && node --test opencode/test/*.test.mjs
git add -A && git commit -m "sync upstream" && git push
```

After you update `opencode/adapter.md` for an upstream change, run `node opencode/generate.mjs --accept-upstream`.
