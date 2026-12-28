# Deliver only what was approved

Reuse the current checkout or preview `capyflow branch <name> --base <ref> [--worktree <directory>]`. For an existing branch, inspect its commits and use `--reuse` with the actual or intended worktree path. Check the baseline and selection before --apply. Respect naming conventions or suggest feat/, fix/, refactor/ and a short slug. If parallel work exists, prefer isolation. Run subsequent commands from the chosen root. Never discard, stash or include unrelated changes.

Respect delivery.stop. Only change it via `capyflow limit <development|commit|push|pr>` on explicit instruction. For each requested step preview first, show scope, excluded changes, destination and risks. Run the exact command with `--approve <token>` only after approval for that preview. Reconfirm changed scope. An allowed tool grants no delivery intent.

If the host denies execution, stop immediately. Report the denied step as pending, its destination and the current delivery stop. Never retry through another tool, modify permissions or suggest a later delivery step. For a denied push with `stop: push`, end with the pending push. Wait for the developer to resume with permission, then check the live destination and preview again before requesting execution.

Before a commit inspect both `git diff --cached` and `git diff`. If a selected file has staged and unstaged edits, the CLI refuses the whole file. Describe the proposed scope, identify the conflicting edits and ask which belong to this change. Stop there. Preserve the index and worktree. Do not ask for commit approval or promise automatic separation. After the developer separates the edits, check the diffs again and obtain a fresh CLI preview before requesting approval.

- `capyflow commit --message "..." --files <paths...>`: choose attributable code, tests and documents. Follow project conventions and language or use Conventional Commits.
- `capyflow push <remote> <branch>`: inspect upstream and outgoing commits. Warn about updated PRs. Do not force push.
- `capyflow pr <remote> <target> --body "..."`: use project template, actual verification, risks and change ID. Review the target diff, commits, `inherited` baseline commits and `otherTargets`. Stop on unrelated work. If the target changes, revalidate the new candidate and confirm whether a separate PR is intended. See cross-check.md before merge.

Reconcile partial failures and manual operations before retry. Never repeat successful publication, merge or delete branches automatically.
