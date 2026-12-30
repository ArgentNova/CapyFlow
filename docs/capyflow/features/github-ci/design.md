---
feature: github-ci
depends_on: []
decisions: []
---
# Design: github-ci

使用只读 pull_request 与 main push 工作流，固定 Actions 提交，禁用检出凭据持久化。按 packageManager 和 pnpm-lock.yaml 清洁安装，复用 npm test 的构建、docs check、package-smoke.mjs 及 upgrade-workspace.mjs。在隔离目录从历史提交 20e4a25 构建 alpha.1。PR 合并前按源提交和目标复核 checks 与 readiness。
