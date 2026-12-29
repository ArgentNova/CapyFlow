<div align="center">
  <img src="assets/capyflow-logo.svg" alt="CapyFlow logo" width="128">
  <h1>CapyFlow</h1>
  <p><strong>A calmer way to develop with AI agents.</strong></p>
  <p>English · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

**[Quick start](#quick-start)** · **[Open-source alternatives](#open-source-alternatives)** · **[Commands & Skill](docs/commands.en.md)** · **[User guide](docs/guide.en.md)**

## Vision

CapyFlow is a development workflow for your existing coding agent and Git project. The goal is to make a change easy to pick up again: another developer or agent should be able to find why it was made, how it was tested, and what remains when work is handed over. You keep your existing agent and model and decide what to build, when to accept the result, and how far to deliver.

## Why CapyFlow?

Ask an agent for CSV export and you might get a working button that exports every order, when you meant to export the filtered list. A month later, someone has to dig through chat to find out whether preserving duplicate rows was intentional. And even a passing test suite may miss an interaction with a new filter on `main`.

CapyFlow gives that work a repeatable path: agree on observable behavior, implement and record the checks, and assess the target branch separately when integration risk warrants it. The next change can start from code and project records.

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

### 1. Install the CLI

You'll need Git, Node.js 24.11 or later in the 24.x line (or 26 and above), and a working coding agent. This local alpha has been tested on Windows with OpenCode and Claude Code. Codex is selectable but untested. CapyFlow hasn't been published to npm; build the package from source in PowerShell:

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.1.tgz
capyflow --version
```

`npm pack` builds the CLI before packaging. If it prints a different `.tgz` name, install the file it actually produced.

### 2. Set up your project

Run `capyflow` in the root of **the project you want to develop**, for example `D:\Code\shop`. In a new directory, run `git init` first. On first run, choose a CLI language and at least one agent, check the integration files and hook preview, then approve. If you already have Git hooks or want to skip them, see [Setup and maintenance](docs/commands.en.md#setup-and-maintenance).

Language and agent selection are enough for a first run. Project settings live in `.capyflow/config.yaml`; review can follow project policy, personal defaults, or a choice per change. Branch protection and required checks are optional team settings. The model and execution permissions stay in your agent host. See [Configuration and troubleshooting](docs/guide.en.md#configuration-and-troubleshooting).

### 3. Ask your agent for a change

Start a session in `shop` and say:

> Use CapyFlow to add CSV export for the order list. Export only the filtered rows and preserve order and duplicates. Show me the plan and acceptance criteria and wait for my approval before implementing.

**What will you be asked to choose?** Suppose `D:\Code\shop` is on `main` and you haven't picked a branch, review mode or delivery stop. The host can offer native choices or the agent can present numbered options in chat. It reuses decisions you've already made, and you can defer the delivery choice until acceptance.

1. **Where should the work happen?** “Stay on this branch, create `feat/order-export` in this checkout, or start from `main` in a separate worktree?” If you choose the worktree, the agent previews the branch, baseline and `D:\Code\shop-order-export`. After approval it creates the worktree and leaves the original checkout on `main`. See [`branch`](docs/commands.en.md#choose-a-branch-and-worktree).
2. **What's the plan, and should it get independent review?** “I'll export the filtered rows without changing filter rules or permissions. If the list contains A, B, A, so does the CSV. Does that match your intent?” Approve or revise the scope. If policy or a personal default hasn't settled the review choice, the agent can ask whether to enable independent requirements and code reviews.
3. **How far should it go?** The agent can ask: “Stop at development complete (no staging or commit), commit locally, push to `origin/feat/order-export`, or open a PR into `main`?” Choose development complete to stop after verification and finalization. You can also decide later. Even if you choose PR, commit, push and PR creation each require their own preview and approval. See [`limit` and delivery commands](docs/commands.en.md#git-delivery).

The order and options depend on the current worktree, project rules and host. The agent normally runs the commands below:

| Stage | What you see or decide | What the agent uses |
| --- | --- | --- |
| Check the workspace | The agent identifies the checkout and current change. If there is ambiguity, confirm which work or directory to use. | Load the [`capyflow` Skill](docs/commands.en.md#capyflow-skill) and run [`status` / `list`](docs/commands.en.md#inspect-pause-and-resume). |
| Propose and confirm | Review scope, exclusions, and an acceptance example: filtered rows A, B, A should export as A, B, A. Confirm the plan and, if needed, the workspace and review choice. | **Requirements** guidance; [`branch`](docs/commands.en.md#choose-a-branch-and-worktree) if needed, then [`draft` / `feature` / `confirm`](docs/commands.en.md#propose-and-confirm). |
| Implement and verify | See what changed, which checks actually ran, and what still lacks evidence. Confirm again if the scope changes materially. | **Development** and **Knowledge** guidance; [`task` / `checks` / `verify`](docs/commands.en.md#implement-and-verify) and [project records](docs/commands.en.md#project-knowledge-and-history). |
| Review and finalize | If independent review is enabled, two reviewers check requirements and implementation. Unavailable reviewers leave the review pending. Once finalized, stop where requested. | **Review** guidance; [`review`](docs/commands.en.md#independent-development-review), then [`complete` / `status`](docs/commands.en.md#implement-and-verify). |
| Deliver or check integration, if requested | Approve the files, push destination, and PR target separately if you later ask for delivery. Ask for Cross Check when you want to assess a merge into `main`. | **Delivery** / **Cross Check** guidance; [`limit` / `commit` / `push` / `pr`](docs/commands.en.md#git-delivery), [`cross-check` / `readiness`](docs/commands.en.md#check-before-merge). |

For more examples, see [Starting a new project](docs/guide.en.md#starting-a-new-project) and [Adopting an existing project](docs/guide.en.md#adopting-an-existing-project).

## License

See [LICENSE](LICENSE).
