<div align="center">
  <img src="assets/capyflow-logo.svg" alt="CapyFlow 標誌" width="128">
  <h1>CapyFlow</h1>
  <p><strong>讓 AI 開發像水豚一樣從容。</strong></p>
  <p>從需求到交付，把注意力留給真正重要的事情。</p>
  <p><a href="https://github.com/ArgentNova/CapyFlow/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush"><img src="https://github.com/ArgentNova/CapyFlow/actions/workflows/ci.yml/badge.svg?branch=main&amp;event=push" alt="main 分支 CI 狀態"></a> <a href="https://turnspot.org/#/p/43"><img src="https://turnspot.org/api/badge/ArgentNova/CapyFlow?style=compact" alt="TurnSpot"></a> <img src="https://img.shields.io/badge/status-local%20alpha-d7a76b" alt="本機 Alpha"> <img src="https://img.shields.io/badge/Node.js-24.11%2B%20%7C%2026-183e38" alt="Node.js 版本"></p>
  <p><a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · 繁體中文 · <a href="README.ja.md">日本語</a></p>
</div>

CapyFlow 是面向 Coding Agent 的 AI 開發工作流程。你專注需求、確認結果並決定交付範圍；Agent 負責開發、驗證和專案知識維護，經授權後執行 Git 交付。

**[使用指南](docs/guide.zh-TW.md)** · **[Cross Check](docs/guide.zh-TW.md#cross-check)** · **[接續工作](docs/guide.zh-TW.md#接續工作)**

## 為什麼需要 CapyFlow

- **分支測試都通過了，合併到 `main` 還是可能出問題。** 你新增了 CSV 匯出，`main` 同時改了訂單篩選；即使 Git 合併沒有衝突，也可能匯出錯誤的訂單。CapyFlow 的 Cross Check 會針對指定的目標分支檢查候選合併，回報發現的問題與未涵蓋的部分。
- **接了新需求，卻忘了切換分支。** 訂單匯出還沒交付，Agent 又在同一個分支修改退款，最後兩項變更混在同一個 PR。CapyFlow 會在開工前請你確認基準分支、開發分支與工作區；需要隔離時，可以建立新分支或使用獨立的 worktree。
- **換了工作階段，不知道從哪裡繼續。** 昨天的工作做到一半，只看程式碼差異，很難知道還有哪些任務未完成、哪些檢查已執行。在原本的工作區，Agent 可以根據已確認的範圍、待辦事項與驗證紀錄接續工作。
- **程式碼更新了，技術文件還停在舊版本。** 匯出規則已經變了，設計文件卻還描述舊行為。CapyFlow 將相關需求與設計文件的維護納入開發流程，讓 Agent 在同一項變更中更新受影響的文件，和程式碼一起審查、一起提交。

## 從需求到交付

- **完整變更流程**：串接需求、設計、實作、驗證及交付。
- **知識跟隨程式碼**：需求、設計與變更紀錄保存在 Git 專案中。
- **Cross Check**：獨立檢查呼叫端、目標分支與歷史業務限制；不能保證發現所有問題。
- **不中斷接續**：在同一工作區依據專案紀錄和本機進度恢復工作，不依賴聊天紀錄。
- **交付由你控制**：提交、推送或建立 PR 之前分別檢查預覽並授權。

## 安裝 CLI

請準備 Git、Node.js 24.11 或更新的 24.x（也支援 26 以上版本），以及可用的 Coding Agent。

- **CLI 跨平台驗證：** GitHub Actions 在 Windows、Linux（Ubuntu）和 macOS（Intel）上分別使用 Node.js 24 和 26，自動測試 CLI 功能、安裝與升級。目前尚未涵蓋 Apple Silicon 原生環境。
- **Agent 整合實測：** 已在 Windows 上驗證 OpenCode 和 Claude Code。其他平台的 Agent 整合與 Codex 尚未實測。

**專案已經接入？** 先升級全域 CLI，再到各專案的每個工作區執行 `capyflow update --json` 預覽變更。請參閱[在現有專案中升級 CapyFlow](docs/guide.zh-TW.md#在現有專案中升級-capyflow)。

目前的 Alpha 版尚未發布到 npm。請依作業系統選用下列其中一組指令，從原始碼打包安裝。

**Windows（PowerShell）**

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.3.tgz
capyflow.cmd --version
```

**macOS / Linux（Bash 或 Zsh）**

```sh
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx --yes pnpm@10.30.3 install --frozen-lockfile
npm pack
npm install -g ./capyflow-1.0.0-alpha.3.tgz
capyflow --version
```

`npm pack` 會先建置 CLI。若產生的 `.tgz` 檔名不同，安裝時請使用實際檔名。

在可信的 Git 專案執行 `capyflow`，檢查安裝預覽、選擇宿主，再請 Agent 使用 CapyFlow。執行權限由宿主管理；本機檢查無法證明 GitHub PR 或 CI 狀態。

## 授權

詳見 [LICENSE](LICENSE)。
