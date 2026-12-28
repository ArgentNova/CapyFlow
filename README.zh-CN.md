<div align="center">
  <img src="assets/capyflow-logo.svg" alt="CapyFlow 标志" width="128">
  <h1>CapyFlow</h1>
  <p><strong>让 AI 开发像卡皮巴拉一样从容。</strong></p>
  <p>从需求到交付，把注意力留给真正重要的事情。</p>
  <p><img src="https://img.shields.io/badge/status-local%20alpha-d7a76b" alt="本地 Alpha"> <img src="https://img.shields.io/badge/Node.js-24.11%2B%20%7C%2026-183e38" alt="Node.js 版本"> <img src="https://img.shields.io/badge/Git-local--first-42695b" alt="本地优先"></p>
  <p><a href="README.md">English</a> · 简体中文 · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

CapyFlow 是一套接入现有编码 Agent 和 Git 项目的开发工作流框架。你用自然语言描述需求、确认方案和验收结果；Agent 负责调查、实现和验证，并把需求与设计记录留在仓库里，供下次修改时查阅。

**[开始使用](docs/guide.zh-CN.md)** · **[从零开始](docs/guide.zh-CN.md#从零开始的项目)** · **[接入已有项目](docs/guide.zh-CN.md#已有项目怎么接入)** · **[命令参考](docs/commands.zh-CN.md)**

## CapyFlow 适合做什么

- **开始一项需求**：先和 Agent 把范围、边界和验收条件说清楚，再确认实现方案。
- **继续上次的工作**：换会话或切换 Agent 时，在同一工作区用项目记录和本地进度接续。
- **检查改动再交付**：看实际验证结果，必要时用 [Cross Check](docs/guide.zh-CN.md#cross-check) 检查目标分支上的集成风险，再决定是否提交、推送或开 PR。

## 快速开始

当前为 Alpha，已在 Windows 上用 OpenCode 和 Claude Code 实测。CLI 尚未发布到 npm，按照[安装步骤](docs/guide.zh-CN.md#安装)从源码打包安装即可。

安装后，在你要开发的 Git 项目里运行 `capyflow.cmd`，选择 Agent 并确认接入。打开新会话，直接说你要做什么：

> 使用 CapyFlow 为订单增加 CSV 导出，保留原有顺序和重复项。先给我看方案，确认后再实现和测试，停在开发完成，不提交。

手头还没有代码？从[新项目的第一个小功能](docs/guide.zh-CN.md#从零开始的项目)入手。有在维护的仓库？先选[一个已有模块中的真实改动](docs/guide.zh-CN.md#已有项目怎么接入)试用。

## 许可证

见 [LICENSE](LICENSE)。
