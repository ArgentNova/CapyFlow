# CapyFlow 使用指南

[首页](../README.zh-CN.md) · [English](guide.en.md) · 简体中文 · [繁體中文](guide.zh-TW.md) · [日本語](guide.ja.md)

## 安装

当前版本是尚未发布的本地 Alpha。安装 Git 和 Node.js 24.11+（24.x）或 26。已在 Windows 的 OpenCode 和 Claude Code 中实测，其他环境仍需验证。

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd run typecheck
npm.cmd test
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.1.tgz
capyflow --version
```

全局安装是可选的。不安装时可用 `node <CapyFlow绝对路径>/dist/cli.mjs` 代替 `capyflow`。宿主需要能在 PATH 中找到命令。Git Hook 会引用实际 CLI 路径，安装后请保持路径稳定。上述是 Windows PowerShell 示例。

## 初始化项目

在可信的 Git 项目中运行 `capyflow`，选择语言和宿主，检查预览后确认安装。也可以分两步执行：

```powershell
capyflow init --lang zh-CN --agents opencode claude-code --json
capyflow init --lang zh-CN --agents opencode claude-code --apply
capyflow doctor
capyflow status --json
```

使用 `--no-hooks` 可不安装 Git Hook；已有冲突的 Hook 会被保留。`agent`、`update`、`uninstall` 先预览，确认后添加 `--apply`。卸载保留项目记录和本地进度。不要提交 `.capyflow/local/`。

## 开发一个需求

让宿主使用 CapyFlow Skill（支持时可使用 `/capyflow`）。例如：“为订单增加 CSV 导出，保留顺序和重复项，完成测试后停在提交前。” Agent 调查并提出需求与设计，确认后实现、验证，并维护项目记录。

`docs/capyflow/features/<feature>/requirements.md` 保存需求，`design.md` 保存设计和依赖；变更记录与代码一起受 Git 管理。本地进度保存在 Git 公共目录，`.capyflow/local/current.json` 标识当前工作区选择的变更。克隆不会自动带走本地进度和未提交修改。

使用 `capyflow status --json`、`capyflow list` 和 `capyflow show <id>` 检查状态。Agent 必须记录实际执行的测试；CLI 能校验记录，但无法独立证明测试确实执行过。相关内容变化后，旧验证可能失效。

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
