---
feature: github-ci
depends_on: []
decisions: []
---
# Design: github-ci

使用只读 pull_request 与 main push 工作流，固定 Actions 提交，禁用检出凭据持久化。按 packageManager 和 pnpm-lock.yaml 清洁安装，复用 npm test 的构建、docs check、package-smoke.mjs 及 upgrade-workspace.mjs。在隔离目录从历史提交 20e4a25 构建 alpha.1。PR 合并前按源提交和目标复核 checks 与 readiness。

为减少并发测试对进程启动和 Git 操作的影响，macOS 上 Vitest 最多使用 3 个 worker，Ubuntu 和 Windows 保持 5 个。回滚集成测试会串行构建多次变更的历史，因此仅此用例和它启动的 `history-fixture.mjs` 子进程使用 180 秒超时。其他用例和 CLI 命令的默认超时仍为 90 秒。
