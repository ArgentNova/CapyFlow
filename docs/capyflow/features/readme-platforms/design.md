---
feature: readme-platforms
depends_on:
  - github-ci
  - upgrade-guide
decisions: []
---
# Design: readme-platforms

用 GitHub Actions 的 ci.yml 徽章展示 main 的推送检查。依据工作流和 package.json 核对平台、运行时要求、pnpm 及包名。检查四语链接、安装示例、打包内容与文档；更新 PR 后重新核对六项远端 CI。

四语 README 在 CI 徽章右侧使用 TurnSpot 的紧凑徽章，点击进入 [CapyFlow 项目页](https://turnspot.org/#/p/43)。两个徽章分别链接到各自的状态来源。
