# CapyFlow user guide

[Home](../README.md) · [Commands & Skill](commands.en.md) · English · [简体中文](guide.zh-CN.md) · [繁體中文](guide.zh-TW.md) · [日本語](guide.ja.md)

## Quick start

### 1. Install the CLI

You'll need Git, Node.js 24.11 or later in the 24.x line (or 26 and above), and a working coding agent. This alpha has been tested on Windows with OpenCode and Claude Code. CapyFlow hasn't been published to npm; build and install it from source in PowerShell:

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.2.tgz
capyflow --version
```

`npm pack` builds the CLI first. If it prints a different `.tgz` name, install the file it actually produced.

### 2. Set up your project

1. Enter the root of **the project you want to develop**, for example `D:\Code\shop`. In a new directory, run `git init` first.
2. Run `capyflow`. On the first run, select a CLI language and one or more agents.
3. Read the integration files and hooks in the preview, then approve. Check the preview for notices about existing hooks or a custom `core.hooksPath`. After setup, use `capyflow doctor` to check the integration.

Language and agent selection are enough for a first run. CapyFlow creates a default `.capyflow/config.yaml` only if one doesn't exist. You can configure review, protected branches and required checks later. The agent host handles model selection, sign-in and execution permissions.

### 3. Start your first change

Open an agent session in the project, say “Use CapyFlow”, and describe what you want. Approve the plan and acceptance criteria, then choose a baseline branch, development branch and worktree, independent review, and a delivery stop. If you choose PR, select the merge target separately. The agent prepares the worktree and creates the draft after you approve the setup preview. You can pick development complete and decide at acceptance whether to extend the stop to commit, push, or PR. Try the scenario below that fits your project.

## Starting a new project

For a new team to-do app, start with one end-to-end action: create a to-do and see it in the list. Run `git init` and connect CapyFlow. If you want a separate branch or worktree from a baseline, make sure that baseline already has a Git commit.

> Use CapyFlow to start a team to-do app. The first version only creates and lists to-dos. Ask me about decisions that matter for this slice, then show me a minimal plan and testable acceptance criteria. Leave accounts, roles and notifications for later. Wait for confirmation before implementing.

1. **Agree on the first slice.** Decide, for example, whether empty titles are allowed and whether to-dos must survive a refresh.
2. **Build one complete path.** Enter a title, save it and see the result. Ask the agent to record the agreed behavior, necessary design decisions and actual checks using the [Knowledge guidance](commands.en.md#project-knowledge-and-history).
3. **Try the result.** Follow the run instructions and check each acceptance criterion. If something new comes up, decide whether it changes this proposal or belongs in a later change.

## Adopting an existing project

Start with one real change. Suppose `shop` already exports CSV, but `report.mjs` drops repeated rows:

> Use CapyFlow to investigate why CSV export loses duplicate rows. Read the export code, callers and tests without editing files. Show me where rows disappear, what determines their order, and a minimal fix with a regression test.

1. **Check the evidence.** `report.mjs` and `shop.test.mjs` can establish current behavior. Decide which observations are rules the team wants to preserve.
2. **Confirm the boundary.** For example, keep order and duplicates while leaving filters, columns and permissions as they are. Ask for a test that fails before the fix and passes after it.
3. **Record what this change needs.** Keep confirmed requirements, observed behavior and open questions separate. Adopt other modules as you work on them.

## Review and delivery

- **Accept based on evidence.** Ask for the actual checks, acceptance results and gaps. If independent review is enabled, check that both the requirements and code reviews have returned. An unavailable reviewer leaves the work pending. See [Independent development review](commands.en.md#independent-development-review).
- **Say where to stop.** For example, “stop at development complete”, “commit locally only”, “push to `origin` on `feat/order-export`”, or “open a PR into `main`”. Check each preview before approval. If you later want to go past the current stop, say so explicitly. See [Git delivery](commands.en.md#git-delivery).

## Cross Check

Development review asks whether the change does what you agreed. Cross Check asks what happens when it meets the target branch. For example, a short export test may pass even though a session change breaks long-running reports that `main` allows to finish after sign-out.

> Run Cross Check before merging into `main`. Show me the candidate, affected callers, possible regressions and what wasn't covered.

Check the target and the evidence in the report. If the scope or target changes, check the new candidate. Local results do not establish remote PR or CI status. See [Check before merge](commands.en.md#check-before-merge).

## Resume and switch agents

Stop the previous writer, then open the new session in the **same worktree** with an integrated agent. If the change belongs to `D:\Code\shop-order-export`, don't start editing from `D:\Code\shop` on `main`.

> Use CapyFlow to continue order export. Tell me the selected change, branch, current checkpoint and next step first.

Confirm the ID if there are multiple changes. Explicitly resume paused work and read the live state again before editing. If status or resume fails, resolve it before writing. On another machine, only synced records and commits are available. See [Inspect, pause and resume](commands.en.md#inspect-pause-and-resume).

### Continue older work after upgrading

Stop the previous session and note the change ID, branch, tasks and delivery stop from `capyflow status --json`. After upgrading the CLI, preview `capyflow update --json` separately in each integrated worktree and apply with `capyflow update --apply` after review. In the new session, check `capyflow doctor` and `capyflow status --json`. Check whether verification is still current if tracked files changed.

Older changes show `workspaceSetup: null` because their setup choices were not recorded separately. Keep the original ID, baseline, worktree and progress. Setup selection is for new changes.

## Configuration and troubleshooting

| Decision | Where to make it |
| --- | --- |
| CLI language and which agents to connect | Choose during setup. Use `capyflow agent` to preview changes to the set of agents. |
| Your default language and review preference | Use the `capyflow config` menu. Personal settings default to `.capyflow/config.yaml` under your home directory. |
| Required review, protected branches, and required checks | Project `.capyflow/config.yaml`. Use `capyflow config --json` to see effective settings. Commit project policy to share it. |
| Model, sign-in and execution permissions | Configure them in your agent host. GitHub PR operations also need an authenticated `gh`. |

Project settings can override a personal review default. Required review cannot be disabled on an individual draft. Branch protection is a project setting, separate from the interactive preferences. See [Personal and project settings](commands.en.md#personal-and-project-settings).

- **The agent can't find `capyflow`:** Check the host's `PATH`, then run `capyflow doctor` in the intended worktree.
- **No tasks after setup:** Setup installs rules and the Skill. Describe a change to start work.
- **Previous checks are stale:** Ask what changed and which checks need to be rerun.
- **What travels with Git?** Committed requirements, design, change records and project config can be shared. Local selection, progress and uncommitted files don't travel with a clone. Keep `.capyflow/local/` out of commits.
