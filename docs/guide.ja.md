# CapyFlow ガイド

[ホーム](../README.ja.md) · [English](guide.en.md) · [简体中文](guide.zh-CN.md) · [繁體中文](guide.zh-TW.md) · 日本語

## インストール

導入済みの場合は、[既存のプロジェクトで CapyFlow を更新する](#既存のプロジェクトで-capyflow-を更新する)を参照してください。

未公開のローカル Alpha です。Git と Node.js 24.11+（24.x）または 26 が必要です。Windows の OpenCode と Claude Code で検証していますが、他の環境は追加検証が必要です。

```powershell
git clone https://github.com/ArgentNova/CapyFlow.git
cd CapyFlow
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd run typecheck
npm.cmd test
npm.cmd pack
npm.cmd install -g .\capyflow-1.0.0-alpha.3.tgz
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

## 既存のプロジェクトで CapyFlow を更新する

**グローバル CLI は一度だけ更新し、導入済みのワークツリーは個別に更新します。** `capyflow update` は、インストール済みの CLI に付属するテンプレートで現在のワークツリーの連携ファイルを更新します。新しい CLI のダウンロードは行いません。目的のバージョンがインストール済みなら手順 2 から始めてください。再初期化は不要です。

先にエージェントの既存セッションからの書き込みを止めます。作業中の場合は元のワークツリーで `capyflow status --json` を実行し、変更 ID、ブランチ、タスク、デリバリーの停止点を控えます。以下の PowerShell の例では、パスとパッケージ名を実際のものに置き換えてください。

### 1. グローバル CLI を更新する

- **信頼できる新版の `.tgz` がある場合**は、下の `npm.cmd install -g` に進みます。
- **ソースからビルドする場合**は、CapyFlow のソースディレクトリで、目的の上流ブランチを追跡しているか確認します。特定のバージョンをすでにチェックアウトしている場合は `git pull --ff-only` を省略します。コマンドが失敗した場合は、原因を解消してから次に進んでください。

```powershell
cd D:\Code\CapyFlow
git pull --ff-only
npx.cmd --yes pnpm@10.30.3 install --frozen-lockfile
npm.cmd pack
```

パッケージの実際のパスを指定してインストールし、バージョンを確認します。

```powershell
npm.cmd install -g D:\Code\CapyFlow\capyflow-1.0.0-alpha.3.tgz
capyflow --version
```

### 2. 自分のプロジェクトを更新する

**自分のプロジェクトのルート**に移動し、変更をプレビューします。`shop` の場合は次のとおりです。

```powershell
cd D:\Code\shop
capyflow update --json
```

`changes` と `warnings` を確認します。手動で編集したファイルや既存の Hook が保持されるという警告が出た場合は、差分を確認して必要なカスタマイズを残します。プレビューに問題がなければ、次を実行します。`changes` が空の場合は `--apply` を省略します。

```powershell
capyflow update --apply
capyflow doctor --json
capyflow status --json
```

`doctor` の `version`（CLI）と `installed`（現在のワークツリー）がどちらも目的のバージョンで、`healthy` が `true` なら更新は完了です。問題がある場合は `problems` を確認します。`D:\Code\shop-order-export` など、ほかのワークツリーでも CapyFlow を使っている場合は、それぞれのディレクトリで手順 2 を繰り返します。

### 更新後に作業を再開する

元のワークツリーとブランチでエージェントの新しいセッションを開き、変更 ID、タスク、停止点を照合します。`selected` が `null` の場合はブランチを確認し、`capyflow list` で元の変更を探します。再開する ID を確認してから `capyflow resume <id>` を実行し、状態を再確認します。Git の追跡対象ファイルが変わった場合は `verificationStatus` を確認してください。`unchecked` は検証結果を確認できなかったことを示し、`stale` は再検証が必要なことを示します。

## トラブルシューティング

- コマンドが見つからない：ホストの PATH を確認し、対象のワークツリーで `capyflow doctor` を実行します。
- レビュアーを利用できない：保留にして状況を報告します。
- 証拠が古い：変更を確認し、必要に応じて再開、再検証、再レビューします。
- デリバリーが拒否された：停止し、権限回復後に再プレビューと承認を行います。
- リモートや CI が利用できない：未確認として報告します。

`capyflow config --json` で設定を確認します。`config --set <json>` はプレビュー、`--apply` は保存、`--personal` は個人設定を選択します。CLI はプロジェクト YAML のコマンドを実行しません。
