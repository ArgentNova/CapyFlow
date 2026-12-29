# CapyFlow 使用指南

[首頁](../README.zh-TW.md) · [English](guide.en.md) · [简体中文](guide.zh-CN.md) · 繁體中文 · [日本語](guide.ja.md)

## 安裝

本版本尚未發布，屬於本機 Alpha。需要 Git 和 Node.js 24.11+（24.x）或 26。Windows 的 OpenCode 和 Claude Code 已實測；其他環境仍需驗證。

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd run typecheck
npm.cmd test
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.2.tgz
capyflow --version
```

全域安裝可省略；改以 `node <CapyFlow絕對路徑>/dist/cli.mjs` 執行。宿主需要能在 PATH 找到命令。Git Hook 會引用 CLI 的實際路徑，請保持路徑穩定。以上為 Windows PowerShell 範例。

## 初始化與開發

在可信任的 Git 專案執行 `capyflow`，選擇語言和宿主，檢查預覽後確認。也可使用：

```powershell
capyflow init --lang zh-CN --agents opencode claude-code --json
capyflow init --lang zh-CN --agents opencode claude-code --apply
capyflow doctor
capyflow status --json
```

`--no-hooks` 可略過 Git Hook；已有衝突的 Hook 會保留。請 Agent 使用 CapyFlow Skill，描述需求、驗收方式和交付停止點。例如：「新增訂單 CSV 匯出，保留順序及重複項，測試完成後先不要提交。」

需求與設計放在 `docs/capyflow/features/<feature>/`，變更紀錄與程式碼一起由 Git 管理。本機進度位於 Git 共用目錄；`.capyflow/local/current.json` 保存目前工作區選擇。不要提交 `.capyflow/local/`。複製儲存庫不會自動帶走未提交的工作及本機進度。

使用 `capyflow status --json`、`capyflow list` 和 `capyflow show <id>` 查看狀態。Agent 應記錄實際測試結果；CLI 無法獨立證明測試確實執行。相關內容改變可能使證據失效。

## 審核與交付

啟用獨立審核時，必需的審核員不可用就保持待處理，不以自審替代。開發授權不等於交付授權：分別預覽 `capyflow commit --files <paths...>`、`capyflow push <remote> <branch>` 和 `capyflow pr <remote> <target> --body <text>`，核對範圍與目的地後再批准。同一檔案混合不同歸屬的暫存及未暫存修改時，需手動分離。權限由宿主管理。

## Cross Check

執行 `capyflow cross-check <target> --json` 收集目標分支和候選合併上下文，由獨立審核員檢查提供的程式碼、歷史、呼叫端與測試。錄入結果後，使用 `capyflow readiness <target> --json` 查看阻塞和覆蓋缺口。範圍變更會使舊結果失效。本機檢查不能證明遠端 PR 或 CI 狀態；GitHub 操作需要 `gh` 和認證。

## 接續工作

切換 Agent 前停止舊寫入者。在相同工作區檢查 `capyflow list`、`capyflow status --json`，必要時執行 `capyflow resume <change-id>`。編輯前核對 ID、工作區及檢查點；狀態或恢復命令被拒絕時停止。另一台機器只能恢復已同步的紀錄。

## 疑難排解

- 找不到命令：檢查宿主 PATH，並在正確工作區執行 `capyflow doctor`。
- 審核員不可用：保留待處理狀態並回報。
- 證據過期：檢查變更，必要時重新開啟、驗證並要求新審核。
- 交付遭拒：停止；權限恢復後重新預覽並取得新批准。
- 遠端或 CI 不可用：回報缺口，不假設已通過。

`capyflow config --json` 查看設定；`config --set <json>` 先預覽，核對後加 `--apply` 保存，`--personal` 選擇個人設定。CLI 不會執行專案 YAML 中的命令。
