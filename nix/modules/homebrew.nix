{ config, lib, ... }:

let
  # brew trust（Homebrew 6+）にも渡すため let で束ねる
  # 1password/tap は現行 Homebrew で tap 自体が不正扱い（Linux stanza 欠落）になり tap できない。
  # 1password / 1password-cli は公式 cask にあるため tap は不要。
  # skhd の tap は作者のアカウント改名で koekeishiya → asmvik に移った。旧名 koekeishiya は
  # 現在別人が取得しているため（GitHub の転送が切れると別人の formula を取り込みうる）、
  # 必ず asmvik を指定する。
  taps = [
    "asheshgoplani/tap"
    "asmvik/formulae"
    "hamed-elfayome/claude-usage"
    "nikitabobko/tap"
    "phuryn/claude-usage"
    "stablyai/orca"
    "supabase/tap"
    "ynqa/tap"
    "yukiarrr/tap"
  ];
in
{
  # Homebrew 6+ はサードパーティ tap を明示的に信頼しないと formula/cask を
  # 読み込まない（新規マシンで brew bundle が失敗する）。trust.json は
  # ユーザー単位の設定なので primaryUser として事前に登録する。
  system.activationScripts.preActivation.text = ''
    if [ -x /opt/homebrew/bin/brew ] && sudo -u ${config.system.primaryUser} -H /opt/homebrew/bin/brew trust --help >/dev/null 2>&1; then
      ${lib.concatMapStringsSep "\n    " (
        tap: ''sudo -u ${config.system.primaryUser} -H /opt/homebrew/bin/brew trust "${tap}" || true''
      ) taps}
    fi
  '';

  homebrew = {
    enable = true;

    onActivation = {
      autoUpdate = true;
      upgrade = true;
      cleanup = "none"; # Keep user-installed apps outside this config.
    };

    # === Taps ===
    inherit taps;

    # === Formulae (Nix にないもの / tap 依存 / macOS 固有) ===
    brews = [
      "actionlint" # GitHub Actions workflow linter
      "apkeep" # APK downloader (Android 実機デバッグ用)
      "asheshgoplani/tap/agent-deck" # Agent Deck CLI
      "bash" # bash 4+ (setup-claude.sh や typeset -g を使うスクリプトが必要。macOS 標準は 3.2)
      "bats-core" # BATS (test/integration/ の実行に必要)
      "cliclick" # macOS automation
      "cmake" # ネイティブ拡張のビルド
      "cocoapods" # iOS/Flutter 依存管理
      "doppler" # Doppler secret management CLI
      "gitleaks" # 資格情報スキャン (security-credential-scan)
      "jadx" # APK デコンパイラ (Android 実機デバッグ用)
      "mas" # Mac App Store CLI
      "openjdk@17" # Android ビルド用 JDK (nixpkgs の openjdk は最新系)
      "opentofu" # Terraform 互換 IaC
      "pango" # テキスト描画ライブラリ (ネイティブ拡張のビルド)
      "pinentry-mac" # GPG pinentry for macOS
      "pkgconf" # pkg-config 互換 (ネイティブ拡張のビルド)
      "sccache" # コンパイルキャッシュ
      "scrcpy" # Android 実機の画面ミラーリング・操作
      "swiftlint" # Swift linter
      "terragrunt" # Terraform/OpenTofu ラッパー
      "xcodegen" # Xcode プロジェクト生成
      "yq" # YAML/JSON プロセッサ

      # Tap-dependent formulae
      "asmvik/formulae/skhd"
      "phuryn/claude-usage/claude-usage" # Claude Code の利用量ダッシュボード
      "supabase/tap/supabase"
      "ynqa/tap/jnv"
      "yukiarrr/tap/ecsk"
    ];

    # === Casks (GUI Applications) ===
    casks = [
      # Security & Privacy
      "1password"
      "1password-cli"

      # Development Tools
      # gcloud は nixpkgs の google-cloud-sdk で管理（cask の postinstall が
      # virtualenv コマンドを要求し、新規マシンで失敗するため）
      "android-commandlinetools" # sdkmanager / avdmanager
      "android-platform-tools" # adb (Android 実機デバッグ用)
      "android-studio"
      "cursor"
      "dotnet-sdk"
      "elgato-stream-deck"
      "flutter"
      "godot" # 2D/3D ゲームエンジン
      "lm-studio"
      "ngrok"
      "orbstack"
      "session-manager-plugin" # AWS SSM Session Manager
      "tableplus"
      "visual-studio-code"

      # Communication
      "beeper" # 統合チャットクライアント
      "discord"
      "slack"
      "zoom"

      # Productivity
      "aerospace"
      "bettertouchtool"
      "duet"
      "linear"
      # Word / Excel / PowerPoint / Outlook / OneNote / OneDrive を含む。
      # 個別 cask (microsoft-excel, onedrive など) とは conflicts_with で併用不可
      "microsoft-office"
      "microsoft-teams"
      "notion"
      "notion-calendar"
      "raycast"
      "readdle-spark"

      # AI Tools
      "chatgpt"
      "claude"
      "cmux"
      "hamed-elfayome/claude-usage/claude-usage-tracker" # Claude 利用上限のメニューバー表示
      "manus" # Manus Studio
      # homebrew/cask の orca は別物 (disabled) なので tap の完全名で指定する
      "stablyai/orca/orca"
      "typeless" # AI voice dictation

      # Browsers
      "google-chrome"
      "thebrowsercompany-dia"

      # Utilities
      "appcleaner"
      "arq" # バックアップ
      "blackhole-2ch"
      "calibre"
      "creality-print" # 3D プリンタ用スライサー
      "deepl"
      "displaylink" # DisplayLink Manager (インストール後に再起動が必要)
      "dropbox"
      "freecad" # 3D CAD
      "google-drive"
      "google-japanese-ime"
      "hhkb-studio" # HHKB Studio キーマップツール
      "jordanbaird-ice"
      "libreoffice"
      "parallels-client"
      # qblocker は 2026-04-01 に Homebrew で disabled（upstream 非保守）になったため外した
      "the-unarchiver"

      # Network
      "tailscale-app"
    ];

    # === Mac App Store ===
    masApps = {
      "Keynote" = 361285480;
      "LINE" = 539883307;
      "Numbers" = 361304891;
      "Pages" = 361309726;
      "Paste" = 967805235;
      "Prime Video" = 545519333;
      "Windows App" = 1295203466;
      "Xcode" = 497799835;
    };
  };
}
