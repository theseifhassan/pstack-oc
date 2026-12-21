# pstack in OpenCode

pstack skills use Cursor names. In OpenCode, read this file once per session, then map each Cursor name in a skill with the tables below. `<pstack>` means the folder that holds `skills/` and `docs/`. It is two levels above a skill's base directory, so for `<pstack>/skills/arena` it is `<pstack>`. If a Cursor field has no row, drop it and say so. Never pass a field or value the tool schema rejects.

When this file names a tool, use whichever form the session offers: a direct tool call, or the same tool inside Code Mode `execute`.

## Tools

| Cursor | OpenCode |
| --- | --- |
| `Task` | `subagent`, with `agent`, a short `description`, and a complete `prompt`. The call returns a `sessionID` at once, and the child's report arrives as a message when it goes idle. Launch independent subagents in one turn, keep working, and do not poll or sleep while they run. |
| `AskQuestion` | `question`. Under `opencode run` or any client without the form, it is absent, so ask in plain text. |
| Open a todolist, or copy steps into the todolist tool | Use `todowrite` if the session offers it (it needs `"todo": true` in `opencode.json`). Otherwise keep the list in your reply and update it at each phase. |
| Run another pstack skill (`/name` or "the **name** skill") | If `name` is in the session's available skills list, load it with the `skill` tool and ID `name`. Most pstack skills hide from that list, so otherwise `read` `<pstack>/skills/<name>/SKILL.md` and follow it, with its folder as the base directory. When you tell the user to type it, write `@<name>`. |
| `Grep`, `Glob` | `grep`, `glob`. Use `shell` with `rg` when the session has neither. |

## Subagent fields

OpenCode subagents cannot launch their own subagents (the default nesting depth is one). When a skill tells a subagent to spawn more, the parent spawns them and passes the results along.

| Cursor | OpenCode |
| --- | --- |
| `subagent_type: generalPurpose` | `agent: "general"` |
| `poteto-agent`, `comment-sicko` | `agent: "poteto-agent"`, `agent: "comment-sicko"`. The pstack plugin registers both. |
| The `model:` line in `poteto-agent`'s file | It holds a Cursor slug, and OpenCode never applies it. `poteto-agent` runs on the parent model unless the `subagent` call passes `model`, as in Models. |
| `readonly: true` | `agent: "explore"`. It reads and searches but cannot edit. When the job also needs commands, use `general`, have the brief say "do not edit files", and check `git status` afterward. |
| `readonly: false` | `general`, or the named pstack agent. Both keep the session's MCP servers. |
| `environment: "cloud"` | Create a worktree with `opencode.worktree_create` (`opencode_worktree_create` without Code Mode), then tell the worker to work only in the returned directory. Name the branch or commit it checks out. |
| `environment: "local"` | Omit. |
| `cloud_base_branch: <b>` | Tell the worker to check out `<b>` first. |
| `run_in_background: true` | Omit. Subagents always run in the background. |
| `resume` | Pass the earlier call's `sessionID` to `subagent`. The child continues with its own context. |
| `file_attachments` | List the paths in the brief. |

## Models

OpenCode selects a model as `provider/model#variant`, such as `anthropic/claude-opus-5-5#xhigh`. The variant carries the reasoning effort. Pass a model to `subagent` only when the user chose it, which means a role line in `~/.config/opencode/pstack-models.md`. With no line, omit `model` so the subagent runs on the session model, and say so once per session.

| Cursor | OpenCode |
| --- | --- |
| A `claude-`, `gpt-`, `grok-`, `gemini-`, or other Cursor slug, such as `claude-opus-5-5-xhigh-fast` | Never pass it. Use the role's line from `pstack-models.md` as `model`. If the role has no line, omit `model`. |
| `auto` or `inherit-parent` | Omit `model`. For a role that would use `poteto-agent`, spawn `general` instead, as the skill says. |
| The `pstack-models.mdc` rule, `~/.cursor/rules/pstack-models.mdc` | `~/.config/opencode/pstack-models.md`. Read it the first time a skill needs a role's model in this session. If the file or the role's line is missing, omit `model`. |
| A panel role list, such as `arena runners` | One subagent per entry, each with that entry's `model`. An `inherit-parent` or `auto` entry still counts and runs on the session model. |
| A `subagent` tool with no `model` field | Omit `model` everywhere and say once that every role runs on the session model. |

