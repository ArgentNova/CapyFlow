<div align="center">
  <img src="assets/capyflow-logo.svg" alt="CapyFlow 标志" width="128">
  <h1>CapyFlow</h1>
  <p><strong>让 AI 开发像卡皮巴拉一样从容。</strong></p>
  <p>从需求到交付，把注意力留给真正重要的事情。</p>
  <p><img src="https://img.shields.io/badge/status-local%20alpha-d7a76b" alt="本地 Alpha"> <img src="https://img.shields.io/badge/Node.js-24.11%2B%20%7C%2026-183e38" alt="Node.js 版本"> <img src="https://img.shields.io/badge/Git-local--first-42695b" alt="本地优先"></p>
  <p><a href="README.md">English</a> · 简体中文 · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

CapyFlow 是面向 Coding Agent 的 AI 开发工作流。你关注需求、确认结果并决定交付范围；Agent 负责推进开发、验证和项目知识维护，在获得授权后执行 Git 交付。

**[快速上手](docs/guide.zh-CN.md)** · **[Cross Check](docs/guide.zh-CN.md#cross-check)** · **[切换 Agent](docs/guide.zh-CN.md#恢复与切换-agent)** · **[常见问题](docs/guide.zh-CN.md#配置与常见问题)**

## 专注需求，从容开发

- **贯穿完整变更**：从需求、设计到实现、验证和交付，不把文档维护变成额外的归档工作。
- **知识跟随代码**：需求、设计和变更记录保存在 Git 项目中；本地进度保存在自己的机器上。
- **Cross Check 不只看差异**：独立审核受影响的调用方、目标分支和历史业务约束。它帮助发现风险，但不能保证发现所有回归。
- **不依赖聊天记录接续**：在同一工作区根据项目记录和本地进度恢复工作，并可切换已支持的宿主。
- **交付由你掌控**：开发授权不等于交付授权；提交、推送和创建 PR 前分别检查预览。

## 快速开始

CapyFlow 目前是**尚未发布到 npm 的 Alpha**。已在 Windows 的 OpenCode 和 Claude Code 中实测；其他环境仍需验证。需要 Git 和 Node.js 24.11 或更新的 24.x（也接受 26 及以上）。

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.1.tgz
capyflow.cmd --version
```

进入你要开发的 Git 项目，运行 `capyflow.cmd`，选择宿主并确认安装预览。再用该项目打开新 Agent 会话，例如：

> 使用 CapyFlow 为订单增加 CSV 导出，保留原有顺序和重复项。先给我看方案，确认后再实现和测试，停在开发完成，不提交。

详细步骤见[安装与第一个任务](docs/guide.zh-CN.md)。

执行权限由宿主管理；独立审核能力取决于宿主及审核员是否可用，本地检查不能证明 GitHub PR 或 CI 状态。

## 许可证

见 [LICENSE](LICENSE)。
