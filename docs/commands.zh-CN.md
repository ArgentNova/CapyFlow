# CapyFlow 命令参考

[首页](../README.zh-CN.md) · [开始使用](guide.zh-CN.md)

日常开发可以直接和 Agent 对话。这一页供你在终端检查状态、维护接入，或者核对 Agent 准备运行的命令。除了 `--help` 和 `--version` 等入口，示例在目标 Git 项目中运行。Windows PowerShell 如果拦截 `.ps1`，把 `capyflow` 换成 `capyflow.cmd`。

## 接入项目与维护

| 命令                                                  | 什么时候用                                                                                            |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `capyflow`                                            | 首次运行进入交互式接入；已接入时显示当前工作状态。                                                    |
| `capyflow init --lang zh-CN --agents opencode --json` | 以简体中文预览 OpenCode 接入。确认后用同样的配置加 `--apply`。                                        |
| `capyflow agent --agents opencode claude-code --json` | 预览更换宿主组合；列出所有要保留的宿主，再用 `--apply` 应用。                                         |
| `capyflow doctor`                                     | 检查托管的集成文件、模板和已启用的 Hook。                                                             |
| `capyflow config --json`                              | 查看生效的配置。`config --set <json>` 预览修改，加 `--apply` 保存；另加 `--personal` 可修改个人设置。 |
| `capyflow update --json`                              | 预览项目集成文件升级。先安装新版 CLI，再在每个已接入项目中确认并运行 `capyflow update --apply`。      |
| `capyflow uninstall --json`                           | 预览移除项目接入；确认后运行 `capyflow uninstall --apply`。项目记录和本地开发进度会保留。             |

接入时用 `--no-hooks` 跳过 CapyFlow 的 Git Hook，预览和应用时都要带上。已有冲突的 Hook 和自定义 `core.hooksPath` 会保留。如果启用了 CapyFlow Hook，要保持它引用的 CLI 路径可用。

`--agents` 接受 `opencode`、`claude-code` 和 `codex`。当前已实测 Windows 上的前两项；Codex 可选，但尚未实测。集成文件分别位于 `.opencode/`、`.claude/` 和 `.agents/`。OpenCode 和 Codex 接入会管理 `AGENTS.md` 中的 CapyFlow 区块；Claude Code 接入使用 `CLAUDE.local.md`。

## 查询、暂停与继续

| 命令                                            | 用途                                                              |
| ----------------------------------------------- | ----------------------------------------------------------------- |
| `capyflow status`                               | 看当前工作区、所选变更和下一步；加 `--json` 可查看完整状态。      |
| `capyflow list`                                 | 列出本地变更，找到要接续的 ID。                                   |
| `capyflow show <id>`                            | 查看项目记录；可加 `--at <revision>` 查询指定 Git 版本。          |
| `capyflow pause [id]` / `capyflow resume [id]`  | 暂停或继续变更；有多个变更时明确指定 ID。继续前核对工作区和状态。 |
| `capyflow cancel [id]` / `capyflow reopen [id]` | 取消变更或重新打开变更。                                          |
| `capyflow docs check`                           | 校验 `docs/capyflow/` 的项目记录和引用。                          |

## 开发与验证

这些命令通常由 Agent 按会话中的决定调用。可通过 `capyflow <命令> --help` 查看参数。

| 命令                                                                              | 用途                                                                                                     |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `capyflow workspace options --json`                                               | 只读列出工作树、本地分支和本地已知的远程跟踪分支，不执行 fetch。                                         |
| `capyflow draft` / `capyflow confirm`                                             | 预览并批准开工计划后建立草稿；需求和设计确认后用 `confirm` 进入开发。实质性修订需再次确认。              |
| `capyflow feature` / `capyflow adr`                                               | 创建功能需求和设计，或记录重要的技术决策。                                                               |
| `capyflow task add <title>` / `capyflow task done <n>` / `capyflow task undo <n>` | 维护当前变更的任务；序号从 1 开始。                                                                      |
| `capyflow checks` / `capyflow verify`                                             | 查询建议的验证命令；记录实际运行的检查结果和验收证据。CLI 不运行这些检查，也不能独立证明它们确实执行过。 |
| `capyflow review`                                                                 | 独立开发审核的子命令入口；用 `capyflow review --help` 查看调用方式。                                     |
| `capyflow complete`                                                               | 完成开发阶段；用 `capyflow status --json` 确认 `checkpoint: completed` 和 `ready: true`。                |

从 `1.0.0-alpha.2` 开始，新建草稿分两步。例如，从 `main` 开始，在独立目录开发订单导出：

```powershell
capyflow workspace options --json
$plan = @('draft', 'order-export', '--title', '导出订单', '--feature', 'order-export',
  '--reason', '保留筛选结果', '--task', '验证 CSV 行顺序', '--base', 'refs/heads/main',
  '--mode', 'worktree', '--branch', 'feat/order-export', '--worktree', '..\orders-export',
  '--review', 'off', '--stop', 'development')
capyflow @plan --preview --json
```

看完预览并确认后，在原目录执行 `capyflow @plan --approve <预览返回的token> --json`。再到输出的 `root` 核对 `status --json`。预览令牌检查参数和工作区是否变化，无法验证谁点击了弹窗，也不拦截外部编辑器直接写文件。若中途失败先核对 Git 和工单状态，已创建的分支或目录不会自动删除。

`--mode` 可选 `current`（当前分支）、`branch`（在干净目录新建分支）、`worktree`（在新目录新建分支）、`reuse`（复用已有分支，已检出时指定实际工作树路径）。仅空仓库可选 `initial` 并省略 `--base`。`--review on|off` 和 `--stop development|commit|push|pr` 必填；`pr` 还需 `--target <目标分支>`。`status --json` 的 `workspaceSetup` 保存最初的选择，当前停止点以 `state.delivery.stop` 为准。旧工单文件格式不变，新工单的选择另存于 Git 公共目录的 `capyflow/workspaces/<ID>.json`。

## Git 交付

| 预览命令                                                 | 核对什么                                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------------ |
| `capyflow branch <name> --base <ref>`                    | 分支名和起点；可加 `--worktree <directory>`，确认后用 `--apply`。        |
| `capyflow commit --files <paths...> --message <subject>` | 提交文件和说明。若选中的同一文件同时有暂存和未暂存改动，先手动厘清范围。 |
| `capyflow push <remote> <branch>`                        | 远程、目标分支及将推送的提交。                                           |
| `capyflow pr <remote> <target> --body <text>`            | 目标分支、差异和说明；GitHub PR 操作需要 `gh` 和认证。                   |

`capyflow limit <development|commit|push|pr>` 记录用户明确选择的停止点。提交、推送、开 PR 的预览各自有审批令牌；用户确认范围和目的地后，才用相同命令加 `--approve <token>`。范围变化后重新预览。若宿主拒绝执行，操作仍是待处理状态。

如果开工时选的是合入 `main`，后来确认要改为 `release`，在 `pr` 命令的预览和批准两步都加 `--retarget`。重新检查目标差异和已有 PR，确认是否要另外开一个 PR。原始开工记录会保留。

## 合入前检查

- `capyflow cross-check <target> --json`：收集目标分支、候选合并结果和本地上下文，供独立审核员检查。审核完成后，宿主通过 `--file <json>` 录入报告。
- `capyflow readiness <target> --json`：查询当前候选的阻塞项和覆盖缺口。候选范围变化可能使旧结果失效；缺少远程或 CI 证据时不能据此判断它们已通过。
