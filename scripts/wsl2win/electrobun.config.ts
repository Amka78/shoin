import type { ElectrobunConfig } from "electrobun"

// Windows 側デバッグ用の最小 shim 設定。
// 画面は WSL 側の expo dev サーバー（ELECTROBUN_WEB_URL）を読むため dist のコピーは無い。
// メインプロセス（index.ts）が preload バンドル（views/preload/index.js）を読み込むため、
// リポジトリ直下と同じ views.preload のエントリを宣言する。
// 本番ビルドはリポジトリ直下の electrobun.config.ts を使う（CI / WSL）。
const config: ElectrobunConfig = {
  app: {
    name: "shoin",
    identifier: "com.electrobun.shoin",
    version: process.env.ELECTROBUN_APP_VERSION ?? "0.0.0-dev",
  },
  build: {
    mainProcess: "bun",
    bun: {
      entrypoint: "./src-electrobun/index.ts",
    },
    views: {
      preload: {
        entrypoint: "src-electrobun/preload.ts",
      },
    },
    buildFolder: "dist-desktop",
    artifactFolder: "dist-desktop-artifacts",
  },
}

export default config