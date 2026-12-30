---
id: CF-20261230-4KTBR4
title: 在四语 README 中说明 CLI 跨平台验证范围和 CI 状态
features:
  - readme-platforms
related_changes:
  - CF-20261230-2RVKBZ
  - CF-20261230-VK842E
reverts: []
---
# 在四语 README 中说明 CLI 跨平台验证范围和 CI 状态

帮助使用者区分 CLI 自动化测试和 Agent 实测，提供 CI 徽章及 macOS 和 Linux 安装示例

## Verification
All four READMEs distinguish CLI tests from agent integration coverage, link to main CI, retain upgrade links and include both installation examples.
- docs: Verified 153 local references and anchors across four READMEs, guides and command references. docs check and git diff --check passed. Badge URLs match ci.yml and main push; the first main run follows merge.
- platforms: Matched the CLI matrix against six successful jobs for a1caea1 in GitHub Actions run 52759672236 attempt 2. Host coverage is documented separately. New HEAD needs its own PR checks.
- install: Checked PowerShell and Bash syntax and matched commands to package.json in all four languages. Windows Node 24.19 clean clone, frozen install with npx pnpm@10.30.3, npm pack and isolated global install reported 1.0.0-alpha.3. All four README files matched the tarball byte for byte. Package smoke passed.
