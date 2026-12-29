# CapyFlow guide

[Home](../README.md) · English · [简体中文](guide.zh-CN.md) · [繁體中文](guide.zh-TW.md) · [日本語](guide.ja.md)

## Install

This is an unpublished local alpha. Install Git and Node.js 24.11+ (24.x) or 26. Windows with OpenCode and Claude Code has been exercised; other environments need validation.

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd run typecheck
npm.cmd test
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.2.tgz
capyflow --version
```

Global installation is optional. Without it, use `node <absolute-path-to-CapyFlow>/dist/cli.mjs` instead of `capyflow`. Hosts need the command on their PATH. Keep the executable at a stable path: installed Git hooks refer to it. These commands are PowerShell examples; `.cmd` is Windows-specific.

## Set up a project

In a trusted Git checkout, run `capyflow` for interactive setup. Choose a language and host, review the preview and approve installation. For scripting:

```powershell
capyflow init --lang zh-CN --agents opencode claude-code --json
capyflow init --lang zh-CN --agents opencode claude-code --apply
capyflow doctor
capyflow status --json
```

Use `--no-hooks` to leave Git hooks disabled. Existing conflicting hooks are preserved. `agent`, `update` and `uninstall` preview changes; add `--apply` only after review. Uninstall preserves project records and local progress. Keep `.capyflow/local/` out of commits.

## Work on a change

For a new change, the skill asks for a baseline branch, a development branch and workspace, review and a delivery stop. Check the final preview before answering. `capyflow workspace options --json` lists local branches and cached remote-tracking branches. New drafts require `--preview` followed by the same options with `--approve <token>` instead. The token binds the plan; the host handles user interaction. Existing changes keep their ID, tasks and checkpoint. After a CLI upgrade preview `capyflow update --json` separately in each worktree and apply only after review.

Ask the host to use the CapyFlow skill (or `/capyflow` where supported). For example: “Add CSV export, preserve order and duplicates, run tests, and stop before committing.” The agent investigates scope, proposes requirements and design, implements and verifies the approved change, and maintains the records.

`docs/capyflow/features/<feature>/requirements.md` holds requirements; `design.md` holds design and dependencies. Change records are tracked alongside code. Local progress is under Git's common directory, and `.capyflow/local/current.json` selects a change in the current workspace. Local progress and uncommitted work do not automatically travel with a clone.

Use `capyflow status --json`, `capyflow list`, and `capyflow show <id>` to inspect state. The agent records actual test evidence; the CLI validates records but cannot independently verify that a reported test really ran. Evidence becomes stale when relevant content changes.

## Review and delivery

When enabled, development review requires independent reviewers. If a required reviewer is unavailable, the review remains pending. Do not substitute self-review. The agent should report actual findings and evidence.

Development approval does not authorize Git delivery. Request the desired stop explicitly: `development`, `commit`, `push`, or `pr`. Preview `capyflow commit --files <paths...>`, `capyflow push <remote> <branch>`, or `capyflow pr <remote> <target> --body <text>` separately. Check the scope, destination and token before approving. Mixed staged and unstaged ownership requires manual separation. The host controls permissions and may deny an action.

## Cross Check

Before integration, `capyflow cross-check <target> --json` gathers the target, candidate merge and other local context. An independent Cross Checker reviews supplied code, relevant history, callers, supported branches and verification evidence. After the host records its report, `capyflow readiness <target> --json` shows blockers and gaps. Changes to the scope invalidate old results. Local checks do not establish remote PR or CI status. GitHub operations require `gh` and authentication.

## Resume and switch agents

Stop the previous writer before handing over. In the same worktree, inspect `capyflow list` and `capyflow status --json`, then explicitly `capyflow resume <change-id>` if needed. Check the selected ID, worktree and checkpoint before editing. If status or resume is denied, stop; saved context may be stale. A different machine only has records and commits that were actually synced.

## Configuration and troubleshooting

`capyflow config --json` shows effective settings. `config --set <json>` previews a project override; `--personal` selects personal preferences. Add `--apply` to persist after review. The CLI does not run commands taken from project YAML.

- **Command not found:** check the host PATH, then run `capyflow doctor` in the intended worktree.
- **Missing reviewer:** leave review pending and report the unavailable capability.
- **Stale evidence:** inspect changed code and documents, reopen if needed, revalidate and request a fresh review.
- **Denied delivery:** stop. Once permission is restored, inspect a fresh preview and obtain a new approval.
- **Remote or CI unavailable:** report the gap; do not infer that a PR or check passed.
