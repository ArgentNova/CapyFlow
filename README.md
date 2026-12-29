<div align="center">
  <img src="assets/capyflow-logo.svg" alt="CapyFlow logo" width="128">
  <h1>CapyFlow</h1>
  <p><strong>A calmer way to develop with AI agents.</strong></p>
  <p>From requirements to delivery, keep your focus where it matters.</p>
  <p><img src="https://img.shields.io/badge/status-local%20alpha-d7a76b" alt="Local alpha"> <img src="https://img.shields.io/badge/Node.js-24.11%2B%20%7C%2026-183e38" alt="Node.js 24.11+ or 26"> <img src="https://img.shields.io/badge/Git-local--first-42695b" alt="Local-first Git workflow"></p>
  <p>English · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

CapyFlow is an AI development workflow for coding agents. You focus on the requirements, review the result, and decide how far to deliver. Your agent handles implementation, verification and project knowledge, with your approval for Git delivery.

**[Get started](docs/guide.en.md)** · **[Cross Check](docs/guide.en.md#cross-check)** · **[Switch agents](docs/guide.en.md#resume-and-switch-agents)** · **[Troubleshooting](docs/guide.en.md#configuration-and-troubleshooting)**

## Build like a capybara

- **Follow the whole change.** Move from a requirement through design, implementation, verification and delivery without treating documentation as a separate filing task.
- **Keep knowledge with the code.** Feature requirements, design and change records live in your Git project; local progress stays on your machine.
- **Check beyond the diff.** Cross Check asks an independent reviewer to trace affected callers, target branches and historical business constraints. It identifies risks, but cannot guarantee every regression is found.
- **Continue without the chat.** Resume from project records and local progress, including when switching supported hosts in the same workspace.
- **Stay in control.** Development approval is not delivery approval. Review separate previews before committing, pushing or opening a PR.

## Quick start

CapyFlow is an **unpublished local alpha**. Windows with OpenCode and Claude Code has been exercised; other platforms and hosts need further validation. Node.js 24.11+ (24.x) or 26 and Git are required.

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd run build
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.2.tgz
```

In a trusted Git project, run `capyflow`, review the setup preview and select your host. Then ask your agent to use the CapyFlow skill:

> Add CSV export for orders. Preserve the order and duplicates. Test it, and stop before committing.

The host controls execution permissions. Review and Cross Check depend on the available host and reviewer; local checks cannot certify GitHub PR or CI status.

## License

See [LICENSE](LICENSE).
