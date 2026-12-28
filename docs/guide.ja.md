# CapyFlow ガイド

[ホーム](../README.ja.md) · [English](guide.en.md) · [简体中文](guide.zh-CN.md) · [繁體中文](guide.zh-TW.md) · 日本語

## インストール

未公開のローカル Alpha です。Git と Node.js 24.11+（24.x）または 26 が必要です。Windows の OpenCode と Claude Code で検証していますが、他の環境は追加検証が必要です。

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd run typecheck
npm.cmd test
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.1.tgz
capyflow --version
```

グローバルインストールは任意です。代わりに `node <CapyFlowの絶対パス>/dist/cli.mjs` を使えます。ホストからコマンドを実行できるよう PATH を設定してください。Git Hook は実際の CLI パスを参照するため、パスを維持してください。上記は Windows PowerShell の例です。

## セットアップと開発

信頼できる Git プロジェクトで `capyflow` を実行し、言語とホストを選択してプレビューを確認します。コマンドで分けて実行することもできます。

```powershell
capyflow init --lang zh-CN --agents opencode claude-code --json
capyflow init --lang zh-CN --agents opencode claude-code --apply
capyflow doctor
capyflow status --json
```

`--no-hooks` で Git Hook のインストールを省略できます。競合する既存 Hook は維持されます。エージェントに CapyFlow Skill の使用を依頼し、要件、確認方法、デリバリーの停止点を伝えます。例：「注文の CSV エクスポートを追加し、順序と重複を維持。テスト後、コミット前に停止してください。」

要件と設計は `docs/capyflow/features/<feature>/` に、変更記録はコードと共に Git で保存されます。ローカル進捗は Git 共通ディレクトリにあり、`.capyflow/local/current.json` が現在の選択を保持します。`.capyflow/local/` はコミットしません。クローンに未コミットの変更やローカル進捗は自動的に移りません。

`capyflow status --json`、`capyflow list`、`capyflow show <id>` で状態を確認します。エージェントは実際のテスト結果を記録します。CLI は記録を検証しますが、テストが実行されたことを独立して証明できません。関連する変更により証拠は無効になることがあります。

## レビューとデリバリー

独立レビューが必須でレビュアーを利用できない場合、レビューは保留のままです。自己レビューで代用しません。開発の承認はデリバリーの承認ではありません。`capyflow commit --files <paths...>`、`capyflow push <remote> <branch>`、`capyflow pr <remote> <target> --body <text>` をそれぞれプレビューし、範囲と宛先を確認して承認します。同一ファイルに異なる所有者のステージ済み・未ステージ変更が混在する場合、手動で分離します。権限はホストが管理します。

## Cross Check

`capyflow cross-check <target> --json` でターゲットと候補マージの情報を収集し、独立したレビュアーが提供されたコード、履歴、呼び出し元、テストを確認します。結果の記録後、`capyflow readiness <target> --json` で阻害要因と未確認の範囲を確認します。範囲が変わると以前の結果は無効になります。ローカルチェックはリモート PR や CI の状態を保証しません。GitHub 操作には `gh` と認証が必要です。

## 作業の再開

エージェントを切り替える前に前の書き込みを停止します。同じワークツリーで `capyflow list` と `capyflow status --json` を確認し、必要に応じて `capyflow resume <change-id>` を実行します。編集前に ID、ワークツリー、チェックポイントを確認してください。状態確認や再開が拒否された場合は停止します。別のマシンでは同期された記録のみ復元できます。

## トラブルシューティング

- コマンドが見つからない：ホストの PATH を確認し、対象のワークツリーで `capyflow doctor` を実行します。
- レビュアーを利用できない：保留にして状況を報告します。
- 証拠が古い：変更を確認し、必要に応じて再開、再検証、再レビューします。
- デリバリーが拒否された：停止し、権限回復後に再プレビューと承認を行います。
- リモートや CI が利用できない：未確認として報告します。

`capyflow config --json` で設定を確認します。`config --set <json>` はプレビュー、`--apply` は保存、`--personal` は個人設定を選択します。CLI はプロジェクト YAML のコマンドを実行しません。
