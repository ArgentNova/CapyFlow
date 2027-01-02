<div align="center">
  <img src="assets/capyflow-logo.svg" alt="CapyFlow logo" width="128">
  <h1>CapyFlow</h1>
  <p><strong>A calmer way to develop with AI agents.</strong></p>
  <p><a href="https://github.com/ArgentNova/CapyFlow/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush"><img src="https://github.com/ArgentNova/CapyFlow/actions/workflows/ci.yml/badge.svg?branch=main&amp;event=push" alt="CI on main"></a> <a href="https://turnspot.org/#/p/43"><img src="https://turnspot.org/api/badge/ArgentNova/CapyFlow?style=compact" alt="TurnSpot"></a></p>
  <p>English · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

**[Quick start](#quick-start)** · **[Open-source alternatives](#open-source-alternatives)** · **[Commands & Skill](docs/commands.en.md)** · **[User guide](docs/guide.en.md)**

## Vision

CapyFlow is a development workflow for your existing coding agent and Git project. The goal is to make a change easy to pick up again: another developer or agent should be able to find why it was made, how it was tested, and what remains when work is handed over. You keep your existing agent and model and decide what to build, when to accept the result, and how far to deliver.

## Why CapyFlow?

- **Your branch is green, but merging into `main` can still break things.** You add CSV export while `main` changes how orders are filtered. Git can merge cleanly and the export can still include the wrong orders. CapyFlow's Cross Check reviews the candidate merge into the chosen target and reports issues and gaps in coverage.
- **A new request lands and you forget to switch branches.** The export hasn't shipped yet, but the agent starts changing refunds on the same branch. Now both changes are in one PR. Before implementation, CapyFlow asks you to confirm the baseline, development branch, and workspace. Choose a new branch or a separate worktree when the work needs to stay separate.
- **You open a new session and don't know where to pick up.** Yesterday's work is half done, and the diff alone doesn't tell you which tasks or checks are still pending. In the original workspace, the agent can pick up from the agreed scope, task list, and verification records.
- **The code changes, but the technical docs fall behind.** The export rules have changed, but the design doc still describes the old behavior. CapyFlow makes maintaining related requirements and design docs part of the workflow, so the agent can update them in the same change and the docs can be reviewed and committed with the code.

## Open-source alternatives

**CapyFlow's CLI ties three questions to the same Git change: which version was verified, which delivery step was approved, and which target version the change was checked against.**

- **Verification and review are tied to a snapshot.** On handoff, the CLI checks the change's worktree, branch, and baseline. Test evidence and independent review reports apply to the content they covered; stale results can't certify the current version.
- **Approval is tied to a specific delivery action.** `commit`, `push`, and `pr` produce separate previews and approval tokens for the selected files, push destination, and PR diff. If the preview changes, approve it again. You can also stop at development complete, before staging anything.
- **Integration risk gets a separate check against the target branch.** [Cross Check](docs/commands.en.md#check-before-merge) gives an independent reviewer the candidate merge, relevant historical constraints, and affected callers. `readiness` reports blockers and coverage gaps; moving the target invalidates the old report.

| Project | How the documented workflow differs from CapyFlow |
| --- | --- |
| [GitHub Spec Kit](https://github.com/github/spec-kit) | Its [bundled workflow](https://github.github.io/spec-kit/workflows/overview.html) supports resuming runs and human review gates for specs and plans. CapyFlow also gates Git delivery actions and checks that each approval still matches its preview. |
| [OpenSpec](https://github.com/Fission-AI/OpenSpec) | Its [quickstart](https://openspec.dev/docs/quickstart) finishes by archiving the change and updating specs, with Git commits handled separately. CapyFlow records development complete, commit, push, and PR creation as separate stopping points. |
| [Superpowers](https://github.com/obra/superpowers) | Its [branch finishing skill](https://github.com/obra/superpowers/blob/main/skills/finishing-a-development-branch/SKILL.md) offers local merge, push and PR, or keeping the branch, and reruns tests after a local merge. CapyFlow approves push and PR creation separately and can independently review a specific candidate before merging. |
| [Trellis](https://github.com/mindfold-ai/Trellis) | Its [everyday workflow](https://docs.trytrellis.app/start/everyday-use) preserves context in tasks, specs, and journals and can request one confirmation for a batch commit plan. CapyFlow ties the handoff worktree, verified snapshot, and individual delivery approvals to one change. |

The comparison covers documented built-in workflows; extensions, custom workflows, and team scripts can add capabilities.

## Design and how it works

- **Match the process to the impact.** Questions can stay read-only, and isolated typos can be fixed and checked directly. Even a one-line business change warrants agreement on scope and acceptance criteria.
- **The Skill guides the agent; the CLI records state.** The host agent investigates, implements and runs the actual tests. The CLI records the approved scope, progress, verification evidence, and delivery previews. Changes can invalidate evidence and require fresh checks.
- **Keep project knowledge in Git and progress local.** Requirements, designs and change records under `docs/capyflow/` can travel with commits. `.capyflow/local/current.json` selects the work in this worktree; local change progress lives under Git's common directory. An ordinary clone doesn't carry that state.
- **Use separate checks and approvals.** Development review checks the implementation against the requirements. Cross Check looks at a candidate merge into a specific target. Commit, push, and PR creation each have their own preview and approval.

## Quick start

**Already using CapyFlow?** Upgrade the global CLI once, then run `capyflow update --json` in each project worktree to preview changes. See [Upgrade CapyFlow in an existing project](docs/guide.en.md#upgrade-capyflow-in-an-existing-project).

### 1. Install the CLI

You'll need Git, Node.js 24.11 or later in the 24.x line (or 26 and above), and a working coding agent.

- **CLI compatibility:** GitHub Actions tests the CLI, package installation and upgrades on Windows, Linux (Ubuntu) and macOS (Intel) with Node.js 24 and 26. Native Apple Silicon is outside this test matrix.
- **Agent integrations:** OpenCode and Claude Code have been tested on Windows. Agent integrations on other platforms and Codex on any platform remain unverified.

This alpha is not yet on npm. Build and install it from source using the commands for your system.

**Windows (PowerShell)**

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.3.tgz
capyflow.cmd --version
```

**macOS / Linux (Bash or Zsh)**

```sh
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx --yes pnpm@10.30.3 install --frozen-lockfile
npm pack
npm install -g ./capyflow-1.0.0-alpha.3.tgz
capyflow --version
```

`npm pack` builds the CLI before packaging. If it prints a different `.tgz` name, install the file it actually produced.

### 2. Set up your project

Run `capyflow` in the root of **the project you want to develop**, for example `D:\Code\shop`. In a new directory, run `git init` first. On first run, choose a CLI language and at least one agent, check the integration files and hook preview, then approve. If you already have Git hooks or want to skip them, see [Setup and maintenance](docs/commands.en.md#setup-and-maintenance).

Language and agent selection are enough for a first run. Project settings live in `.capyflow/config.yaml`; review can follow project policy, personal defaults, or a choice per change. Branch protection and required checks are optional team settings. The model and execution permissions stay in your agent host. See [Configuration and troubleshooting](docs/guide.en.md#configuration-and-troubleshooting).

### 3. Ask your agent for a change

Start a session in `shop` and say:

> Use CapyFlow to add CSV export for the order list. Export only the filtered rows and preserve order and duplicates. Show me the plan and acceptance criteria and wait for my approval before implementing.

**What will you be asked to choose?** Suppose `D:\Code\shop` is on `main`. The agent investigates and asks you to approve the proposal first, then presents setup choices through the host's native form or a numbered list. It carries forward explicit choices; saying “start” alone doesn't select them.

1. **What's the plan?** “I'll export the filtered rows without changing filter rules or permissions. If the list contains A, B, A, so does the CSV. Does that match your intent?” Approve or revise the scope.
2. **Which baseline and workspace?** Pick a real branch such as `main` as the baseline, then choose from the available options: stay on the current branch, create a branch here, use a separate worktree, or reuse an existing branch. A protected branch can still be a baseline. For instance, use `feat/order-export` in `D:\Code\shop-order-export` and leave the original checkout on `main`.
3. **Review, and how far should it go?** Choose independent requirements and code review unless policy requires it. Choose where to stop: development complete (no staging or commit), local commit, push, or PR. For a PR, choose the target separately. You can choose development complete now and extend the stop at acceptance; commit, push and PR still require separate approvals.
4. **Approve the setup preview.** Check the baseline commit, branch, directory, review and stopping point. The agent prepares the worktree and saves the draft only after approval. See [`workspace options` and `draft`](docs/commands.en.md#propose-and-confirm).

The order and options depend on the current worktree, project rules and host. The agent normally runs the commands below:

| Stage | What you see or decide | What the agent uses |
| --- | --- | --- |
| Check the workspace | The agent identifies the checkout and current change. If there is ambiguity, confirm which work or directory to use. | Load the [`capyflow` Skill](docs/commands.en.md#capyflow-skill) and run [`status` / `list`](docs/commands.en.md#inspect-pause-and-resume). |
| Propose and confirm | Approve scope and acceptance criteria, then choose the setup and approve the preview. The agent checks the target worktree before implementing. | **Requirements** and **Workspace** guidance; [`workspace options` / `draft` / `confirm`](docs/commands.en.md#propose-and-confirm), plus [`feature`](docs/commands.en.md#project-knowledge-and-history) as needed. |
| Implement and verify | See what changed, which checks actually ran, and what still lacks evidence. Confirm again if the scope changes materially. | **Development** and **Knowledge** guidance; [`task` / `checks` / `verify`](docs/commands.en.md#implement-and-verify) and [project records](docs/commands.en.md#project-knowledge-and-history). |
| Review and finalize | If independent review is enabled, two reviewers check requirements and implementation. Unavailable reviewers leave the review pending. Once finalized, stop where requested. | **Review** guidance; [`review`](docs/commands.en.md#independent-development-review), then [`complete` / `status`](docs/commands.en.md#implement-and-verify). |
| Deliver or check integration, if requested | Approve the files, push destination, and PR target separately if you later ask for delivery. Ask for Cross Check when you want to assess a merge into `main`. | **Delivery** / **Cross Check** guidance; [`limit` / `commit` / `push` / `pr`](docs/commands.en.md#git-delivery), [`cross-check` / `readiness`](docs/commands.en.md#check-before-merge). |

For more examples, see [Starting a new project](docs/guide.en.md#starting-a-new-project) and [Adopting an existing project](docs/guide.en.md#adopting-an-existing-project).

## License

See [LICENSE](LICENSE).
