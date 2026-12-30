# Commands & Skill

[Home](../README.md) · [User guide](guide.en.md) · [简体中文](commands.zh-CN.md)

## CapyFlow Skill

CapyFlow installs one Skill, named `capyflow`. It tells the agent when to investigate, wait for approval, verify, or deliver. Its entry point is `<host-directory>/skills/capyflow/SKILL.md`, under `.opencode/` for OpenCode, `.claude/` for Claude Code, or `.agents/` for Codex.

The [Skill entry point](../templates/skill/SKILL.md) tells the agent to read the live worktree state first, then load the guidance it needs:

| Guidance | Responsibility |
| --- | --- |
| [Requirements](../templates/skill/references/requirements.md) | Investigate behavior and constraints. Propose scope, exclusions, design and acceptance criteria. Confirm the workspace, baseline and review choice. Wait for approval before implementing or making a material revision. |
| [Workspace](../templates/skill/references/workspace.md) | After proposal approval, collect the baseline, development branch, workspace, review choice and delivery stop. Wait for approval of the complete preview before setup. Existing work keeps its ID and progress. |
| [Development](../templates/skill/references/development.md) | Implement the approved scope, run checks, compare results with acceptance criteria, and record evidence. Reverify stale evidence and finalize once the requirements for completion are met. |
| [Review](../templates/skill/references/review.md) | Give separate requirements and code reviewers the same snapshot. Report unavailable roles or blockers, reverify fixes, and wait for a human decision after the automatic round limit. |
| [Cross Check](../templates/skill/references/cross-check.md) | Have an independent reviewer assess a candidate merge, affected callers and historical constraints against a specific target. Report integration risks and coverage gaps for the user's merge decision. |
| [Delivery](../templates/skill/references/delivery.md) | Choose a branch and worktree, honor the delivery stop, and get separate approval for the commit files, push destination and PR target. |
| [Knowledge](../templates/skill/references/knowledge.md) | Maintain requirements, design, change and decision records. Distinguish confirmed requirements, observed behavior and open questions when adopting existing modules. Look up historical records. |

## CLI command reference

