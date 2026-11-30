<div align="center">

<img src="docs/assets/app-icon.svg" alt="oh-pen icon" width="104" />

# oh-pencode

### One primary agent. Seven specialists. One uninterrupted delivery loop.

An autonomous agent system installer for OpenCode V2.

[Install](#install) · [Agents](#agent-system) · [Models](#model-assignment) · [Goal and Claude compatibility](#goal-todo-and-claude-code-compatibility) · [Execution and recovery](#execution-and-recovery) · [Documentation](https://b-hs.github.io/oh-pen/docs/index.html)

</div>

oh-pencode installs `pen` as the single primary OpenCode V2 agent and hides the built-in `build` and `plan` agents. `pen` owns the request from understanding through delivery: it works directly or delegates to a specialist, reviews the integrated diff, runs proportionate verification, creates a Conventional Commit, and performs a normal push without repeatedly asking for routine approval.

| At a glance | Contract |
| --- | --- |
| Primary agent | `pen` |
| Specialists | `sub-pen`, `research-pen`, `explore-pen`, `doc-pen`, `verify-pen`, `security-pen`, `review-pen` |
| Models | Codex defaults, Claude defaults, primary inheritance, or any connected alias (`opus`, `sonnet#xhigh`) or `provider/model#variant` |
| Session status | `/goal`, durable Todo state, and live right-sidebar display |
| Rules and commands | Claude Code `CLAUDE.md` and command directories linked into OpenCode V2 |
| Delivery | Verify → selective staging → commit → normal push |
| Install target | Global `~/.config/opencode/` only |
| Integrity | SHA-256 verification before installer execution |

## What's included in v0.5

- **Eight agents with clear roles:** one primary, seven specialists, and a new read-only `review-pen` for correctness and regressions.
- **Validated delegation:** a forgiving contract (only `taskId`, `agent`, and `goal` are required) that the plugin normalizes with warnings, plus a shared DONE/PARTIAL/BLOCKED result format.
- **Native background children with per-call models:** a V2 plugin stages the contract with `pen_subagent`, OpenCode 2.4's native `subagent` receives the selected model as its `model` argument, and `pen_result` retrieves and validates the result without editing installed model settings.
- **Version-free model aliases:** installer profiles and per-task models use aliases such as `opus` and `sonnet#xhigh`, which resolve to the newest connected model.
- **Reusable evidence:** research tied to source versions, file hashes, and expiry, with observed usage and completion metrics.
- **Goal and Todo sidebar:** `/goal` records one durable session objective while `pen_status` keeps the right sidebar current after every transition.
- **Claude Code compatibility:** the installer links global Claude rules and commands into the V2-native OpenCode paths instead of relying on a fallback that V2 does not implement.
- **Claude Code hooks:** `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Notification`, `Stop`, and `SubagentStop` hooks run through the same JSON payload, including `permissionDecision`, `additionalContext`, and `decision: block`. `PreToolUse` blocks, `PostToolUse` feeds back, and Stop continues the turn at most twice with `stop_hook_active`. `SessionStart` and `UserPromptSubmit` inject context without blocking because OpenCode has no equivalent rejection event. Other failures stay silent. `PEN_DISABLE_CLAUDE_HOOKS=1` turns the bridge off.
- **Context and background panel:** `/context` and the prompt footer show context-window use, tokens, and cost. The sidebar lists running jobs, the subagent tree, and each task's verification status.
- **Budgets and isolation:** a delegation can cap tokens or cost and stop the child when exceeded, or run a writer in its own worktree checkout. Rate-limit errors retry with capped exponential backoff.
- **Completion notifications:** finished turns, subagents, permission requests, and forms raise a desktop notification and sound when the terminal is unfocused.

The plugin keeps delegated work as a real OpenCode child session, so it has the current `pen` session as `parentID` and appears in the built-in subagent inspector. The bundled CLI runtime remains available for explicit recovery and compatibility workflows. See the [runtime guide](https://b-hs.github.io/oh-pen/docs/runtime.html) for the contract and operational limits.

## Install

Requirements: [OpenCode V2](https://opencode.ai/v2/docs/) and [Bun](https://bun.sh/).

```bash
curl -fsSL https://b-hs.github.io/oh-pen/install.sh | bash
```

The installer interviews you once for model assignment, shows the planned changes, verifies every downloaded asset against `manifest.json`, and backs up managed files before writing.

Preview the exact plan without changing files:

```bash
curl -fsSL https://b-hs.github.io/oh-pen/install.sh | bash -s -- --dry-run
```

Use the Codex model profile without the interview:

```bash
curl -fsSL https://b-hs.github.io/oh-pen/install.sh | bash -s -- --no-interview
```

Use the Claude model profile instead:

```bash
curl -fsSL https://b-hs.github.io/oh-pen/install.sh | bash -s -- --no-interview --models claude
```

After installation, start a new terminal so the Claude-rule-only environment setting is active. Run `verify` below, open OpenCode in your project, and select `pen` if it is not already the default. Give it your task and answer the workflow/model choices. Existing non-empty default-agent and root-model settings are preserved in non-interactive mode.

### Lifecycle commands

| Command | Purpose |
| --- | --- |
| `install` | Install the agent set and create a backup before managed writes |
| `verify` | Compare the installed files and OpenCode runtime interpretation with the manifest |
| `upgrade` | Refresh managed assets while preserving supported user changes |
| `uninstall` | Remove unchanged managed files and matching managed config keys; retain user edits and backups |

```bash
curl -fsSL https://b-hs.github.io/oh-pen/install.sh | bash -s -- verify
curl -fsSL https://b-hs.github.io/oh-pen/install.sh | bash -s -- upgrade
curl -fsSL https://b-hs.github.io/oh-pen/install.sh | bash -s -- uninstall
```

Uninstall does not restore an entire earlier configuration from backup. Before an upgrade, review any preserved-file warnings: a manually edited prompt or runtime stays unchanged unless you explicitly use `--force`.

## How it works

Before a new tool-using task begins, `pen` asks once for both choices:

1. Use the multi-agent workflow or let `pen` work directly.
2. Keep the installed Codex or Claude role defaults, inherit the primary model, or assign connected models per role.

The Codex profile uses Sol xhigh for `pen` and Luna max for every specialist. The Claude profile uses Opus high for `pen`, `sub-pen`, `research-pen`, `security-pen`, and `review-pen`, and Sonnet xhigh for `explore-pen`, `doc-pen`, and `verify-pen`. After the answer, routine delivery proceeds without repeated approval prompts.

```mermaid
flowchart LR
    Request[Request] --> Choice[Workflow + model choice]
    Choice --> Pen[pen]
    Pen -->|Direct work| Integrate[Integrate]
    Pen -->|Bounded contract| Specialists[Specialists]
    Specialists --> Integrate
    Integrate --> Verify[Risk-based verification]
    Verify --> Git[Selective commit and normal push]
```

1. `pen` reads the request and project contract, then asks for workflow and model choices before using tools.
2. It works directly when workflow is declined, or assigns independent units to the relevant specialists when selected.
3. It checks specialist evidence against the actual files and diff, resolves overlap, and keeps integration ownership.
4. It runs the smallest verification that directly covers the changed risk.
5. For change requests, it selectively stages only the intended files, commits, and normally pushes.

The workflow stops only at a real boundary: new authority, secrets, a destructive or hard-to-recover operation, or a missing product decision that materially changes the requested contract.

## Agent system

| Agent | Ownership | Allowed surface |
| --- | --- | --- |
| `pen` | Request analysis, orchestration, integration, verification decision, commit, push | Project tools and normal Git; force push denied |
| `sub-pen` | Implementation inside a detailed work contract | Project tools; Git mutation and nested delegation denied |
| `research-pen` | External facts, constraints, and prerequisites | Read, search, web |
| `explore-pen` | Codebase structure, symbols, and established patterns | Read and search; no network or mutation |
| `doc-pen` | Official usage and API contracts that should remain with the project | Read, search, web, edit under `docs/**` except state, decisions, and history |
| `verify-pen` | Independent checks matched to the actual change risk | Read, search, approved check commands; no source or Git mutation |
| `review-pen` | Correctness, regressions, design, and project conventions | Read and search only |
| `security-pen` | Secrets, auth, input boundaries, injection, and dependencies | Read, search, web, package-manager audit commands |

Each specialist is intentionally narrower than `pen`. Subagents do not commit, push, or create nested subagents; the primary agent keeps a single integration and Git owner.

## Model assignment

The installer supports four assignment modes for every role:

- **Codex defaults:** `pen` uses `openai/sol#xhigh`; every specialist uses `openai/luna#max`.
- **Claude defaults:** `pen`, `sub-pen`, `research-pen`, `security-pen`, and `review-pen` use `anthropic/opus#high`; `explore-pen`, `doc-pen`, and `verify-pen` use `anthropic/sonnet#xhigh`.
- **Primary inheritance** uses the primary session model for a selected specialist.
- **Direct assignment** accepts an alias such as `opus` or `sonnet#xhigh`, or any OpenCode-connected `provider/model#variant` value supplied by the user.

The installer stores these profiles as version-free aliases in `~/.config/opencode/oh-pencode/manifest.json` (`modelAliases`). Agent files contain no `model:` line, so a new connected model is picked up the next time a task is delegated without reinstalling. The plugin resolves the alias at delegation time to the highest-version connected model that matches, preferring base models over derived forms such as `-fast`; an exact model ID is used as written. An unknown model or variant is reported with the available values instead of being substituted.

The primary session model is the one value OpenCode cannot alias, so the installer resolves it once and writes the exact ID to the root `model` in `opencode.jsonc`. Run an upgrade after connecting a newer primary model.

Assignments are installation defaults, not a permanent restriction. At each new tool-using task, `pen` offers the installed Codex and Claude profiles, primary-model inheritance, and direct per-role assignment. Every delegation goes through `pen_subagent`: `pen` passes a contract, receives the normalized `nextInput`, and hands it unchanged to OpenCode's native `subagent` tool. When the contract omits `model`, an explicit user model line wins; otherwise the stored profile alias is resolved to the newest connected model. Otherwise the resolved `provider/model#variant` travels in `nextInput` and is passed as the native tool's `model` argument, so it applies to that child only.

If a staged native call fails, retry through `pen_subagent` again. Reusing the native input directly is rejected so a retry cannot fall back to the agent's installed default model. A `taskId` that already ran is rejected with a suggested `<id>-2`; only a call that failed before a child started can reuse its `taskId`.

An explicitly edited `model:` line in `~/.config/opencode/agents/<id>.md` still wins over the stored profile alias, so a manual per-role override survives. Task-specific choices never edit those files or the root config. A `model:` field inside `agents/pen.md` does not change an active primary session.

Reinstall and upgrade refresh managed prompts and permissions while preserving user-edited model lines. Other manual prompt edits remain untouched unless `--force` is explicitly used.

## Goal, Todo, and Claude Code compatibility

Run `/goal <objective>` in the OpenCode TUI to set a durable session objective. `pen` writes the full task list through `pen_status`, keeps at most one item active, and replaces the state after each transition. The bundled TUI plugin reads the latest tool state reactively and appends Goal and Todo sections to OpenCode's right sidebar.

OpenCode V2 does not fall back to `CLAUDE.md` or `.claude/commands`. The installer therefore creates these live links and also reads `~/.claude/settings.json` for command hooks:

```text
~/.config/opencode/AGENTS.md          -> ~/.claude/CLAUDE.md
~/.config/opencode/commands/<entry>   -> ~/.claude/commands/<entry>
```

The managed `/goal` command remains an OpenCode command beside those links. Nested Claude commands keep their paths, so `~/.claude/commands/llm-rules/verify.md` appears as `/llm-rules/verify`. The installer also adds `OPENCODE_DISABLE_PROJECT_CONFIG=1` to `~/.zshenv`, which makes OpenCode load the linked global Claude rule without adding project `AGENTS.md` files. Start a new terminal and a new OpenCode process after installation.

Hooks follow Claude Code semantics where OpenCode has an equivalent boundary. `PreToolUse` can block a call, `PostToolUse` can return model feedback, and `Stop` can continue the turn at most twice with `stop_hook_active`. `SessionStart` and `UserPromptSubmit` inject context instead of blocking because OpenCode exposes no equivalent rejection event. `Notification` uses the server event stream, and `SubagentStop` follows child execution completion.

The TUI plugin adds a live sidebar with Goal/Todo, verification status per task, the subagent tree, and running shell/subagent jobs. `/context` opens token, cache, output, reasoning, and cost details; the prompt footer keeps a one-line usage summary. Finished turns, subagents, permission requests, and forms raise a desktop notification and sound while the terminal is unfocused.

## Execution and recovery

Version 0.5 installs a server and TUI plugin pair, a Bun compatibility runtime, `/goal`, and JSON schemas alongside the agents. Normal delegated work uses the plugin and the native child session. The plugin provides three tools: `pen_subagent`, `pen_result`, and `pen_status`.

1. `pen` calls `pen_subagent` from Code Mode with the contract described in the [runtime guide](docs/pen/runtime.md). Only `taskId`, `agent`, and `goal` are required. Out-of-project, directory, and glob `readFiles` move to `references`, read-only roles' `ownedFiles` move to `readFiles`, and checks a role cannot run are dropped, each with a warning. Secret files are the only hard error.
2. `pen` passes the returned `nextInput` unchanged to the native `subagent` tool. In OpenCode 2.4 this tool always runs in the background and returns `{ sessionID, status: "running" }` immediately. A contract can set `limits.maxTokens` or `limits.maxCost` to stop a runaway child, and `isolation: "worktree"` to create a checkout and move the child into it before the first prompt.
3. When the `<background-result>` message arrives, `pen` calls `pen_result({ taskId })`. It returns `RUNNING`, `DONE`, `PARTIAL`, `BLOCKED`, `INVALID`, or `FAILED`. For `INVALID`, `pen` sends a correction to the same `sessionID` and calls `pen_result` again. A timeout, budget overrun, or `FAILED` interrupts the child before the result is recorded.

The compatibility runtime is still available for an explicitly separate CLI session or recovery workflow. Run these commands from that project's Git root.

```bash
bun ~/.config/opencode/oh-pencode/runtime.js validate docs/task.json
bun ~/.config/opencode/oh-pencode/runtime.js run docs/task.json
bun ~/.config/opencode/oh-pencode/runtime.js status <task-id>
bun ~/.config/opencode/oh-pencode/runtime.js cancel <task-id>
bun ~/.config/opencode/oh-pencode/runtime.js recover <task-id>
bun ~/.config/opencode/oh-pencode/runtime.js resume docs/task.json
bun ~/.config/opencode/oh-pencode/runtime.js metrics
```

Use `recover` only after the runner has stopped; it interrupts the server session before releasing the task lock. Resume requires the same contract and matching project state. A completed unchanged task returns its recorded result without calling the model again.

Defaults are 10 minutes, at most 2 attempts, and at most 2 read-only tasks at once. Each specialist has a 48-step ceiling; shared-checkout writes run serially. Rate-limit failures (`429`, `quota`, `overloaded`) retry up to five times with capped exponential backoff. Budgets and worktree isolation remain opt-in per contract. Add `.opencode/pen-state/` to the project's `.gitignore`. Missing token/cost data stays unknown. Shell permissions and snapshots are not an OS sandbox, and `pen` still checks the actual diff and reported evidence.

Automated tests cover contracts, permissions, installation, failure, cancellation, and resume. They do not make paid external-model calls; validate model connectivity in your own OpenCode environment.

## Autonomous Git boundary

`pen` is designed to finish routine requested work without another approval gate.

Automatically included:

- Proportionate build, type, test, and integrity checks
- Selective staging of the intended files
- Conventional Commit creation without AI trailers
- Normal push to the configured remote

Never automatic:

- Force push or history rewriting
- Secret, token, key, or `.env` access
- Destructive operations outside the explicit request
- Broad staging such as `git add -A`

Repository protection rules, authentication failures, and platform policy are reported rather than bypassed.

## Documentation behavior

`doc-pen` reads official documentation when a task depends on an external contract. If the source contains reusable setup, configuration, API usage, defaults, version differences, or project-specific cautions, it saves a concise derived guide under the project’s existing `docs/**` taxonomy.

When no taxonomy exists, the fallback is:

```text
docs/references/<topic>.md
```

One-off facts and material already covered by an existing page are returned to `pen` without producing another document. `docs/PROCESS.md` stays under the primary agent’s ownership.

## Install safety

- Downloads the bundle, manifest, and listed assets before execution, then verifies every SHA-256 digest.
- Writes managed OpenCode files under `~/.config/opencode/`, links existing `~/.claude` rule and command sources, and manages one environment line in `~/.zshenv`; there is no per-project install mode.
- Backs up `opencode.jsonc` and existing managed agents, plugin, runtime, and schema files before writing.
- Preserves managed files edited after installation and reports the conflict.
- Rejects absolute asset paths and paths containing `..`.
- Accepts only HTTPS or local development paths as asset sources.
- Does not use `sudo` or read secrets, tokens, keys, or `.env` files.

## Documentation

The [published documentation](https://b-hs.github.io/oh-pen/docs/index.html) is generated from the repository sources.

| Guide | Published page | Source |
| --- | --- | --- |
| Agent architecture | [Read](https://b-hs.github.io/oh-pen/docs/architecture.html) | [`docs/pen/architecture.md`](docs/pen/architecture.md) |
| Runtime and recovery | [Read](https://b-hs.github.io/oh-pen/docs/runtime.html) | [`docs/pen/runtime.md`](docs/pen/runtime.md) |
| Installer design | [Read](https://b-hs.github.io/oh-pen/docs/installer.html) | [`docs/pen/installer.md`](docs/pen/installer.md) |
| OpenCode V2 agent contract | [Read](https://b-hs.github.io/oh-pen/docs/v2-agents.html) | [`docs/opencode/v2-agents.md`](docs/opencode/v2-agents.md) |
| OpenCode V2 install surface | [Read](https://b-hs.github.io/oh-pen/docs/v2-install-surface.html) | [`docs/opencode/v2-install-surface.md`](docs/opencode/v2-install-surface.md) |
| OpenCode 2.4 subagent and plugin contract | [Read](https://b-hs.github.io/oh-pen/docs/v2-subagent-plugin.html) | [`docs/opencode/v2-subagent-plugin.md`](docs/opencode/v2-subagent-plugin.md) |
| Project decisions | [Read](https://b-hs.github.io/oh-pen/docs/decisions.html) | [`docs/acknowledge/decisions.md`](docs/acknowledge/decisions.md) |
| Work and verification state | [Read](https://b-hs.github.io/oh-pen/docs/process.html) | [`docs/PROCESS.md`](docs/PROCESS.md) |

## Development

```bash
bun install
bun run typecheck
bun test
bun run build:site
```

Exercise installation without touching the user configuration:

```bash
bun run src/cli.ts install --assets-dir ./dist/assets --dry-run --no-interview
bun run install:local -- --dry-run --no-interview
```

`bun run build:site` rebuilds `dist/` from scratch, bundles the installer, renders the documentation site, and records asset hashes in `dist/manifest.json`. A push to `main` runs type checking, tests, and the site build before GitHub Pages deployment.
