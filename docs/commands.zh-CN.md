# 相关命令与 Skill

[首页](../README.zh-CN.md) · [使用手册](guide.zh-CN.md) · [English](commands.en.md)

## CapyFlow Skill

CapyFlow 安装一个名为 `capyflow` 的 Skill。它告诉 Agent 何时调查、何时等待确认、何时验证或交付。接入后的入口位于 `<宿主目录>/skills/capyflow/SKILL.md`：OpenCode 的宿主目录为 `.opencode/`，Claude Code 为 `.claude/`，Codex 为 `.agents/`。

[Skill 入口](../templates/skill/SKILL.md)要求 Agent 先读取当前工作区的实时状态，再按需要加载以下七份指引。

| 指引 | 负责什么 |
| --- | --- |
| [Requirements · 需求](../templates/skill/references/requirements.md) | 调查现有行为和约束，提出范围、排除项、设计和验收条件；澄清工作区、基线和审核选择，等待用户确认后再实现。实质修订须重新确认。 |
| [Workspace · 开工设置](../templates/skill/references/workspace.md) | 提案确认后，收集基线、开发分支、工作区、审核和停止点，等待用户批准完整预览再准备工作区。已有变更沿用原 ID 和进度。 |
| [Development · 开发](../templates/skill/references/development.md) | 按已确认范围完成任务，实际运行检查、核对验收条件并记录结果；证据过期时重验，达到完成条件后收尾。 |
| [Review · 独立开发审核](../templates/skill/references/review.md) | 让需求审核员和代码审核员分别检查同一快照；报告缺席或阻塞项，修复后重验，达到自动轮次上限时等待人工决定。 |
| [Cross Check · 合入前检查](../templates/skill/references/cross-check.md) | 针对指定目标分支检查候选合并、受影响的调用方和历史约束。由独立审核员报告风险与覆盖缺口，用户决定是否合入。 |
| [Delivery · Git 交付](../templates/skill/references/delivery.md) | 选择分支与 worktree，遵守用户指定的停止点；分别预览提交文件、推送目的地和 PR 目标，并等待对应批准。 |
| [Knowledge · 项目知识](../templates/skill/references/knowledge.md) | 维护需求、设计、变更及技术决策记录；接入旧模块时区分已确认需求、已有行为和开放问题，按需查询历史。 |

## CLI 命令参考

