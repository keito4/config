# MCP Servers Configuration Guide

Claude CodeのMCPサーバー設定ガイドです。

## 概要

MCPサーバーは `.mcp.json` ファイルで設定します。このファイルには機密情報（APIキー等）が含まれるため、`.gitignore` に含まれており、バージョン管理されません。

## 設定ファイルの場所

プロジェクトルートに `.mcp.json` を作成します：

```json
{
  "mcpServers": {
    // サーバー設定をここに追加
  }
}
```

## パッケージのバージョン固定

`npx` / `uvx` で起動するMCPサーバーは、`パッケージ名@1.2.3` の形で版を固定します。`@latest` や版指定なしにすると、起動のたびにその時点の最新版が取得・実行されるためです。

- 対象: `.mcp.json` / `.codex/config.toml` / `.gemini/settings.json`
- 検査: `test/mcp-server-version-pin.test.js`（固定が外れるとテストが失敗します）
- 更新: 公開元の変更内容を確認したうえで、各ファイルの版番号を同じ値に上げるPRを出します

## 利用可能なMCPサーバー

### Playwright

ブラウザ自動化とE2Eテスト支援。

**設定:**

```json
{
  "mcpServers": {
    "playwright": {
      "type": "stdio",
      "command": "npx",
      "args": ["--yes", "@playwright/mcp@0.0.88"],
      "env": {}
    }
  }
}
```

**利用可能な操作:**

- ブラウザのナビゲーション
- 要素のクリック・入力
- スクリーンショット取得
- アクセシビリティスナップショット

### GitHub

GitHub操作の統合。

**設定:**

```json
{
  "mcpServers": {
    "github": {
      "type": "stdio",
      "command": "bash",
      "args": [
        "-c",
        "TOKEN=\"${GITHUB_PERSONAL_ACCESS_TOKEN:-${GITHUB_TOKEN:-$(gh auth token 2>/dev/null)}}\"; [ -n \"$TOKEN\" ] || { echo 'GitHub MCP: missing token (run gh auth login or set GITHUB_PERSONAL_ACCESS_TOKEN/GITHUB_TOKEN)' >&2; exit 1; }; export GITHUB_PERSONAL_ACCESS_TOKEN=\"$TOKEN\"; exec npx --yes @modelcontextprotocol/server-github@2025.4.8"
      ]
    }
  }
}
```

**利用可能な操作:**

- リポジトリの操作
- Issue/PRの管理
- コード検索

**注意:** `gh auth login` 済みの場合、`GITHUB_PERSONAL_ACCESS_TOKEN` や `GITHUB_TOKEN` の設定は不要です。`gh auth token` で自動取得されます。

### Figma

Figmaデザインツールとの統合。

**設定:**

```json
{
  "mcpServers": {
    "figma": {
      "type": "http",
      "url": "https://mcp.figma.com/mcp",
      "headers": {}
    }
  }
}
```

**利用可能な操作:**

- デザインファイルの読み取り
- コンポーネント情報の取得
- デザインからコード生成のサポート

### Supabase

Supabaseデータベースとの統合。

**設定:**

```json
{
  "mcpServers": {
    "supabase": {
      "type": "stdio",
      "command": "npx",
      "args": ["@supabase/mcp@latest"],
      "env": {
        "SUPABASE_URL": "${SUPABASE_URL}",
        "SUPABASE_KEY": "${SUPABASE_KEY}"
      }
    }
  }
}
```

**必要な環境変数:**

- `SUPABASE_URL`: Supabaseプロジェクト URL
- `SUPABASE_KEY`: Supabase Anon/Service Role キー

## 完全な設定例

```json
{
  "mcpServers": {
    "playwright": {
      "type": "stdio",
      "command": "npx",
      "args": ["--yes", "@playwright/mcp@0.0.88"],
      "env": {}
    },
    "github": {
      "type": "stdio",
      "command": "bash",
      "args": [
        "-c",
        "TOKEN=\"${GITHUB_PERSONAL_ACCESS_TOKEN:-${GITHUB_TOKEN:-$(gh auth token 2>/dev/null)}}\"; [ -n \"$TOKEN\" ] || { echo 'GitHub MCP: missing token' >&2; exit 1; }; export GITHUB_PERSONAL_ACCESS_TOKEN=\"$TOKEN\"; exec npx --yes @modelcontextprotocol/server-github@2025.4.8"
      ]
    },
    "figma": {
      "type": "http",
      "url": "https://mcp.figma.com/mcp",
      "headers": {}
    }
  }
}
```

## 環境変数の設定

`.mcp.json`で`${ENV_VAR}`形式を使用すると、環境変数が自動的に展開されます。

環境変数は以下の方法で設定できます：

1. **シェルで直接設定**

   ```bash
   export SUPABASE_URL="https://xxx.supabase.co"
   ```

2. **1Passwordなどのシークレット管理ツール**

   ```bash
   export SUPABASE_KEY=$(op read "op://vault/supabase/api-key")
   ```

3. **direnvを使用**
   ```bash
   # .envrc
   export SUPABASE_URL="https://xxx.supabase.co"
   ```

## トラブルシューティング

### MCPサーバーが認識されない

1. `.mcp.json` がプロジェクトルートにあるか確認
2. JSON構文が正しいか確認（`jq . .mcp.json`）
3. Claude Codeを再起動

### 認証エラー

1. 環境変数が正しく設定されているか確認
2. APIキーの有効期限を確認
3. 必要な権限があるか確認

### タイムアウトエラー

1. ネットワーク接続を確認
2. `type: "http"` のサーバーはプロキシ設定を確認
3. タイムアウト設定を調整（可能な場合）