## setup-pstack

`setup-pstack` writes `~/.config/opencode/pstack-models.md` instead of a Cursor rule. Follow its steps with these changes:

- Detect. Run `opencode api get /api/model`. Each entry is a real model `providerID/modelID`, and each id in its `variants` is an effort it offers. Write a real model as `provider/model#variant`, such as `anthropic/claude-opus-5-5#xhigh`. The effort is the variant after `#`, so the budget step changes only that part. When the budget's target is not among the model's variants, use its highest variant at or below the target. A model with no variants takes no `#variant` and ignores the budget.
- Fast. A Cursor `-fast` suffix maps to a model whose ID ends in `-fast` when the same provider lists one. Otherwise drop it.
- Defaults. Map each default slug to a detected model of the same family: `claude-opus-5-5-xhigh-fast` is a detected `claude-opus-5-5` model at `#xhigh`, `claude-opus-5-5-high-fast` is the same at `#high`, `claude-fable-5-2-high` is a detected `claude-fable-5-2` at `#high`, and `gemini-4-neon-xhigh` is a detected `gemini-4-neon` at `#xhigh`. If several providers serve a family, ask which one. If none does, Opus and Fable roles need a choice, and the Gemini seat becomes `inherit-parent`.
- Write. Write `~/.config/opencode/pstack-models.md` with no frontmatter, then the comment lines, the `# defaults: 3` line, the `# budget` line, and one line per role from step 5. Overwrite the whole file. Never put the role lines in `AGENTS.md`.
- Offers. Steps 7 and 8 invoke `create-verification-skill` and `create-formal-verification-skill` as in Tools. They ship with the plugin.

## Paths

| Cursor | OpenCode |
| --- | --- |
| `.cursor/skills/`, `~/.cursor/skills/` | `.opencode/skills/`, `~/.config/opencode/skills/` |
| `~/.cursor/plugins/`, `.cursor-plugin/plugin.json` | `<pstack>`, and `<pstack>/package.json` for the version. Never search `~/.cursor/plugins/` from OpenCode. |
| `.cursor/rules/*.mdc`, always-applied rules | `AGENTS.md` (OpenCode falls back to `CLAUDE.md` in a folder with no `AGENTS.md`), or `~/.config/opencode/AGENTS.md` for a global rule. OpenCode never reads `.mdc` files. The model rule is the exception. See Models. |
| `https://github.com/cursor/plugins/blob/main/pstack/<path>` | `<pstack>/<path>` when that file exists. The plugin ships the skills, `docs/guide/`, and `README.md`. Read the local copy and never fetch it. Give the user the URL when they need a link. |
| Transcripts in `~/.cursor/projects/<slug>/agent-transcripts/` | OpenCode keeps sessions in its database. `opencode session list --format json` lists this project's sessions, newest first, and `opencode session export <sessionID>` prints one as JSON. `$OPENCODE_SESSION_ID` is the current session. A subagent's transcript is its own session, under the `sessionID` its `subagent` call returned. Read only this project's sessions. |

## Cursor-only features

OpenCode has no Cursor Automations, Bugbot, Cursor cloud agents, or built-in PR tool. When a step needs one, put one line in your reply, `Skipped in OpenCode: <step>. <reason>.`, then go on to the next step. Do not stop, ask, or retry. When a later step needs what the skipped step made, such as a URL or a key, leave a placeholder and name it in the line.

| Cursor | OpenCode |
| --- | --- |
| Cursor Automations: routines, `update_state` routine calls, `api2.cursor.sh/automations` webhooks, routine wakes, and `SendToUser` secret requests | Skip with the line. |
| Bugbot | Bugbot comments on a GitHub PR are ordinary review threads, so triage them with the forge command that the step gives. Skip a step that starts, waits for, or configures Bugbot when the PR has no Bugbot check or comment. |
| Cursor cloud agents | `environment: "cloud"` maps to a worktree, as in Subagent fields. Skip a step that needs the cloud agent itself, such as its dashboard status or its own machine. |
| A built-in PR tool | Use the forge command that the step gives, such as `gh pr create`. That is not a skip, so write no line. |
