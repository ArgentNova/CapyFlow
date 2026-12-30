---
id: CF-20261230-2RVKBZ
title: 为 CapyFlow 接入跨平台 GitHub Actions CI
features:
  - github-ci
related_changes:
  - CF-20261230-HFU57Q
  - CF-20261230-VK842E
reverts: []
---
# 为 CapyFlow 接入跨平台 GitHub Actions CI

在 PR 和 main 上独立验证安装、构建、测试、打包和升级，提供可核验的远端合入依据

## Verification
Local Windows workflow commands and workflow structure verified. Confirm all six hosted jobs against the pushed PR before merging.
- workflow: actionlint 1.7.12 and YAML assertions: PR, main push, read-only contents, pinned actions, six jobs, all commands
- test: Windows Node 24.19 clean clone, pnpm 10.30.3 frozen install, typecheck, npm test: build and 73/73 passed across 15 suites
- docs: node dist/cli.mjs docs check, git diff --check
- pack: npm pack, npm run test:pack: reproduced GNU tar drive-letter issue and passed with stdin on both Windows tar and Git Bash
- upgrade: Built alpha.1 from git archive 20e4a25 and verified progress, snapshot and multiple worktrees with tests/upgrade-workspace.mjs
- spec (1): 已核对需求、设计、关联变更及调用链。ci.yml:3-49 覆盖 PR 和 main 触发、六项独立矩阵、失败隔离、只读权限、固定 Actions、锁定安装及全部检查；package.json:7-17、tests/package-smoke.mjs:45-52、tests/upgrade-workspace.mjs:28-142 与设计一致。stdin 解包修复保留原有断言，未发现越界或 ADR 冲突。所提供的本地验证证据覆盖 Windows Node 24、两种 tar 和 alpha.1 升级；未独立执行。六项远端检查及源提交、目标分支和合入就绪状态仍须在更新 PR 后、合入前核实。本轮无历史发现待复核，未发现阻塞项。
- code (1): 已只读核对 CI 工作流、需求设计、变更记录、依赖锁定、打包解包及跨工作树升级验证链路，未发现明确代码回归。未独立执行测试；本地验证依据所提供证据，六项远端矩阵检查仍须在更新 PR 后、合入前确认。

## Verification
Windows runner path fixed locally. macOS coverage uses Intel runners. Check all six jobs against the updated PR before merging.
- workflow: actionlint 1.7.12, matrix and permission assertions, git diff --check and docs check passed. GitHub cancelled both macos-latest jobs before startup due to arm64 capacity; confirmed standard macos-26-intel and Node 24/26 x64 availability from GitHub docs and actions/node-versions.
- upgrade: Run 52756507922 failed extracting the historical archive on both Windows jobs. In a clean clone with a Windows runner-style a/_temp path the original step exited 2; the patched step built alpha.1 and passed tests/upgrade-workspace.mjs under Git Bash and Node 24.19.
- build: Frozen pnpm install and current build passed; run 52756507922 passed build, tests and package checks on Windows and Ubuntu 24/26.
- spec (3): 第三轮复核未发现问题。ci.yml:17-24 改用 macos-26-intel，仍满足三平台、两版本及独立执行要求，需求未限定 ARM 架构。pnpm-lock.yaml:829,885,993 包含 Darwin x64 依赖。只读权限、失败隔离、完整检查链及 Windows 路径修复均保留。所提供验证证据支持本次调整；旧 macOS 任务因容量不足取消，不计为通过。合入前仍须核实新提交六项远端检查及合入就绪状态。
- code (3): 已复核 macos-26-intel 调整、Node 版本约束及 darwin-x64 锁定依赖。六项矩阵、失败隔离、只读权限及上轮 Windows 路径修复均保留，符合需求，未发现新增回归。未独立执行测试；六项远端检查仍须在合入前确认。
