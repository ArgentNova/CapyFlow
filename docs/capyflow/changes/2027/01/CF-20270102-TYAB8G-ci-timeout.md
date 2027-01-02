---
id: CF-20270102-TYAB8G
title: 降低 macOS CI 回滚集成测试超时风险
features:
  - github-ci
related_changes: []
reverts: []
---
# 降低 macOS CI 回滚集成测试超时风险

CI 第 5 次运行中 macOS Intel Node 26 的 history-fixture 子进程超过 90 秒

## Verification
Only the rollback test and its history subprocess use 180s. macOS uses 3 workers, Ubuntu and Windows retain 5. Remote six-job CI pending PR.
- test: Windows Node 24.19.0: npm test -- --maxWorkers=5 built the CLI and passed 73 tests in 15 files, including rollback.
- typecheck: npm run typecheck passed.
- workflow: Parsed YAML; checked OS/Node matrix, fail-fast, worker expression and 90s defaults. CLI docs check, git diff --check and Prettier with repository style passed.
- spec (1): 第 1 轮规格审核通过，无历史发现。tests/integration.test.ts:66-84 仅将回滚用例及 history-fixture.mjs 子进程超时设为 180 秒，保留原有断言，子进程超时或非零退出仍会使测试失败。package.json:14 和 src/git.ts:6-15 保持 90 秒默认超时。.github/workflows/ci.yml:19-24、37 仅将 macOS 并发降至 3，其他平台保持 5，六项矩阵、fail-fast 和作业超时均未改变。变更记录及设计与批准需求一致，无关联 ADR 冲突。相同快照的验证证据显示 Windows Node 24 下 73 项测试、类型检查、工作流静态核对及文档检查通过。远端六项 CI 尚待 PR 创建后验证，不能以本地结果替代。
- code (1): 已只读核对完整补丁、新增变更记录、批准文档及相关源码和调用链。仅回滚测试及其历史脚本子进程的超时调整为 180 秒，其他测试和 CLI 命令仍为 90 秒；macOS 并发降至 3，Ubuntu 和 Windows 保持 5，六项矩阵及失败处理不变。原有回滚断言、环境隔离和异常传播均保留，未发现具体回归。所附验证证据显示 Windows Node 24 的 73 项测试及类型检查通过；本轮未独立执行测试，macOS 超时改善及六项远端 CI 仍需在 PR 创建后验证。
