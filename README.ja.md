<div align="center">
  <img src="assets/capyflow-logo.svg" alt="CapyFlow ロゴ" width="128">
  <h1>CapyFlow</h1>
  <p><strong>カピバラのように、落ち着いて AI 開発。</strong></p>
  <p>要件からデリバリーまで、大切なことに集中しましょう。</p>
  <p><a href="https://github.com/ArgentNova/CapyFlow/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush"><img src="https://github.com/ArgentNova/CapyFlow/actions/workflows/ci.yml/badge.svg?branch=main&amp;event=push" alt="main ブランチの CI ステータス"></a> <img src="https://img.shields.io/badge/status-local%20alpha-d7a76b" alt="ローカル Alpha"> <img src="https://img.shields.io/badge/Node.js-24.11%2B%20%7C%2026-183e38" alt="Node.js バージョン"></p>
  <p><a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · 日本語</p>
</div>

CapyFlow はコーディングエージェント向けの AI 開発ワークフローです。開発者は要件と結果に集中し、デリバリーの範囲を決定します。エージェントは開発、検証、プロジェクト知識の維持を担当し、承認を得て Git 操作を実行します。

**[使い方](docs/guide.ja.md)** · **[Cross Check](docs/guide.ja.md#cross-check)** · **[作業の再開](docs/guide.ja.md#作業の再開)**

## 要件からデリバリーまで

- **一連の変更を支援**：要件、設計、実装、検証、デリバリーをつなぎます。
- **知識をコードと共に**：要件、設計、変更記録を Git プロジェクトに保管します。
- **Cross Check**：呼び出し元、ターゲットブランチ、過去の業務制約を独立して確認します。すべての問題の検出は保証されません。
- **会話履歴なしで再開**：同じワークスペースのプロジェクト記録とローカル進捗を使って作業を引き継げます。
- **デリバリーは開発者が管理**：コミット、プッシュ、PR 作成はそれぞれプレビューし、承認します。

## CLI のインストール

Git、Node.js（24.11 以降の 24.x または 26 以上）、セットアップ済みのコーディングエージェントが必要です。

- **CLI の動作確認：** GitHub Actions では、Windows、Linux（Ubuntu）、macOS（Intel）でそれぞれ Node.js 24 と 26 を使い、CLI の機能、インストール、アップグレードを自動テストしています。Apple Silicon のネイティブ環境は対象外です。
- **エージェント連携：** Windows で OpenCode と Claude Code との連携を確認しました。他の OS での連携と Codex との連携は未検証です。

**導入済みの場合**は、グローバル CLI を更新してから、各プロジェクトのワークツリーごとに `capyflow update --json` で変更を確認します。[既存のプロジェクトで CapyFlow を更新する](docs/guide.ja.md#既存のプロジェクトで-capyflow-を更新する)を参照してください。

現在の Alpha 版は npm で未公開です。お使いの OS に合わせて、以下のいずれかの手順でソースからパッケージを作成し、インストールしてください。

**Windows（PowerShell）**

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.3.tgz
capyflow.cmd --version
```

**macOS / Linux（Bash または Zsh）**

```sh
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx --yes pnpm@10.30.3 install --frozen-lockfile
npm pack
npm install -g ./capyflow-1.0.0-alpha.3.tgz
capyflow --version
```

`npm pack` はパッケージの作成前に CLI をビルドします。生成された `.tgz` のファイル名が異なる場合は、実際のファイル名を使ってください。

信頼できる Git プロジェクトで `capyflow` を実行し、セットアップを確認してからエージェントに CapyFlow の使用を依頼してください。権限はホストが管理します。ローカルチェックは GitHub PR や CI の状態を保証しません。

## ライセンス

[LICENSE](LICENSE) をご覧ください。
