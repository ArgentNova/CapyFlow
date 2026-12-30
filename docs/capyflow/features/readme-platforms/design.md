---
feature: readme-platforms
depends_on:
  - github-ci
  - upgrade-guide
decisions: []
---
# Design: readme-platforms

用 GitHub Actions 的 ci.yml 徽章展示 main 的推送检查。依据工作流和 package.json 核对平台、运行时要求、pnpm 及包名。检查四语链接、安装示例、打包内容与文档；更新 PR 后重新核对六项远端 CI。