[全局选项](#全局选项) · [接入项目与维护](#接入项目与维护) · [配置个人与项目设置](#配置个人与项目设置) · [选择分支与工作区](#选择分支与工作区) · [查询、暂停与继续](#查询暂停与继续) · [提案与确认](#提案与确认) · [开发与验证](#开发与验证) · [独立开发审核](#独立开发审核) · [项目知识与历史](#项目知识与历史) · [Git 交付](#git-交付) · [合入前检查](#合入前检查) · [Git Hook](#git-hook)

下文用 `<参数>` 表示必填值、`[参数]` 表示可省略的部分、`...` 表示可传多个值。标为必填的命名选项必须随该命令提供。除帮助和版本查询外，命令从要操作的 Git 工作区运行；工作流命令通常还要求该工作区已接入。

### 全局选项

| 选项 | 用途 |
| --- | --- |
| `--json` | 输出结构化 JSON。安装、配置和恢复命令不会在这种模式下打开交互菜单。 |
| `--lang <language>` | 指定 CLI 语言：`zh-CN` 或 `en`。通常只影响本次调用；接入命令应用时会记录工作区语言。 |
| `-h`、`--help` | 显示 CLI、命令或子命令的帮助。`docs`、`review` 和 `workspace` 命令组还提供 `help [command]`，可指定要查看的子命令。 |
| `-V`、`--version` | 显示已安装的 CLI 版本。 |

### 接入项目与维护

| 命令 | 用途 |
| --- | --- |
| `capyflow` | 已接入时显示当前状态；未接入时在交互终端打开初始化。 |
| `capyflow init` | 初始化当前工作区，安装 Skill、宿主接入文件和可用的 Git Hook。 |
| `capyflow agent` | 更换当前工作区接入的宿主组合。 |
| `capyflow update` | 用已安装 CLI 的模板刷新当前工作区的接入文件。 |
| `capyflow uninstall` | 移除托管接入；保留项目记录、配置和本地进度。 |
| `capyflow doctor` | 检查托管文件是否缺失、被修改或需要更新，并检查已启用的 Hook。无专用参数。 |

`init`、`agent`、`update`、`uninstall` 接受以下选项。交互终端可在预览后确认；自动化调用不加 `--apply` 只预览。

| 选项 | 用途 |
| --- | --- |
| `--agents <hosts...>` | 要接入或保留的完整宿主列表：`opencode`、`claude-code`、`codex`。主要用于 `init`、`agent`；卸载不会按此列表选择要卸载的宿主。非交互首次初始化未指定时用 `opencode`。 |
| `--no-hooks` | 不启用 CapyFlow Hook。已存在的非托管 Hook 与自定义 `core.hooksPath` 会保留；其他接入的 worktree 仍在使用的共享 Hook 不会移除。 |
| `--replace` | 允许先备份、再替换被编辑过的托管内容。对未托管的内容以及卸载时发现的用户修改不起覆盖作用。 |
| `--apply` | 写入接入、更新或卸载的变更，跳过交互确认。 |

### 配置个人与项目设置

`capyflow config` 显示合并后的配置。在交互终端不带 `--set` 时，可打开个人语言和审核偏好菜单。项目配置位于工作区的 `.capyflow/config.yaml`；个人配置默认在家目录的 `.capyflow/config.yaml`，基目录可通过 `CAPYFLOW_HOME` 指定。

| 选项 | 用途 |
| --- | --- |
| `--set <json>` | 提供要更新的 JSON 对象。默认改项目配置；未带 `--apply` 只预览。对象按一级配置项合并一层，数组整组替换。 |
| `--personal` | 和 `--set` 一起使用时改个人配置；单独传入不会改为只显示个人配置。 |
| `--apply` | 保存 `--set` 的修改。交互偏好菜单走自己的保存流程。 |

### 选择分支与工作区

`capyflow branch <name>` 单独预览创建或复用开发分支。指定 `--worktree` 时在独立目录检出；在当前工作区切换时要求没有未提交改动或正在进行的变更。新建托管变更时由 [`draft`](#提案与确认) 一并准备工作区。

| 参数 | 用途 |
| --- | --- |
| `<name>` | 要创建或复用的本地分支名。 |
| `--base <ref>` | 起点，必须能解析到 Git 提交；默认 `HEAD`。 |
| `--worktree <directory>` | 当前检出目录外的目标 worktree 路径；相对路径按运行目录解析。 |
| `--reuse` | 使用已有分支。已有分支必须包含所选基线，且复用的现有 worktree 必须已检出该分支。 |
| `--apply` | 执行预览的分支或 worktree 操作。 |

### 查询、暂停与继续

| 命令 | 用途 |
| --- | --- |
| `capyflow status` | 查看当前工作区、所选变更、检查点、验证和下一步。无专用参数。 |
| `capyflow list` | 列出 Git 仓库中的本地变更状态，包括各变更的分支和 worktree。无专用参数。 |
| `capyflow pause [id]` | 暂停进行中的变更。 |
| `capyflow resume [id]` | 在原工作区继续或选中未取消的变更。 |
| `capyflow cancel [id]` | 取消未完成的变更；工作区文件不会被撤销。 |
| `capyflow reopen [id]` | 重新打开已完成、已取消或处于验证阶段的变更，并清掉旧验证结果。 |

`[id]` 是本地变更 ID；省略时使用当前选择。没有当前选择时，交互模式下的 `resume` 可以从当前检出匹配的变更中选择。在工作区或基线不匹配时，这些生命周期操作会拒绝执行。

例如，在 `fix/menu` 完成需求后切回 `main`，`status --json` 返回 `selected: null`，把原需求列在 `previous`，只在 `candidates` 中列出当前目录、当前分支可选择的需求。`status` 不改写选择。若未另选需求，切回 `fix/menu` 即可再次看到原进度。若原需求仍在进行，请先回原分支暂停，或使用独立工作树。

读取验证状态时，优先看 `verificationStatus`：`current` 有效，`stale` 已失效，`missing` 没有验证记录，`unchecked` 无法核验。工作区基线异常时仍会阻止写入；仅凭 `evidenceCurrent: false` 不能判定失效。其他分支的记录见 `previous.verificationStatus`。

旧版记录若混用了 LF 和 CRLF，升级后会尝试匹配原始审批记录。按文件尝试混合换行组合时，每组最多 8 份、合计 131072 个 UTF-16 代码单元。快照相同但审批无法匹配时显示 `unchecked`，请检查原始文档和换行设置。

`delivery.stop` 是用户指定的停止点。`observed.includedCommit` 表示本地历史包含已记录的推送或提交，原需求的观察结果见 `previous.observed`。`status` 不联网，`mergeStatus` 为 `unknown`。Git 不支持 `--no-lazy-fetch` 时跳过交付提交检查。提交可达或有 PR 链接都不能证明 PR 已合并；压缩合并或变基也可能改变提交 ID。

### 提案与确认

**`capyflow workspace options`**：只读列出当前状态、worktree、本地分支和本地缓存的远程跟踪分支，不执行 fetch。无专用参数。

**`capyflow draft <slug>`**：预览开工计划，经批准后创建或选择工作区，并在目标 worktree 保存、选中本地草案。预览和应用都从原工作区运行；应用后在返回的 `root` 核对状态。若中途失败，先核对实际 Git 状态和变更记录，已创建的分支或目录不会自动删除。

| 参数 | 用途 |
| --- | --- |
| `<slug>` | 变更的短名，用于后续的记录文件名；变更 ID 由 CLI 生成。 |
| `--title <text>` **必填** | 变更标题。 |
| `--reason <text>` **必填** | 变更的原因和目标。 |
| `--feature <ids...>` **必填** | 本次涉及的功能 ID。功能文档可以在草案之后创建，但确认时必须存在。 |
| `--task <tasks...>` | 草案的初始任务列表。 |
| `--related <ids...>` | 关联的已有变更 ID。 |
| `--reverts <ids...>` | 本次要回退的已有变更 ID；它只记录关系。 |
| `--mode <mode>` **必填** | `current` 沿用当前分支；`branch` 在当前工作区新建分支；`worktree` 在新目录新建分支；`reuse` 复用已有分支；`initial` 仅用于没有提交和分支引用的空仓库。 |
| `--base <ref>` | 基线分支。本地或远程跟踪分支均可；名称有歧义时用完整引用。除 `initial` 必须省略外，其他模式必填。 |
| `--branch <name>` **必填** | 开发用的本地分支；`current` 和 `initial` 必须与当前分支一致，且不能选受保护分支作为开发分支。 |
| `--worktree <directory>` | `worktree` 模式必填；`reuse` 可用来指定目标目录，复用已检出的分支时须指向实际工作区。其他模式不能使用。相对路径按原工作区根目录解析。 |
| `--review <on\|off>` **必填** | 是否启用开发审核；项目或目标分支强制审核时只能选 `on`。 |
| `--stop <step>` **必填** | 交付停止点，取值为 `development`、`commit`、`push` 或 `pr`。 |
| `--target <branch>` | PR 的合入目标。仅在 `--stop pr` 时使用且必填，必须不同于开发分支。 |
| `--preview` | 只读取并显示开工计划，返回与计划及工作区绑定的令牌。与 `--approve` 二选一。 |
| `--approve <token>` | 用预览返回的令牌执行同一计划，替代 `--preview`。预览内容有变化时须重新批准。 |

`status --json` 中的 `workspaceSetup` 保留最初的设置，旧变更显示 `null`；当前停止点以 `state.delivery.stop` 为准。

**`capyflow confirm`**：记录用户已确认的范围和设计。首次确认会检查引用、写入项目变更记录并进入开发；修订时更新确认范围并使旧验证失效。

| 选项 | 用途 |
| --- | --- |
| `--revision <reason>` | 已获用户确认的修订原因。对已有确认的变更再次确认时必填。 |
| `--feature <ids...>` | 替换关联的功能 ID 列表；省略则沿用当前列表。 |

### 开发与验证

| 命令 | 用途与参数 |
| --- | --- |
| `capyflow task <operation> <value>` | `add` 时 `<value>` 为任务标题；`done`、`undo` 时为从 1 开始的任务序号，分别标为完成或未完成。更新任务会清掉已有验证。 |
| `capyflow checks` | 从项目文件和配置识别候选检查命令及必验项；不执行检查。无专用参数。 |
| `capyflow verify --checks <json> [--accepted <text>]` | `--checks` 必填，按检查名提供 JSON 对象，每项包含 `status`（`passed`、`failed`、`missing`）和 `evidence`（结果依据）。`--accepted` 写验收结果；记录成功验证时必须提供。失败或缺失会记为待处理并返回非零退出码；该命令不会实际运行测试。 |
| `capyflow complete [--review-exception <reason>]` | 校验任务、当前验证和所需审核，写入验证记录并收尾。`--review-exception` 记录人工批准的例外原因，只在项目允许例外、未强制审核且当前启用的审核未通过时可用。 |

`checkpoint: complete` 表示仍要收尾；`checkpoint: completed` 且 `ready: true` 才表示当前开发已完成。完成开发不会自动暂存或提交。

### 独立开发审核

`capyflow review` 是以下子命令的入口。它们管理审核状态和报告；审核员由宿主启动。

| 子命令 | 用途与参数 |
| --- | --- |
| `capyflow review start` | 对已验证的当前快照初始化自动审核轮次；若同一快照已有轮次则沿用。无专用参数。 |
| `capyflow review context [--diff]` | 读取审核上下文：批准范围、文件、验证和已有发现。`--diff` 在有基线时附带相对基线的已跟踪文件补丁。 |
| `capyflow review submit --file <json>` | `--file` 必填，是真实审核回复的 JSON 文件路径；角色为 `spec` 或 `code`，快照必须匹配当前轮次。 |
| `capyflow review unavailable <role> --snapshot <key> --reason <text>` | `<role>` 为 `spec` 或 `code`；`--snapshot` 指定当前轮次的快照，`--reason` 写不可用原因。两项均必填。该角色仍待处理。 |
| `capyflow review continue --snapshot <key> --reason <text>` | 自动轮次用尽后，对已重新验证的变更追加一次人工授权的审核。`--snapshot` 是获批的新快照，`--reason` 记录人工决定；两项均必填。 |

审核报告包含 `reviewer`、`snapshot`、`summary` 和 `findings`。每项发现包含 `severity`（`blocker`、`warning`、`suggestion`）、`location`（位置）、`trigger`（触发条件）、`evidence`（证据）、`impact`（影响）和 `remedy`（处理建议）。

### 项目知识与历史

**`capyflow feature <slug>`**：在 `docs/capyflow/features/` 创建一对需求和设计文件；不会覆盖同名功能。`<slug>` 即功能 ID。

| 选项 | 用途 |
| --- | --- |
| `--requirements <text>` **必填** | 已确认的需求和验收约束。 |
| `--design <text>` **必填** | 设计内容。 |
| `--existing` | 标记接入已有功能；有 `HEAD` 时记录基线提交。 |
| `--observed <text>` | 记录已有行为，和已确认需求分开。须与 `--source` 一起使用。 |
| `--source <path-or-revision>` | 已观察行为的来源，填写路径或 Git 版本。 |
| `--open <questions>` | 尚未决定的问题。 |
| `--depends-on <ids...>` | 设计依赖的功能 ID。 |
| `--decisions <ids...>` | 设计引用的 ADR ID。 |

| 命令 | 用途与参数 |
| --- | --- |
| `capyflow adr <slug> --title <text> --reason <text> [--supersedes <ids...>]` | 创建技术决策记录。`<slug>` 为文件短名；`--title` 是决策标题，`--reason` 写原因，均必填；`--supersedes` 指定被替代的 ADR ID。 |
| `capyflow show <id> [--at <revision>]` | 查询指定功能、变更或 ADR 的文档及反向引用；`--at` 指定 Git 版本，省略时读取当前工作区。 |
| `capyflow docs check [--at <revision>]` | 校验 `docs/capyflow/` 下记录的格式、引用和完整性；`--at` 指定 Git 版本，省略时检查当前工作区。 |

### Git 交付

| 命令 | 用途与参数 |
| --- | --- |
| `capyflow limit <step>` | 记录用户明确选择的交付上限。`development` 停在开发完成，`commit` 到本地提交，`push` 到远程推送，`pr` 到开 PR。 |
| `capyflow commit --files <paths...> [--message <subject>] [--approve <token>]` | 预览或提交指定文件。`--files` 必填，传相对仓库根目录的变更文件路径；`--message` 自定义提交主题，省略时从功能 ID 和变更标题生成。 |
| `capyflow push <remote> <target> [--approve <token>]` | 预览或把当前 `HEAD` 推到远程。`<remote>` 是已有 Git 远程名；`<target>` 是**接收推送的远程分支名**。 |
| `capyflow pr <remote> <target> --body <text> [--retarget] [--approve <token>]` | 预览或为当前分支创建 GitHub PR。`<remote>` 是 GitHub 远程名；`<target>` 是**要合入的目标分支名**；`--body` 必填，用作 PR 正文。若目标与开工记录不同，用户确认后在预览和批准调用中均传 `--retarget`；它不改写原始记录或已有 PR。要求开发已完成、准确的源提交已推送，且 `gh` 已认证。 |

`--approve <token>` 是提交、推送和开 PR 各自预览返回的令牌。省略时不执行相应 Git 交付操作；预览变化后需要重新批准。选中同一个文件同时有暂存和未暂存改动时，提交会拒绝该选区。

### 合入前检查

| 命令 | 用途 |
| --- | --- |
| `capyflow cross-check <target> [--repo <owner/repo>] [--file <json>]` | 准备目标、候选合并和历史等审核材料。带 `--file` 时录入独立报告并返回就绪判断。不会启动审核员或合并分支。 |
| `capyflow readiness <target> [--repo <owner/repo>]` | 重新计算当前候选的阻塞项和覆盖缺口，检查已录入的 Cross Check 报告是否仍有效。 |

| 参数 | 用途 |
| --- | --- |
| `<target>` | 要合入的目标 Git 引用，必须能解析到提交。生成审核材料、录入报告和查询状态时使用同一个目标。 |
| `--repo <owner/repo>` | 指定要查询的 GitHub 仓库，远程查询需要已认证的 `gh`。省略时仅依据本地材料，不能确认远程 PR 或 CI。 |
| `--file <json>` | 只用于 `cross-check`：独立报告的 JSON 文件路径。格式与开发审核相同，`reviewer` 必须为 `cross`，`snapshot` 必须匹配候选。 |

### Git Hook

`capyflow hook <event> [args...]` 是 CapyFlow 管理的 Git Hook 内部入口，通常由 Git 调用。`<event>` 为 `pre-commit` 或 `pre-push`；前者检查暂存文档和当前分支策略，后者根据 Git 从标准输入传来的引用检查推送目的地。`[args...]` 接收 Git 传入的附加参数，当前检查逻辑不使用它们。
