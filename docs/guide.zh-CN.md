# CapyFlow 使用指南：安装与第一个任务

[首页](../README.zh-CN.md) · [English](guide.en.md) · 简体中文 · [繁體中文](guide.zh-TW.md) · [日本語](guide.ja.md)

CapyFlow 把需求、设计、实现和验证串成一条工作流。你在终端安装 CLI、在项目里接入 Agent，然后在 Agent 会话中描述需求、确认方案并决定做到哪一步。

## 安装

需要 Git、Node.js 24.11 或更新的 24.x（也接受 26 及以上），以及一个已安装的编码 Agent。当前 Alpha 已在 Windows 上用 OpenCode 和 Claude Code 实测；其他环境仍需验证。

CapyFlow 尚未发布到 npm 公共仓库。目前从 GitHub 拉取源码、打包，再全局安装本地包。下面以 Windows PowerShell 为例：

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.1.tgz
capyflow.cmd --version
```

版本检查应显示 `1.0.0-alpha.1`。`npm pack` 会自动构建并输出包文件名；如果检出的是不同版本，安装时使用它实际输出的文件名。`npm run typecheck` 和 `npm test` 是开发检查，不是安装步骤。

后续示例使用 `capyflow`；若 PowerShell 拦截 `.ps1`，用 `capyflow.cmd`。不想全局安装时，构建后可以用 `node <CapyFlow 绝对路径>/dist/cli.mjs` 直接调用 CLI。Agent 也需要能调用 CLI；如果它在安装前就已启动，重启后再确认。CapyFlow 的 Git Hook 引用实际 CLI 路径，启用 Hook 后请保持该路径可用。

## 初始化项目

全局安装只提供命令；还要在**准备开发的 Git 项目**中接入 Agent。进入你信任的项目根目录，而不是刚才用于打包的 CapyFlow 源码目录。新项目可以先用 `git init` 建立仓库。

```powershell
cd 'D:\Code\your-project'  # 替换为你的项目路径
capyflow
```

首次运行时，选择语言和实际使用的宿主，检查预览中的文件与 Hook，再确认写入。已初始化的项目中，直接运行 `capyflow` 会显示工作流状态。

也可以显式指定宿主，先预览再应用。下例接入两个宿主；只用一个时，保留对应的名称即可。

```powershell
capyflow init --lang zh-CN --agents opencode claude-code --json
# 检查上一条命令的预览后再执行
capyflow init --lang zh-CN --agents opencode claude-code --apply
capyflow doctor
```

`doctor` 会检查集成文件和已启用的 Hook。`--no-hooks` 可在预览和应用时使用，跳过安装 CapyFlow 的 `pre-commit` 和 `pre-push` Hook；已有冲突的 Hook 或自定义 `core.hooksPath` 会保留。

| 宿主 | 接入参数 | 主要项目文件 |
| --- | --- | --- |
| OpenCode | `opencode` | `AGENTS.md`、`.opencode/skills/capyflow/`，以及审核员与插件配置 |
| Claude Code | `claude-code` | `CLAUDE.local.md`、`.claude/skills/capyflow/` |
| Codex（CLI 可选，尚未实测） | `codex` | `AGENTS.md`、`.agents/skills/capyflow/` |

已有项目要更换宿主组合时，运行 `capyflow agent --agents <宿主...> --json` 预览，确认后运行同一命令加 `--apply`；列表应包含所有想保留的宿主。初始化不会创建示例任务。

## 你的第一个任务

在刚初始化的项目里开一个新 Agent 会话，明确要求使用 CapyFlow Skill。在支持的宿主上也可用 `/capyflow`。建议从边界清楚、有明确验收条件的需求开始。例如，有订单模块的项目可以发送：

> 使用 CapyFlow，给现有订单列表加 CSV 导出。保持列表里的顺序，保留重复记录。先给我看方案和验收条件，确认后再实现。测试通过后停在开发完成，不暂存、不提交。

1. **确认方案**：Agent 先阅读现有实现和项目约定，说明改动范围、方案与验收条件。确认前可以继续澄清需求，例如明确导出当前筛选结果还是所有订单。
2. **实现和验证**：确认后，Agent 按方案实现并记录实际运行的检查及结果。如果启用了独立审核，Agent 还需要处理审核结果；审核员不可用时会保持待处理。
3. **检查结果**：让 Agent 汇报实际改动、验收结果和当前停止点。终端运行 `capyflow status` 看下一步，或运行 `capyflow status --json` 看详情。开发完成时应看到 `checkpoint: completed` 与 `ready: true`。示例明确停在 `development`，因此此时不会暂存或提交。

如果关闭了会话，在同一工作区打开新会话，让 Agent 使用 CapyFlow 继续。可以先用 `capyflow list` 找到变更 ID，再用 `capyflow resume <change-id>` 明确选择；交接细节见[恢复与切换 Agent](#恢复与切换-agent)。

## 文件与进度在哪里

| 位置 | 用途 |
| --- | --- |
| `.capyflow/config.yaml` | 项目配置，可随仓库共享。 |
| `docs/capyflow/features/<feature>/requirements.md` 和 `design.md` | 功能需求、设计与依赖。项目知识和变更记录可与代码一起提交。 |
| `.capyflow/local/` | 当前工作区的安装记录与变更选择；不要提交。 |
| Git 公共目录 | 本地开发进度；克隆不会带走这些进度或未提交修改。 |

使用 `capyflow status --json`、`capyflow list` 和 `capyflow show <id>` 查询状态与记录。CLI 能校验记录，但无法独立证明测试确实执行过；相关内容变化后，旧验证可能失效。

## 审核与交付

启用开发审核时需要独立审核员；必需审核能力不可用时保持待处理，不用自审冒充独立审核。Agent 应报告实际发现与证据。

开发授权不等于交付授权。明确选择 `development`、`commit`、`push` 或 `pr` 停止点。分别预览 `capyflow commit --files <paths...>`、`capyflow push <remote> <branch>`、`capyflow pr <remote> <target> --body <text>`，核对范围、目的地和令牌后再批准。同一文件混合暂存和未暂存归属时需手动分离。宿主管理执行权限，可能拒绝操作。

## Cross Check

集成前运行 `capyflow cross-check <target> --json` 收集目标分支、候选合并结果和其他本地上下文。独立 Cross Checker 根据提供的代码、历史、调用方、维护分支和测试证据检查风险。宿主录入报告后，通过 `capyflow readiness <target> --json` 查看阻塞与覆盖缺口。范围变化会使旧结果失效。本地检查不能证明远程 PR 或 CI 状态；GitHub 操作需要 `gh` 和认证。

## 恢复与切换 Agent

交接前停止旧写入者。在同一工作区检查 `capyflow list` 和 `capyflow status --json`，必要时明确执行 `capyflow resume <change-id>`。编辑前核对变更 ID、工作区和检查点。如果状态或恢复命令被拒绝，应停止操作；保存的上下文可能已过期。另一台机器只能恢复实际同步的记录和提交。

## 配置与常见问题

`capyflow config --json` 查看有效设置。`config --set <json>` 预览项目配置；`--personal` 选择个人配置。检查后添加 `--apply` 保存。CLI 不会自动执行项目 YAML 中的命令。

- **找不到命令**：检查宿主 PATH，在目标工作区运行 `capyflow doctor`。
- **审核员不可用**：保持审核待处理，并报告缺失的能力。
- **验证过期**：检查代码和文档变化，必要时重新打开变更、验证并发起新审核。
- **交付被拒绝**：立即停止；恢复权限后重新预览并获得新的批准。
- **远程或 CI 不可用**：明确报告覆盖缺口，不要推断 PR 或检查已通过。

## 升级与卸载

升级分两步：先用新版源码打包并全局安装新版 CLI，然后在每个已接入的项目里运行 `capyflow update --json` 预览模板变更。确认后运行 `capyflow update --apply`，再用 `capyflow doctor` 检查。只升级 CLI 不会自动更新项目里的集成文件。

移除项目接入时，先运行 `capyflow uninstall --json`，确认范围后再运行 `capyflow uninstall --apply`。项目记录和本地开发进度会保留。
