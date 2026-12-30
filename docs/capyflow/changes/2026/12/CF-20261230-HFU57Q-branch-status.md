---
id: CF-20261230-HFU57Q
title: alpha.3：按分支识别需求并区分验证状态
features:
  - workflow-status
related_changes: []
reverts: []
---
# alpha.3：按分支识别需求并区分验证状态

修复跨分支沿用旧选择及未核验误报失效，使用 CapyFlow 管理本次开发

## Verification
Branch-local selection, offline history and verification states checked. Interrupted draft and resume recover without overwriting user edits. Unselected active work retains its directory. Initial confirmation retries only with matching documents.
- typecheck: npm run typecheck
- build: npm pack (prepack build)
- test: vitest run --testTimeout=90000 --maxWorkers=5: 73/73 passed, 15 suites; four interrupted-write regressions reproduced before fix, passed after
- pack: npm run test:pack: isolated install, upgrade, hooks and package contents passed
- upgrade: tests/upgrade-workspace.mjs with alpha.1; v1 mixed CRLF/LF approvals and original branch readiness tested
- docs: node dist/cli.mjs docs check and git diff --check
- Human-authorized review round 4 (c399fc885e38c789afad8f3e2f083a20b7d19adaffcd181c2601cbe16ab9ef97): Developer approved one additional review of the verified interrupted-write fixes after 73 tests passed.
- spec (4): 前三轮问题均已针对性修复，73项测试及升级验证通过；中断恢复后的占用提示仍有一处不一致。
  - warning: src/workflow.ts:176-182,593-615；src/cli.ts:89-127；tests/branch-status.test.ts:110-127: 状态可能不提示实际占用者，甚至建议恢复其他候选，而执行时又被占用保护拒绝；写入保护本身仍然有效。
- code (4): 已复核前三轮问题、持久化恢复、调用链及新增测试，原触发场景均已修复；仍有一处异常恢复提示缺口。未独立运行测试。
  - suggestion: src/workflow.ts:176-183,593-615；src/cli.ts:89-128: 写入保护有效，但用户查看状态时看不到阻塞需求及返回原分支的指引，直到尝试启动或恢复其他需求才发现占用。
