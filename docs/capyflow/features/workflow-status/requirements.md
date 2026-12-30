---
id: workflow-status
baseline:
  source: existing-project
  commit: bdc9bc28974b06144bec93081cea7184cd6c7f4c
---
# workflow-status

## Confirmed requirements

同一工作目录切换分支后只使用本分支明确选中的需求。其他分支已完成需求作为历史，未完成需求提示回原工作区，候选需显式恢复。status 只读；保持未暂停需求的占用保护，禁止跨工作区写入。区分未验证、无法核验、有效和失效；原分支真实变化仍需重新验证。交付停止点与事实分开，离线不猜测 PR 状态。

## Observed behavior

alpha.2 的 current.json 只记录 ID；工作区不符时跳过快照比较，终端仍报告验证失效。

Source: bdc9bc2 src/workflow.ts:74-135,520-643; src/cli.ts:85
