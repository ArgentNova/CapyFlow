---
id: CF-20270102-AUMCCS
title: 在四语 README 的 CI 徽章旁添加 TurnSpot
features:
  - readme-platforms
related_changes: []
reverts: []
---
# 在四语 README 的 CI 徽章旁添加 TurnSpot

提供 TurnSpot 项目入口并保留 main 推送的动态 CI 状态

## Verification
All four READMEs link the compact TurnSpot badge to project 43 next to the unchanged dynamic main CI badge.
- badges: Verified current main CI badge reports passing and TurnSpot compact SVG returns HTTP 200. GitHub Markdown API preserved both badge images and TurnSpot links in all four headers.
- docs: Compared four READMEs to HEAD, only the requested badge was added. capyflow docs check and git diff --check passed.
