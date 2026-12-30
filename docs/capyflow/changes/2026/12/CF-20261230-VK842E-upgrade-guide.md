---
id: CF-20261230-VK842E
title: 补充已有项目的 CapyFlow 升级指南
features:
  - upgrade-guide
related_changes:
  - CF-20261230-HFU57Q
reverts: []
---
# 补充已有项目的 CapyFlow 升级指南

明确全局 CLI 升级和各项目工作区接入更新的区别、操作与验收

## Verification
Each README links to the upgrade steps. Guides distinguish the global CLI from worktree updates and cover preview, warnings, version checks and continuing existing work.
- docs: capyflow docs check and git diff --check; checked 89 local links and anchors, compared PowerShell examples in all four languages
- pack: npm pack and tests/package-smoke.mjs: all four packaged guides match the workspace; isolated global install, project preview and update, other project preserved
- upgrade: tests/upgrade-workspace.mjs with alpha.1: existing progress, verification snapshot, tracked instructions and multiple worktrees preserved
