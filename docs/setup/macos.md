# macOS 新規マシンセットアップ

新規 Mac (Apple Silicon) をこのリポジトリの nix-darwin 構成で立ち上げる手順。
実際の新規マシンセットアップ (2026-07) で検証済み。

## 前提

- Apple Silicon Mac (`aarch64-darwin`)
- 管理者権限のあるユーザー
- `git` が使えること (初回 `git` 実行時に Xcode Command Line Tools が入る)

## 1. リポジトリの取得

ghq 階層に配置する (zsh エイリアスや private-config 参照がこのパスを前提とする)。

```bash
mkdir -p ~/develop/github.com/keito4
git clone https://github.com/keito4/config.git ~/develop/github.com/keito4/config
```

## 2. Homebrew のインストール

nix-darwin の homebrew モジュールは brew 本体がインストール済みであることを前提とする。

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

サードパーティ tap の信頼設定 (Homebrew 6+) は activation 時に自動で行われる
(`nix/modules/homebrew.nix` の preActivation)。

## 3. Nix のインストール

```bash
curl -fsSL https://install.determinate.systems/nix | sh -s -- install
```

> **Note**: Determinate Nix を使う場合、nix-darwin の Nix 管理と衝突するため
> flake のホスト定義で `determinateNix = true` を指定する (手順 5)。

## 4. GUI 前提の準備

- **App Store にサインイン**する (`masApps` の Xcode / LINE 等のインストールに必要)
- **Kanary を手動インストール**する ([ADR 0016](../adr/0016-use-kanary-for-keyboard-remapping.md))。
  <https://kanary.download/download> から ZIP を取得し、`Kanary.app` を
  `/Applications` または `~/Applications` に配置する。無いと activation が
  システムチェックで失敗する。

## 5. 端末一覧にホストを追加

端末名・ユーザー名は組織情報を含みうるため、公開の `nix/flake.nix` ではなく
非公開の `keito4/private-config` の `nix/hosts.nix` で管理している。
`nix/flake.nix` は flake input `private-config` からこのファイルを読む。

```nix
"<hostname>" = {             # scutil --get LocalHostName の値
  username = "<username>";   # whoami の値
  determinateNix = true;     # Determinate Nix の場合のみ
};
```

private-config へ push したら、このリポジトリで入力を更新してコミットする。

```bash
cd ~/develop/github.com/keito4/config/nix && nix flake update private-config
```

private-config の取得には GitHub の認証が要る（`gh auth login` 済みで、git が
`gh` を credential helper として使える状態にしておく）。

## 6. 初回の darwin-rebuild

初回は darwin-rebuild が未導入のため `nix run` で実行する。sudo 下の root は
GitHub の認証を持たないので、先にユーザー権限で flake の入力を取得しておく。

```bash
nix --extra-experimental-features "nix-command flakes" \
  flake archive ~/develop/github.com/keito4/config/nix
sudo /nix/var/nix/profiles/default/bin/nix run nix-darwin/master#darwin-rebuild \
  --extra-experimental-features "nix-command flakes" \
  -- switch --flake ~/develop/github.com/keito4/config/nix
```

初回は Cask 群のインストールで時間がかかる。2 回目以降は `make nix-switch`
(または zsh エイリアス `nix-switch`) で適用できる。

## 7. Claude Code / エージェント設定

```bash
# Claude Code CLI (ネイティブインストーラー、~/.local/bin に配置)
curl -fsSL https://claude.ai/install.sh | bash

# private-config (dotfiles の symlink 先)
gh repo clone keito4/private-config ~/develop/github.com/keito4/private-config

# 設定同期 + プラグインインストール
cd ~/develop/github.com/keito4/config
make claude-setup
```

`.claude` / `.mcp.json` / codex / cursor / gemini の設定取り込みは
`./script/import.sh` (または `script/lib/config.sh` の `config::import_*`) で行う。

## 8. 個人設定

```bash
# Git の個人情報 (リポジトリ側は意図的に未設定)
git config --global user.name "Your Name"
git config --global user.email "your.email@example.com"

# 1Password にサインインした後
make credentials
```

## 9. 権限の許可 (GUI)

初回起動時に macOS の許可が必要:

- **Kanary**: Gatekeeper の確認、アクセシビリティ / 入力監視
- **skhd**: アクセシビリティ (許可しないと IME ショートカットが動かない)。
  許可対象は `/usr/local/bin/skhd` (activation がコピーする安定パス)。
  ファイル選択ダイアログでは Cmd+Shift+G でパスを直接入力する。
  許可後は `launchctl kickstart -k gui/$(id -u)/org.nixos.skhd` で再起動する。
  `/usr/local/bin/skhd` は ad-hoc 署名のため nixpkgs の skhd が更新されるたびに
  許可が失効する。`sudo ./script/macos/setup-skhd-signing.sh` を一度実行して
  固定 identity での自己署名を有効にし、`make nix-switch` を流したあとアクセシ
  ビリティで skhd を削除・再追加すると、以後の更新でも許可が保持される
- **Xcode**: 初回起動時のライセンス同意 (`sudo xcodebuild -license accept` でも可)

## 10. Homebrew の宣言に入れていないアプリ

cask が無いアプリは `nix/modules/homebrew.nix` で管理できないため、新端末で一度だけ手で入れる。

| アプリ                      | 入手方法                | 備考                                                     |
| --------------------------- | ----------------------- | -------------------------------------------------------- |
| Kanary                      | 配布元から入手 (手順 4) |                                                          |
| screenpipe / Cue / Grok Bot | 配布元から入手          |                                                          |
| Pickle                      | App Store から入手      | iPhone / iPad 向けアプリ                                 |
| Muse                        | 配布元から入手          | Homebrew の `muse` cask は同名の別アプリなので使わない   |
| Upright / Vitals            | 自作アプリを配置        | Homebrew の `vitals` cask は同名の別アプリなので使わない |

宣言済みの cask のうち、次のものは導入後に手作業が残る。

- **DisplayLink Manager** (`displaylink`): インストール後に再起動し、画面収録を許可する
- **Arq** (`arq`): 既存のバックアップ先へ再接続してバックアップを引き継ぐ
- **Microsoft 365** (`microsoft-office` / `microsoft-teams`): サインインしてライセンスを有効化する

## 11. アプリ設定の移行

| 対象                                             | 方法                                                                                                 |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| zsh / git / tmux / AeroSpace / 入力ソース / Dock | 作業不要 (nix-darwin / home-manager が配置する)                                                      |
| Claude Code / Codex / Cursor / Gemini / MCP      | 手順 7 の `make claude-setup` と `./script/import.sh`                                                |
| BetterTouchTool のジェスチャー                   | `script/macos/setup-bettertouchtool.js` ([ADR 0017](../adr/0017-manage-bettertouchtool-gestures.md)) |
| Raycast                                          | 旧端末で設定をエクスポートし、新端末でインポートする (Cloud Sync を使っていれば不要)                 |
| Stream Deck                                      | 旧端末でプロファイルをバックアップし、新端末で復元する                                               |
| 1Password / Notion / Linear / Slack / ブラウザ   | サインインすれば同期される                                                                           |
| screenpipe                                       | 下の「screenpipe の移行」の手順でコピーする                                                          |
| Kanary / Vitals などの手動導入アプリ             | 下の「手動導入アプリの設定」を参照                                                                   |

### screenpipe の移行

クラウド同期を使っていなければ、設定は `~/.screenpipe` にしか無い。次の表のとおりに移す。

| 対象                  | 場所                                                      | 扱い                                                |
| --------------------- | --------------------------------------------------------- | --------------------------------------------------- |
| アプリの設定          | `~/.screenpipe/store.bin`                                 | コピーする                                          |
| パイプの定義          | `~/.screenpipe/pipes/<名前>/pipe.md`                      | コピーする (同じフォルダのログと作業ファイルは不要) |
| 常駐タスク (launchd)  | private-config の `.claude/scheduled-tasks/screenpipe-*/` | 各フォルダの説明を読み、`install.sh` で入れ直す     |
| 接続先の認証情報      | `~/.screenpipe/secrets.sqlite`                            | コピーせず、新端末で接続し直す                      |
| 録画・音声・検索用 DB | `~/.screenpipe/storage` / `~/.screenpipe/data`            | 過去の記録が要るときだけコピーする (数十 GB になる) |

