---
id: github-ci
---
# github-ci

## Confirmed requirements

PR 创建、更新或重新打开以及 main 推送时，GitHub Actions 在 Ubuntu、Windows、macOS 上分别使用 Node.js 24 和 26，独立检查锁定依赖安装、类型、构建、测试、项目文档、打包安装和从 alpha.1 升级。检查失败须在 PR 可见，其他组合继续执行。仅需读取仓库，不发布、不修改分支保护。验收分为本地核对和推送后核对六项远端检查。
