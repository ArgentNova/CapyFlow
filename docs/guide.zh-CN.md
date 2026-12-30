# CapyFlow 使用手册

[首页](../README.zh-CN.md) · [相关命令与 Skill](commands.zh-CN.md) · [English](guide.en.md) · 简体中文 · [繁體中文](guide.zh-TW.md) · [日本語](guide.ja.md)

## 快速开始

已接入的项目可以直接看[在已有项目中升级 CapyFlow](#在已有项目中升级-capyflow)。

### 1. 安装 CLI

准备 Git、Node.js 24.11 或更新的 24.x（也支持 26 及以上）和已经能正常使用的编码 Agent。当前 Alpha 已在 Windows 上用 OpenCode 和 Claude Code 实测。CapyFlow 尚未发布到 npm，在 PowerShell 从源码打包安装：

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.3.tgz
capyflow --version
```

`npm pack` 会先构建 CLI；如果输出的 `.tgz` 名称不同，安装时使用实际文件名。

### 2. 初始化你的项目

1. 进入**你要开发的项目**根目录，例如 `D:\Code\shop`。如果是新目录，先运行 `git init`。
2. 运行 `capyflow`。首次运行时选择 CLI 语言和要接入的 Agent（可多选）。
3. 检查文件和 Git Hook 的预览，再确认应用。如果项目已有 Hook 或设置了 `core.hooksPath`，留意预览提示。接入后可以运行 `capyflow doctor` 检查。

首次试用只需选语言和 Agent。项目没有 `.capyflow/config.yaml` 时会生成默认文件；已有配置会保留。审核、保护分支和必验项可以按团队需要再设置。模型、登录和执行权限由 Agent 宿主管理。

### 3. 发起第一项需求

在刚接入的项目中打开 Agent 会话，说「使用 CapyFlow」，再描述你想要的行为。先确认方案和验收条件；再选基线分支、开发分支与 worktree，以及独立审核和交付停止点。开 PR 要另选合入目标。核对开工预览并明确批准后，Agent 才会准备工作区并建立草案。你可以先选「开发完成」，验收后再决定是否延长到提交、推送或开 PR。下面选一个与你相符的场景试一次。

## 从零开始的项目

比如要做一个团队待办工具，第一步只跑通「创建待办并在列表看到它」。在新目录初始化 Git，再接入 CapyFlow。如果想从基线另建开发分支或 worktree，先有一笔基线提交供分支命令使用。

> 使用 CapyFlow 从零开始做一个团队待办工具。第一版只做创建和查看待办。技术栈还没定，请先问我会影响这一步的关键问题，再给出最小方案和可验证的验收条件。账号、成员权限和通知留到以后。等我确认后再实现。

1. **先确认第一版的边界。** 例如能不能提交空标题、刷新后要不要保留、做到什么程度算完成。
2. **确认后跑通一条完整路径。** 输入标题、保存、在列表看到结果。请 Agent 留下运行方法和实际测试结果，并用 [Knowledge 指引](commands.zh-CN.md#项目知识与历史)记录已经定下的需求和必要设计。
3. **按实际行为验收。** 照说明操作一遍，核对实现与验收条件。有新想法时，明确它是本次要重谈的范围，还是留到下一项。

## 已有项目怎么接入

选一个范围明确的真实需求，让 Agent 先理解相关模块。比如 `shop` 已经能导出订单，但 `report.mjs` 会漏掉当前列表里的重复行：

> 使用 CapyFlow 处理订单导出漏掉重复行的问题。先只调查，不改文件。请读导出代码、调用方和测试，指出重复行在哪里丢失、现有顺序由谁决定，再给我一个最小修复方案和回归测试建议。

1. **核对现状。** 读取 `report.mjs` 或 `shop.test.mjs` 可以发现当前行为；是否要把它当作长期约束，由你确认。
2. **确认改动边界。** 例如「保留列表顺序和重复项，筛选、字段、权限维持现状」。请 Agent 加一个能在修复前失败、修复后通过的回归用例。
3. **只记录这次用得上的知识。** 已确认的业务规则、代码能证明的当前行为、尚未决定的问题分别写。没有必要先给旧项目做全量补档。

## 审核与交付

- **验收看证据。** 让 Agent 列出改动、实际执行的检查、各项验收结果和未覆盖的风险。启用独立审核时，问清需求审核、代码审核是否都完成；审核员不可用时会留下待处理项。见[独立开发审核](commands.zh-CN.md#独立开发审核)。
- **明确停在哪里。** 可以说「开发完成就停」「只提交到本地」「推送到 `origin` 的 `feat/order-export`」「向 `main` 开 PR」。每一步都看实际预览再批准。当前停在 `development`，后来要继续交付时，先明确新的停止点。见 [Git 交付](commands.zh-CN.md#git-交付)。

## Cross Check

开发审核关注「这项改动有没有做对」；准备合入时，Cross Check 关注「放进这个目标分支后，会不会和已有行为冲突」。例如导出通过了小数据测试，但 `main` 上允许长任务跨过登录过期，权限改动可能让报表跑到一半就失败。

> 合入 `main` 前做一次 Cross Check。请说明候选版本、受影响的调用方、可能的回归，以及没有验证到的地方。

核对报告里的目标分支、具体证据和覆盖缺口。目标或代码变化后要重查；本地报告不能证明远程 PR 或 CI 已通过。见[合入前检查](commands.zh-CN.md#合入前检查)。

## 恢复与切换 Agent

先停下旧会话对文件的写入，然后在**同一 worktree** 打开已接入的 Agent。比如原任务在 `D:\Code\shop-order-export`，不要从 `D:\Code\shop` 的 `main` 开始改。

> 用 CapyFlow 继续订单导出。先告诉我当前选中的变更、分支、做到哪一步，以及接下来准备做什么。

有多个变更时核对 ID；暂停过的任务要显式恢复，再读一次实时状态。如果恢复失败，先解决原因再改文件。换机器时，只能接续实际同步过去的提交和记录。见[查询、暂停与继续](commands.zh-CN.md#查询暂停与继续)。

## 在已有项目中升级 CapyFlow

**全局 CLI 升级一次，每个已接入的工作区分别更新。** `capyflow update` 使用本机 CLI 自带的模板刷新当前工作区的接入文件，不会下载新版 CLI。已经装好目标版本？直接从第 2 步开始，无需重新初始化。

升级前先让旧 Agent 会话停止写入。如果有未完成的需求，在原工作区运行 `capyflow status --json`，记下变更 ID、分支、任务和交付停止点。以下 PowerShell 示例中的路径和包名请换成自己的。

### 1. 升级全局 CLI

- **已有可信的新版 `.tgz`**：跳过打包，直接执行下方的 `npm.cmd install -g`。
- **从源码打包**：在 CapyFlow 源码目录确认当前分支跟踪的是目标上游分支。若已检出指定版本，跳过 `git pull --ff-only`。任一步失败时，先解决问题再继续。

```powershell
cd D:\Code\CapyFlow
git pull --ff-only
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd pack
```

用安装包的实际路径安装，检查版本号是否符合预期：

```powershell
npm.cmd install -g D:\Code\CapyFlow\capyflow-1.0.0-alpha.3.tgz
capyflow --version
```

### 2. 更新自己的项目

切到**自己的项目根目录**。例如要更新 `shop`，先预览：

```powershell
cd D:\Code\shop
capyflow update --json
```

检查 `changes` 和 `warnings`。如果提示保留了手动修改的文件或已有 Hook，先核对差异，保留需要的自定义内容。确认预览后再执行以下命令；若 `changes` 为空，跳过 `--apply`：

```powershell
capyflow update --apply
capyflow doctor --json
capyflow status --json
```

检查 `doctor` 的 `version`（CLI）和 `installed`（当前工作区）是否都是目标版本，且 `healthy` 为 `true`。否则按 `problems` 逐项排查。如果还在 `D:\Code\shop-order-export` 等其他 worktree 使用 CapyFlow，进入各自目录重复第 2 步。

### 升级时继续旧变更

在原工作区和分支打开新 Agent 会话，核对变更 ID、任务和停止点。若 `selected` 为 `null`，先核对分支并用 `capyflow list` 查找原需求。确认需要恢复时执行 `capyflow resume <id>`，再读取状态。如果受 Git 跟踪的文件有变化，检查 `verificationStatus`；`unchecked` 表示暂时无法核验，`stale` 表示需要重新验证。

旧变更的 `workspaceSetup: null` 表示创建时尚未记录开工设置。保留原 ID、基线和进度，在原 worktree 接着做；只在新建变更时走开工选择。

## 配置与常见问题

| 你要决定什么 | 在哪里设置 |
| --- | --- |
| 当前工作区接入哪些 Agent、CLI 用什么语言 | 初始化时选择。之后可用 `capyflow agent` 预览调整接入的 Agent。 |
| 自己的默认语言和审核偏好 | `capyflow config` 的交互菜单；个人设置默认落在家目录下的 `.capyflow/config.yaml`。 |
| 团队是否要求独立审核、哪些分支受保护、必须记录哪些检查 | 项目根目录的 `.capyflow/config.yaml`。`capyflow config --json` 查看生效值；团队策略变更可随仓库提交。 |
| 模型、登录和命令权限 | 在使用的 Agent 宿主里配置。开 GitHub PR 另需已认证的 `gh`。 |

项目设置可以覆盖个人审核默认；若项目强制审核，就不能在单个草案里关闭。初始化不会要求设置保护分支，交互偏好菜单也没有这个入口。如果团队已有对应策略，见[配置个人与项目设置](commands.zh-CN.md#配置个人与项目设置)。

- **Agent 找不到 `capyflow`？** 先确认宿主环境的 `PATH` 能找到 CLI，再在实际的工作区运行 `capyflow doctor` 检查接入。
- **初始化后没有任务？** 接入只安装规则和 Skill；打开会话提出需求才开始工作。
- **之前验过，为什么现在还要验？** 证据和当时的内容对应。让 Agent 说明什么变化使结果失效、哪些检查要重跑。
- **哪些东西会随 Git 同步？** 提交过的需求、设计、变更记录和项目配置可以同步。本地选择、进度以及未提交文件不会随克隆过去；不要提交 `.capyflow/local/`。