```bash
# 両方の端末で screenpipe をメニューから終了してから、新端末で実行する。
# 起動中は screenpipe が store.bin を上書きするので、コピーした設定が残らない。
OLD=<旧端末のホスト名>
mkdir -p ~/.screenpipe/pipes
rsync -a "$OLD:.screenpipe/store.bin" ~/.screenpipe/
rsync -a --prune-empty-dirs --include='*/' --include='pipe.md' --exclude='*' \
  "$OLD:.screenpipe/pipes/" ~/.screenpipe/pipes/
```

- `store.bin` は端末の識別子 (`deviceId`) も含む。旧端末でも screenpipe を使い続ける場合の動作は確認していない
- この手順は新端末での復元をまだ試していない。実施したら結果に合わせて更新する

### 手動導入アプリの設定

| アプリ                         | 場所                                                       | 扱い                                                                        |
| ------------------------------ | ---------------------------------------------------------- | --------------------------------------------------------------------------- |
| Kanary の設定                  | `defaults` のドメイン `download.kanary.settings`           | 書き出して取り込む。Caps Lock → Control だけは activation が再設定する      |
| Kanary の録音                  | `~/Library/Application Support/Kanary/sessions`            | 過去の録音が要るときだけコピーする                                          |
| Vitals の設定                  | `defaults` のドメイン `jp.keito4.vitals`                   | 書き出して取り込む                                                          |
| Vitals のデータ                | `~/Library/Application Support/Vitals`                     | アプリを終了してからコピーする                                              |
| Vitals の常駐タスク            | `~/Library/LaunchAgents/jp.keito4.vitals.mobile-now.plist` | コピーしない (起動引数に端末とアカウントに固有の値を含む)                   |
| Upright                        | -                                                          | 移す設定は無い                                                              |
| Cue / Grok Bot / Pickle / Muse | -                                                          | サインインする。`~/.grokbot` は端末ごとの認証ファイルを含むのでコピーしない |

```bash
# 旧端末で書き出す
defaults export download.kanary.settings ~/kanary-settings.plist
defaults export jp.keito4.vitals ~/vitals-settings.plist

# 新端末で、Kanary と Vitals を終了してから取り込む
defaults import download.kanary.settings ~/kanary-settings.plist
defaults import jp.keito4.vitals ~/vitals-settings.plist
```

- Cue / Grok Bot / Pickle / Muse の設定がアカウント側に残るかは確認していない
- この節の手順も新端末での復元をまだ試していない。実施したら結果に合わせて更新する

## トラブルシューティング

| 症状                                                          | 原因 / 対処                                                                                                                                                                                                        |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `error: Determinate detected, aborting activation`            | flake のホスト定義に `determinateNix = true` を指定する                                                                                                                                                            |
| `error: Kanary.app is required for keyboard remapping.`       | 手順 4 の Kanary をインストールする                                                                                                                                                                                |
| `Refusing to load formula ... from untrusted tap`             | preActivation が自動で `brew trust` する。手動なら `brew trust <tap>`                                                                                                                                              |
| `typeset: -g: invalid option` でスクリプトやテストが失敗      | macOS 標準 bash 3.2 が原因。brew の `bash` (Brewfile 管理) が入っているか確認                                                                                                                                      |
| `warning: $HOME ... is not owned by you`                      | sudo 実行時の無害な警告                                                                                                                                                                                            |
| 入力ソース照会で Xcode の alert が出る                        | Xcode 更新直後などでライセンス未同意になると `xcrun swift` が exit 69 で失敗する (`select-input-source` は Swift 解釈実行。IME キー送信は既存の署名済み skhd を直接使用)。`sudo xcodebuild -license accept` で解消 |
| 日本語 IME を選択できるのに変換されない (入力が ASCII のまま) | Google 日本語入力の Converter / Renderer の launchd エージェントがログイン後のインストールで未ロード。ログアウト → ログイン (または再起動) で解消                                                                  |
| 入力ソースに ことえり / ABC など不要な項目が復活する          | TIS API やその場の無効化は macOS に差し戻される。`defaults write com.apple.HIToolbox AppleEnabledInputSources` で希望のリストを書き込み、ログインし直す (nix 設定の CustomUserPreferences と同内容)                |
| `op` / `make credentials` が `account is not signed in`       | 1Password アプリで 設定 → 開発者 → CLI 統合を有効化し、アプリを再起動する。それでも失敗するシェルでは同一シェル内で `eval "$(op signin --account my.1password.com)"` を実行してから使う                            |
