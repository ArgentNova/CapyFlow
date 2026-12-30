<div align="center">
  <img src="assets/capyflow-logo.svg" alt="CapyFlow 標誌" width="128">
  <h1>CapyFlow</h1>
  <p><strong>讓 AI 開發像水豚一樣從容。</strong></p>
  <p>從需求到交付，把注意力留給真正重要的事情。</p>
  <p><img src="https://img.shields.io/badge/status-local%20alpha-d7a76b" alt="本機 Alpha"> <img src="https://img.shields.io/badge/Node.js-24.11%2B%20%7C%2026-183e38" alt="Node.js 版本"></p>
  <p><a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · 繁體中文 · <a href="README.ja.md">日本語</a></p>
</div>

CapyFlow 是面向 Coding Agent 的 AI 開發工作流程。你專注需求、確認結果並決定交付範圍；Agent 負責開發、驗證和專案知識維護，經授權後執行 Git 交付。

**[使用指南](docs/guide.zh-TW.md)** · **[Cross Check](docs/guide.zh-TW.md#cross-check)** · **[接續工作](docs/guide.zh-TW.md#接續工作)**

## 從需求到交付

- **完整變更流程**：串接需求、設計、實作、驗證及交付。
- **知識跟隨程式碼**：需求、設計與變更紀錄保存在 Git 專案中。
- **Cross Check**：獨立檢查呼叫端、目標分支與歷史業務限制；不能保證發現所有問題。
- **不中斷接續**：在同一工作區依據專案紀錄和本機進度恢復工作，不依賴聊天紀錄。
- **交付由你控制**：提交、推送或建立 PR 之前分別檢查預覽並授權。

目前為**尚未發布的本機 Alpha**。已在 Windows 的 OpenCode 和 Claude Code 實測；其他平台與宿主仍需驗證。需要 Git 和 Node.js 24.11+（24.x）或 26。

**專案已經接入？** 先升級全域 CLI，再到各專案的每個工作區執行 `capyflow update --json` 預覽變更。請參閱[在現有專案中升級 CapyFlow](docs/guide.zh-TW.md#在現有專案中升級-capyflow)。

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd run build
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.3.tgz
```

在可信的 Git 專案執行 `capyflow`，檢查安裝預覽、選擇宿主，再請 Agent 使用 CapyFlow。執行權限由宿主管理；本機檢查無法證明 GitHub PR 或 CI 狀態。

## 授權

詳見 [LICENSE](LICENSE)。