[Global options](#global-options) · [Setup and maintenance](#setup-and-maintenance) · [Personal and project settings](#personal-and-project-settings) · [Branches and worktrees](#choose-a-branch-and-worktree) · [State and lifecycle](#inspect-pause-and-resume) · [Drafts and confirmation](#propose-and-confirm) · [Implementation and verification](#implement-and-verify) · [Development review](#independent-development-review) · [Project knowledge](#project-knowledge-and-history) · [Git delivery](#git-delivery) · [Integration checks](#check-before-merge) · [Git hooks](#git-hooks)

`<value>` means a required value, `[part]` is optional, and `...` accepts multiple values. Named options marked required must be supplied. Except for help and version queries, run commands in the intended Git worktree. Workflow commands generally also require a CapyFlow integration in that worktree.

### Global options

| Option | Purpose |
| --- | --- |
| `--json` | Return structured JSON. Disables interactive prompts for setup, configuration and resume. |
| `--lang <language>` | Select the CLI language: `zh-CN` or `en`. Typically applies to the current invocation; applying setup records the worktree language. |
| `-h`, `--help` | Show CLI, command or subcommand help. The `docs`, `review` and `workspace` command groups also provide `help [command]` to look up a subcommand by name. |
| `-V`, `--version` | Print the installed CLI version. |

### Setup and maintenance

| Command | Purpose |
| --- | --- |
| `capyflow` | Show status if integrated; otherwise open interactive setup from a terminal. |
| `capyflow init` | Set up the current worktree with the Skill, host integration files and available Git hooks. |
| `capyflow agent` | Change the set of integrated hosts in the current worktree. |
| `capyflow update` | Refresh the current worktree's integrations from the installed CLI templates. |
| `capyflow uninstall` | Remove managed integration files while preserving project records, configuration and local progress. |
| `capyflow doctor` | Diagnose missing, modified or outdated managed files and check enabled hooks. No command-specific options. |

`init`, `agent`, `update` and `uninstall` accept the options below. An interactive terminal can ask for confirmation after preview. In automation, omit `--apply` to preview only.

| Option | Purpose |
| --- | --- |
| `--agents <hosts...>` | Full set of hosts to connect or keep: `opencode`, `claude-code`, `codex`. Mainly for `init` and `agent`; `uninstall` does not use this list to select hosts to remove. Noninteractive first-time setup defaults to `opencode`. |
| `--no-hooks` | Leave CapyFlow hooks disabled. Unmanaged hooks and a custom `core.hooksPath` are preserved, as are shared hooks still in use by another integrated worktree. |
| `--replace` | Back up and replace edited managed content. This doesn't overwrite unmanaged content or remove user edits during uninstall. |
| `--apply` | Apply the integration, update or removal without an interactive confirmation. |

### Personal and project settings

`capyflow config` shows merged settings. Without `--set`, an interactive terminal also offers personal language and review preferences. Project settings live in `.capyflow/config.yaml` in the worktree. The personal file is `.capyflow/config.yaml` under your home directory by default; `CAPYFLOW_HOME` changes that base directory.

| Option | Purpose |
| --- | --- |
| `--set <json>` | Supply a JSON object with settings to change. Defaults to project settings; omit `--apply` to preview. Object-valued groups are merged one level deep, and arrays are replaced as a whole. |
| `--personal` | With `--set`, write to personal preferences. On its own, it doesn't filter the settings output. |
| `--apply` | Save the changes supplied with `--set`. The interactive preferences menu has its own save flow. |

### Choose a branch and worktree

`capyflow branch <name>` previews standalone branch creation or reuse. `--worktree` checks it out in a separate directory. Switching the current worktree requires a clean checkout with no active change. For a new managed change, [`draft`](#propose-and-confirm) prepares the workspace as part of the setup.

| Parameter | Purpose |
| --- | --- |
| `<name>` | Local branch to create or reuse. |
| `--base <ref>` | Starting point, which must resolve to a Git commit. Defaults to `HEAD`. |
| `--worktree <directory>` | Target path outside the current checkout. Relative paths resolve from the invocation directory. |
| `--reuse` | Use an existing branch. It must contain the selected baseline, and an existing worktree can only be reused if it's already on that branch. |
| `--apply` | Execute the branch or worktree operation. |

### Inspect, pause and resume

| Command | Purpose |
| --- | --- |
| `capyflow status` | Show the current worktree, selected change, checkpoint, verification and next step. No command-specific options. |
| `capyflow list` | List local changes in the repository, with their branches and worktrees. No command-specific options. |
| `capyflow pause [id]` | Pause an active change. |
| `capyflow resume [id]` | Continue or select a non-cancelled change in its original worktree. |
| `capyflow cancel [id]` | Cancel an unfinished change without undoing worktree edits. |
| `capyflow reopen [id]` | Reopen a completed, cancelled or verifying change and clear old verification. |

`[id]` is a local change ID and defaults to the current selection. If nothing is selected, interactive `resume` can offer changes in the current checkout. Lifecycle operations reject a mismatched worktree or baseline.

After completing work on `fix/menu` and switching to `main`, `status --json` returns `selected: null`, lists the saved change under `previous`, and limits `candidates` to this directory and branch. Status leaves the selection intact. Switching back restores it unless you selected something else. For active work, return to its branch to pause it first or use a separate worktree.

Read `verificationStatus` (`current`, `stale`, `missing` or `unchecked`). A baseline mismatch still blocks writes. `evidenceCurrent: false` alone cannot distinguish a skipped check from stale evidence. See `previous.verificationStatus` for another checkout's record.

For legacy approvals that mixed LF and CRLF, per-file line ending combinations are checked for groups of up to 8 files and 131072 UTF-16 code units. An unmatched approval with an unchanged snapshot returns `unchecked`. Inspect the original documents and line ending settings.

`delivery.stop` is the requested limit. `observed.includedCommit` identifies a recorded push or commit found in local history. See `previous.observed` for a previous selection. Status works offline and reports `mergeStatus: unknown`. Git versions without `--no-lazy-fetch` skip the delivery commit check. Neither ancestry nor a PR URL proves a PR was merged; squash and rebase can also change commit IDs.

### Propose and confirm

**`capyflow workspace options`** lists the current state, worktrees, local branches and cached remote-tracking branches. It is read-only and does not fetch. No command-specific options.

**`capyflow draft <slug>`** previews the plan, then prepares or selects the worktree and saves the draft there after approval. Run both preview and approval from the original worktree; afterward, check status at the returned `root`. On failure, inspect the actual Git state and change status before retrying. Any branch or directory already created is not automatically removed.

| Parameter | Purpose |
| --- | --- |
| `<slug>` | Short name used in the eventual record filename. The CLI generates the change ID. |
| `--title <text>` **required** | Change title. |
| `--reason <text>` **required** | Reason and goal for the change. |
| `--feature <ids...>` **required** | Affected feature IDs. Their documents can be created after drafting but must exist at confirmation. |
| `--task <tasks...>` | Initial task list. |
| `--related <ids...>` | IDs of related change records. |
| `--reverts <ids...>` | IDs of changes this work reverts. This records the relationship only. |
| `--mode <mode>` **required** | `current` keeps the current branch; `branch` creates a branch in the current checkout; `worktree` creates a branch in a new directory; `reuse` uses an existing branch; `initial` starts an empty repository with no commits or branch refs. |
| `--base <ref>` | Baseline branch, local or remote-tracking. Use a full ref to resolve ambiguity. Required except in `initial` mode, where it must be omitted. |
| `--branch <name>` **required** | Local development branch. Must match the current branch in `current` and `initial` modes. A protected branch cannot be used as the development branch. |
| `--worktree <directory>` | Required in `worktree` mode; optional for `reuse` to specify a directory, and must identify the actual worktree when reusing a checked-out branch. Not allowed in other modes. Relative paths resolve from the original worktree root. |
| `--review <on\|off>` **required** | Enable or disable development review. Required review for the project or development branch cannot be disabled. |
| `--stop <step>` **required** | Delivery stop: `development`, `commit`, `push`, or `pr`. |
| `--target <branch>` | PR target, required only for `--stop pr` and forbidden otherwise. Must differ from the development branch. |
| `--preview` | Show the plan without writing and return a token bound to the plan and worktree. Mutually exclusive with `--approve`. |
| `--approve <token>` | Apply the identical plan with the token from the preview, replacing `--preview`. If the preview changes, obtain fresh approval. |

`workspaceSetup` in `status --json` retains the original choices; it is `null` for older changes. `state.delivery.stop` is the current delivery stop.

**`capyflow confirm`** records the scope and design approved by the user. First confirmation checks references, writes the project change record and moves into development. A revision updates the confirmed scope and invalidates old verification.

| Option | Purpose |
| --- | --- |
| `--revision <reason>` | Reason for a user-approved revision. Required when reconfirming. |
| `--feature <ids...>` | Replace the affected feature list. If omitted, keep the existing list. |

### Implement and verify

| Command | Purpose and parameters |
| --- | --- |
| `capyflow task <operation> <value>` | For `add`, `<value>` is a task title. For `done` or `undo`, it is a task number starting at 1; these mark the task complete or incomplete. Task updates clear existing verification. |
| `capyflow checks` | Discover candidate check commands and required checks from project files and settings, without running them. No command-specific options. |
| `capyflow verify --checks <json> [--accepted <text>]` | `--checks` is required: a JSON object keyed by check name, each with `status` (`passed`, `failed` or `missing`) and `evidence` for the outcome. `--accepted` records observed acceptance results and is required when recording successful verification. Failed or missing checks are recorded as pending and return a nonzero exit code. This command does not run the tests. |
| `capyflow complete [--review-exception <reason>]` | Validate tasks, current verification and required reviews, write the verification record, and finalize development. `--review-exception` records a human-approved reason; available only when policy allows exceptions, review isn't required, and the enabled review hasn't passed. |

`checkpoint: complete` means finalization is still pending. `checkpoint: completed` with `ready: true` means development is complete. Finalization doesn't stage or commit files.

### Independent development review

`capyflow review` groups the commands below. They manage review state and reports; the host launches reviewers.

| Subcommand | Purpose and parameters |
| --- | --- |
| `capyflow review start` | Start an automatic review round for the verified snapshot, or keep the existing round for that snapshot. No command-specific options. |
| `capyflow review context [--diff]` | Read the approved scope, files, verification and prior findings. `--diff` includes the tracked patch against the baseline when one exists. |
| `capyflow review submit --file <json>` | `--file` is required: path to an actual JSON reply from `spec` or `code`, matching the current round's snapshot. |
| `capyflow review unavailable <role> --snapshot <key> --reason <text>` | Record an unavailable reviewer, leaving the role pending. `<role>` is `spec` or `code`; `--snapshot` identifies the current round's snapshot; `--reason` describes why the reviewer is unavailable. Both options are required. |
| `capyflow review continue --snapshot <key> --reason <text>` | Start one human-authorized round after the automatic limit, for a reverified change. `--snapshot` identifies the newly approved snapshot; `--reason` records the human decision. Both are required. |

Reports include `reviewer`, `snapshot`, `summary` and `findings`. Each finding includes `severity` (`blocker`, `warning` or `suggestion`), `location`, `trigger`, `evidence`, `impact` and `remedy`.

### Project knowledge and history

**`capyflow feature <slug>`** creates a requirements and design pair under `docs/capyflow/features/`. It won't overwrite an existing feature. `<slug>` is the feature ID.

| Option | Purpose |
| --- | --- |
| `--requirements <text>` **required** | Confirmed requirements and acceptance constraints. |
| `--design <text>` **required** | Design content. |
| `--existing` | Mark adoption of an existing feature and record the baseline commit if `HEAD` exists. |
| `--observed <text>` | Observed behavior, separate from confirmed requirements. Use with `--source`. |
| `--source <path-or-revision>` | Path or Git revision that supports the observation. |
| `--open <questions>` | Unresolved questions. |
| `--depends-on <ids...>` | IDs of features the design depends on. |
| `--decisions <ids...>` | IDs of ADRs referenced by the design. |

| Command | Purpose and parameters |
| --- | --- |
| `capyflow adr <slug> --title <text> --reason <text> [--supersedes <ids...>]` | Create a decision record. `<slug>` is the short filename label; `--title` is the decision title and `--reason` its rationale, both required. `--supersedes` lists replaced ADR IDs. |
| `capyflow show <id> [--at <revision>]` | Read a feature, change or ADR by ID, including incoming references. `--at` looks at a Git revision; omit it to read the worktree. |
| `capyflow docs check [--at <revision>]` | Validate the structure, references and completeness of `docs/capyflow/` records. `--at` checks a Git revision; omit it to check the worktree. |

### Git delivery

| Command | Purpose and parameters |
| --- | --- |
| `capyflow limit <step>` | Record the explicitly chosen delivery limit: `development` stops after development, `commit` after a local commit, `push` after pushing, and `pr` after opening a PR. |
| `capyflow commit --files <paths...> [--message <subject>] [--approve <token>]` | Preview or commit selected changes. `--files` is required and takes changed paths relative to the repository root. `--message` supplies a subject; the default uses the feature ID and change title. |
| `capyflow push <remote> <target> [--approve <token>]` | Preview or push the current `HEAD`. `<remote>` is an existing Git remote name; `<target>` is the **remote branch that receives the push**. |
| `capyflow pr <remote> <target> --body <text> [--retarget] [--approve <token>]` | Preview or open a GitHub PR for the current branch. `<remote>` is a GitHub remote name; `<target>` is the **branch to merge into**; `--body` is the required description. If the user approves changing the original target, supply `--retarget` in both the preview and approval calls; it does not rewrite the original setup or edit an existing PR. Requires finalized development, the exact source commit already pushed, and authenticated `gh`. |

`--approve <token>` is the token returned by the preview for that commit, push or PR. Without it the delivery operation doesn't run. If the preview changes, obtain fresh approval. A commit refuses selected files that have both staged and unstaged edits.

### Check before merge

| Command | Purpose |
| --- | --- |
| `capyflow cross-check <target> [--repo <owner/repo>] [--file <json>]` | Prepare the target, candidate merge and relevant history for review. With `--file`, record the independent report and return a readiness result. Does not launch a reviewer or merge branches. |
| `capyflow readiness <target> [--repo <owner/repo>]` | Recalculate blockers and coverage gaps and check whether the saved Cross Check report is still current. |

| Parameter | Purpose |
| --- | --- |
| `<target>` | Intended merge target, as a Git ref that resolves to a commit. Use the same target when gathering, submitting and checking results. |
| `--repo <owner/repo>` | GitHub repository to query, using authenticated `gh`. Omitting it uses local evidence only and cannot establish remote PR or CI status. |
| `--file <json>` | `cross-check` only: path to the independent JSON report. It uses the development review format with `reviewer` set to `cross` and a matching candidate `snapshot`. |

### Git hooks

`capyflow hook <event> [args...]` is the internal entry point for managed Git hooks. `<event>` is `pre-commit` or `pre-push`. The former checks staged records and branch policy; the latter checks destination refs supplied by Git on standard input. `[args...]` accepts additional arguments from Git, which the current checks do not use.
