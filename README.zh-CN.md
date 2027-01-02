<div align="center">
  <img src="assets/capyflow-logo.svg" alt="CapyFlow 标志" width="128">
  <h1>CapyFlow</h1>
  <p><strong>让 AI 开发像卡皮巴拉一样从容。</strong></p>
  <p><a href="https://github.com/ArgentNova/CapyFlow/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush"><img src="https://github.com/ArgentNova/CapyFlow/actions/workflows/ci.yml/badge.svg?branch=main&amp;event=push" alt="main 分支 CI 状态"></a> <a href="https://turnspot.org/#/p/43"><img src="https://turnspot.org/api/badge/ArgentNova/CapyFlow?style=compact" alt="TurnSpot"></a></p>
  <p><a href="README.md">English</a> · 简体中文 · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

**[快速开始](#快速开始)** · **[开源方案对比](#开源方案对比)** · **[相关命令与 Skill](docs/commands.zh-CN.md)** · **[使用手册](docs/guide.zh-CN.md)**

## 愿景：让一次对话成为可接续的开发工作

CapyFlow 是接入现有编码 Agent 和 Git 项目的开发工作流。我们的目标是：无论换会话、换 Agent，还是几周后回头修改，开发者都能在仓库里找到当时为什么改、怎么验过、下一步该做什么。你继续用熟悉的 Agent 和模型，在关键节点决定范围、验收结果和交付目的地。

## 为什么需要 CapyFlow

- **分支测试全绿，合到 `main` 还是可能出问题。** 你加了 CSV 导出，`main` 同时改了订单筛选；即使 Git 能干净合并，导出的订单也可能不对。CapyFlow 的 Cross Check 针对指定目标分支检查候选合并，指出发现的问题和未覆盖的地方。
- **接了新需求，忘记切分支。** 订单导出还没交付，Agent 又在同一分支开始改退款，最后两项改动混在一个 PR 里。CapyFlow 在开工前让你确认从哪个分支出发、在哪个分支和工作区开发；需要隔离时，可以新建分支或用独立 worktree。
- **换了会话，不知道该从哪继续。** 昨天代码改到一半，今天打开新会话，光看差异很难知道还有哪些任务没做、哪些检查已经跑过。在原工作区，Agent 可以查看已确认的范围、待办和验证记录，接着做下去。
- **代码更新了，技术文档还停在旧版本。** 导出规则已经改了，设计文档却还写着旧逻辑。CapyFlow 把相关需求和设计文档的维护纳入开发流程，Agent 在同一项变更中更新受影响的文档，让文档和代码一起审阅、一起提交。

## 开源方案对比

**CapyFlow 的特色是让 CLI 对同一项 Git 变更持续核对三件事：验过的是哪一版、批准了哪一步、准备合入哪个版本。**

- **验证和审核对应具体快照。** 接手时，CLI 核对变更所属的 worktree、分支和基线。测试证据和独立审核报告绑定到当时的内容；内容变了，旧结果不能用来判定当前版本已验证。
- **交付审批绑定到具体操作。** `commit`、`push`、`pr` 分别生成预览和审批令牌，分别对应提交文件、推送目的地和 PR 差异。范围或目的地变了，就得重新预览、重新批准。还可以明确停在开发完成，连暂存都不做。
- **把目标分支的集成风险单独检查。** [Cross Check](docs/commands.zh-CN.md#合入前检查) 把源分支和指定目标的候选合并、历史业务约束及受影响的调用方交给独立审核员。`readiness` 报告阻塞项和覆盖缺口；目标变化后，旧报告不再适用。

| 方案 | 官方工作流与 CapyFlow 的区别 |
| --- | --- |
| [GitHub Spec Kit](https://github.com/github/spec-kit) | [内置工作流](https://github.github.io/spec-kit/workflows/overview.html)支持续跑，并在规格和计划阶段设人工审核关卡。CapyFlow 还对实际 Git 交付动作设关卡，校验每步批准是否仍匹配当前预览。 |
| [OpenSpec](https://github.com/Fission-AI/OpenSpec) | [快速开始](https://openspec.dev/docs/quickstart)以归档变更、更新规格为收尾，Git 提交另行处理。CapyFlow 将开发完成、提交、推送、开 PR 记录为可分别停止的阶段。 |
| [Superpowers](https://github.com/obra/superpowers) | [分支收尾 Skill](https://github.com/obra/superpowers/blob/main/skills/finishing-a-development-branch/SKILL.md)让用户选择本地合并、推送并开 PR，或保留分支；本地合并后会跑测试。CapyFlow 将推送和开 PR 分开审批，还能在合并前对指定候选做独立检查。 |
| [Trellis](https://github.com/mindfold-ai/Trellis) | [日常流程](https://docs.trytrellis.app/start/everyday-use)用任务、规范和会话日志保留上下文；收尾前可一次确认分批提交计划。CapyFlow 把接手时的工作区、验证快照和逐步交付审批绑定在同一变更上。 |

对比以各项目官方文档中的内置流程为准；扩展、自定义流程或团队脚本可以补充其他能力。

## 设计理念与工作原理

- **流程按影响选择。** 问问题时只调查；孤立笔误可以直接修复并验证；一行业务逻辑也可能改变接口约定、权限或数据行为，需要先确认范围和验收条件。
- **Skill 指导 Agent，CLI 管理状态。** `capyflow` Skill 给出各阶段的操作指引，由宿主 Agent 阅读代码、实现和实际运行测试。CLI 记录已确认的范围、任务、验证证据和审批预览。改动使旧证据失效时，要按当前内容重验。
- **知识随 Git，进度留本地。** `docs/capyflow/` 下的需求、设计和变更记录可随代码提交。当前工作区的选择在 `.capyflow/local/current.json`，本地变更进度在 Git 公共目录里；普通克隆不会带走这些本地状态。
- **开发、审核和交付各有依据。** 开发审核对照需求与实现；Cross Check 针对指定目标分支检查候选合并。批准开发方案后，提交、推送和开 PR 仍分别预览、批准。

## 快速开始

**项目已经接入？** 先升级全局 CLI，再到每个项目工作区运行 `capyflow update --json` 预览变更。见[在已有项目中升级 CapyFlow](docs/guide.zh-CN.md#在已有项目中升级-capyflow)。

### 1. 安装 CLI

准备 Git、Node.js 24.11 或更新的 24.x（也支持 26 及以上）和已经能使用的编码 Agent。

- **CLI 跨平台验证：** GitHub Actions 在 Windows、Linux（Ubuntu）和 macOS（Intel）上分别使用 Node.js 24 和 26，自动测试 CLI 功能、安装和升级。暂未覆盖 Apple Silicon 原生环境。
- **Agent 接入实测：** 已在 Windows 上验证 OpenCode 和 Claude Code。其他平台的 Agent 接入以及 Codex 尚未实测。

当前 Alpha 版尚未发布到 npm。根据操作系统选择下面一组命令，从源码打包安装。

**Windows（PowerShell）**

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.3.tgz
capyflow.cmd --version
```

**macOS / Linux（Bash 或 Zsh）**

```sh
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx --yes pnpm@10.30.3 install --frozen-lockfile
npm pack
npm install -g ./capyflow-1.0.0-alpha.3.tgz
capyflow --version
```

`npm pack` 会先构建 CLI。若输出的 `.tgz` 文件名有变化，安装时使用实际文件名。

### 2. 初始化并确认配置

到**你要开发的 Git 项目**根目录运行 `capyflow`。比如项目在 `D:\Code\shop`，就从那里运行，而不是刚才下载的 CapyFlow 源码目录。新目录先执行 `git init`。

首次运行时选 CLI 语言和要接入的 Agent（可多选），检查将写入的规则、Skill 和 Hook，再确认应用。已有 Hook 或自定义 `core.hooksPath` 时看预览提示；要跳过 Hook，见[接入与维护](docs/commands.zh-CN.md#接入项目与维护)。每个要用 CapyFlow 的工作区都需要接入；用 CapyFlow 创建的 worktree 可以继承接入。

**首次试用只需选择语言和 Agent。** 已有 `.capyflow/config.yaml` 会保留，没有就生成默认文件。审核可按项目策略、个人默认或当前需求决定。分支保护、项目检查项等按团队需要再配置；模型和执行权限仍在 Agent 宿主里设置。见[配置怎么选](docs/guide.zh-CN.md#配置与常见问题)。

### 3. 在 Agent 会话里提出需求

在 `shop` 中打开新会话，直接说：

> 使用 CapyFlow 给订单列表加 CSV 导出。只导出当前筛选结果，保留顺序和重复行。先给我看方案和验收条件，等我确认后再实现。

**你会在对话里做哪些选择？** 下面假设 `D:\Code\shop` 当前在 `main`。Agent 先调查并确认提案，再通过宿主的原生选择框（不支持时用编号列表）确认新变更的开工设置。已经明确的选择可以沿用；说「开始吧」本身不会选定这些设置。

1. **按什么方案做？**「只导出当前筛选结果，列表是 A、B、A，CSV 也是 A、B、A；筛选规则和权限保持原样。确认吗？」你可以确认，也可以调整范围。
2. **从哪一版开始，在哪开发？** 从实际存在的分支中选基线，比如 `main`；再从可用选项里选沿用当前分支、新建分支、开独立 worktree 或复用已有分支。受保护的分支可以作为基线。比如选择从 `main` 在 `D:\Code\shop-order-export` 新建 `feat/order-export`，原目录会留在 `main`。
3. **要不要独立审核，走到哪一步？** 选择是否启用需求与代码独立审核；项目强制时默认开启。交付选项是开发完成（不暂存或提交）、本地提交、推送或开 PR；开 PR 还要单独选目标分支。先选「开发完成」可以在验收时再调整停止点；提交、推送、开 PR 仍各自需要审批。
4. **确认开工预览。** 核对基线提交、开发分支、目录、审核和停止点。只有明确批准后，Agent 才会准备工作区并建立草案。见 [`workspace options` 与 `draft`](docs/commands.zh-CN.md#提案与确认)。

上面是对话示例，实际顺序和选项取决于工作区、项目规则和宿主。下面这些命令通常由 Agent 执行：

| 阶段 | 你会看到什么、需要做什么 | Agent 会用什么 |
| --- | --- | --- |
| 读取现场 | Agent 确认工作区、分支和已有变更。有冲突时，先请你确认要继续哪项或在哪里开发。 | 加载 [`capyflow` Skill](docs/commands.zh-CN.md#capyflow-skill)，执行 [`status` / `list`](docs/commands.zh-CN.md#查询暂停与继续)。 |
| 提案与确认 | 先确认范围与验收条件，再选开工设置并批准预览。Agent 核对目标工作区后才开始实现。 | **Requirements** 与 **Workspace** 指引；[`workspace options` / `draft` / `confirm`](docs/commands.zh-CN.md#提案与确认)，按需用 [`feature`](docs/commands.zh-CN.md#项目知识与历史) 写需求和设计。 |
| 实现与验证 | Agent 修改代码和测试，报告改了什么、实际跑了哪些检查、哪些条件还没验证。方案实质变更时会请你重新确认。 | **Development** 与 **Knowledge** 指引；[`task` / `checks` / `verify`](docs/commands.zh-CN.md#开发与验证)，维护[项目知识](docs/commands.zh-CN.md#项目知识与历史)。 |
| 审核与收尾 | 若启用独立开发审核，两个审核员分别看需求符合性与代码风险。审核员不可用会留待处理；修复后按需重验。条件满足并完成收尾后，按示例停在开发完成。 | **Review** 指引；[`review`](docs/commands.zh-CN.md#独立开发审核)、[`complete` / `status`](docs/commands.zh-CN.md#开发与验证)。 |
| 按需交付与检查合入 | 你后来明确要求交付时，再逐步确认提交文件、推送分支、PR 目标。要评估合入 `main` 的风险时，可以另请 Agent 做 Cross Check。 | **Delivery** / **Cross Check** 指引；[`limit` / `commit` / `push` / `pr`](docs/commands.zh-CN.md#git-交付)、[`cross-check` / `readiness`](docs/commands.zh-CN.md#合入前检查)。 |

接下来可以看[新项目怎么起步](docs/guide.zh-CN.md#从零开始的项目)、[已有项目怎么接入](docs/guide.zh-CN.md#已有项目怎么接入)，或直接打开[相关命令与 Skill](docs/commands.zh-CN.md)。

## 许可证

见 [LICENSE](LICENSE)。
