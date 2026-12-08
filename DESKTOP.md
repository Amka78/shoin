# デスクトップ版（Electrobun）開発ガイド

`bun run desktop` で Electrobun のデスクトップシェルを起動する。開発中は Expo の **Web バンドル**（`http://localhost:8081`）を WebView で表示するため、Metro を別ターミナルで起動しておく（`desktop` スクリプトが `ELECTROBUN_WEB_URL` を設定する）。配布ビルドでは `dist/` を同梱し、Bun 側のローカル HTTP サーバーで配信する。

```sh
# ターミナル1: Web バンドル（Metro）
bun run web:metro

# ターミナル2: デスクトップシェル
bun run desktop
```

Windows などで `VAR=value command` 形式が使えないシェルから実行する場合は、`ELECTROBUN_WEB_URL=http://localhost:8081` を環境変数として自分で設定してから `electrobun dev` を起動する（未設定だと同梱 Web バンドルを配信しようとする）。

## WSL 実行 + Windows デバッグ（desktop:wsl2win）

Electrobun のウィンドウは WSLg で動かすより Windows ネイティブで動かす方が確実なため、**dev サーバー分離**構成を取る。WSL 側で Metro（Expo Web）を起動し、Windows 側には ElectroBun ラッパーだけの最小 shim（`src-electrobun/` のミラー + `electrobun.config.ts` + `package.json`）を置いて、その shim が `http://localhost:8081`（WSL2 の localhost 転送で到達）を読み込む。アプリ本体のソースは同期せず、React 側の変更は WSL の HMR で即反映される。実装は `scripts/wsl2win.sh`（owl-of-athena の wsl2win を移植・拡張）。

```sh
# 初回: Windows 側へ shim を生成し bun install する（shim 先パスを .wsl2win.json に保存）
bun run desktop:wsl2win:setup "C:\dev\shoin-win"

# 以降の起動: WSL で Metro を起動（既存があれば再利用）→ Windows で electrobun dev を起動
bun run desktop:wsl2win

# shim だけ再同期（package.json の electrbun バージョンや src-electrobun を更新したとき）
bun run desktop:wsl2win:sync
```

前提と注意:

- **Windows 側に bun が必要**（PowerShell で `winget install Oven-sh.Bun`）。初回 install で electrobun の CLI / Hutch コアバイナリをダウンロードする。winget は `%USERPROFILE%\.bun\bin` に導入するが、稼働中の WSL は古い Windows PATH を継承しているため、`scripts/wsl2win.sh` は Windows コマンドの PATH 先頭にこのディレクトリを自動追加する（導入後に WSL 再起動は不要）。
- shim 先は `/mnt/c/...`（WSL 形式）か `"C:\..."`（Windows 形式、引用符かスラッシュ区切りで指定。バックスラッシュはシェルに解釈される）。保存済みパスは `.wsl2win.json`（gitignore 済み）。
- ポートを変える場合は `SHOIN_DEV_PORT=8090 bun run desktop:wsl2win` で Metro と `ELECTROBUN_WEB_URL` を揃える。
- `cmd.exe` は UNC をカレントディレクトリにできないため、`scripts/wsl2win.sh` は shim を cwd にしたサブシェルから Windows コマンドを起動する（手動で `\\wsl.localhost` 経由のバッチを叩かない）。
- Dev 実行中は `ELECTROBUN_WEB_URL` が設定されるため、アップデートチェックと同梱バンドル配信はスキップされる。Calibre へは Windows 側のメインプロセスが立てる `127.0.0.1:<ランダムポート>` のプロキシ経由で届く（Calibre サーバーへ LAN 到達できる必要がある）。

## Linux / WSL の前提パッケージ

WebKitGTK 4.1 と AppIndicator の実行時ライブラリが必要。未導入だと `libNativeWrapper.so` のロード時に `libwebkit2gtk-4.1.so.0: cannot open shared object file` で落ちる。

```sh
sudo apt update
sudo apt install -y libwebkit2gtk-4.1-0 libayatana-appindicator3-1
```

不足ライブラリは次で確認できる（`libasar.so` は同梱済みのため not found でも無害）。

```sh
ldd build/dev-linux-x64/shoin-dev/bin/libNativeWrapper.so | grep 'not found'
```

## WSLg での GLX エラー

WSLg（XWayland）では GTK の GLX 初期化に失敗し、起動時に `X11 Error: GLXBadWindow (code 170)` が出る。`desktop` スクリプトで `WEBKIT_DISABLE_COMPOSITING_MODE=1` を設定して回避している。次の `libEGL warning: DRI3 error` はソフトウェア合成では正常で、動作に影響しない。

```
libEGL warning: DRI3 error: Could not get DRI3 device
```

## バンドル構成（Electrobun 2.x / Hutch）

Electrobun 2.x のビルドは Hutch が担当する。初回実行時に版に対応した Hutch をダウンロードし、SDK を `.hutch/devkit/` に展開する（`.hutch/` と `.cottontail-tmp/` は gitignore 済み）。`package.json` の `electrobun` は `2.0.5` に固定している。

- `electrobun.config.ts` の `build.mainProcess: "bun"` は 2.x では必須。
- メインプロセスのエントリは `Resources/app/bun/index.js`、各 view は **`views/<view-name>/index.js`** に出力される（2.x は entrypoint のファイル名に依存しない）。
- ランチャーは `Resources/app/bun/index.js` を固定で読むため、`build.bun.entrypoint` は `src-electrobun/index.ts` のままにする。

## preload（プロキシ origin の注入）

`src-electrobun/preload.ts` が `window.__ELECTROBUN__` を注入する。2.0.5 の Linux では `BrowserWindow` の `preload` に `views://preload/index.js` を渡しても実行されない（インライン JavaScript なら動く）。そのため `src-electrobun/index.ts` でビルド済みの `views/preload/index.js` を読み込み、インライン JavaScript として渡している。プロキシのポートは起動ごとに変わるため、preload の先頭で `window.__ELECTROBUN_PROXY_ORIGIN` も注入する。

```ts
const preloadScript = `window.__ELECTROBUN_PROXY_ORIGIN = ${JSON.stringify(localServer.origin)};
${readFileSync(join(import.meta.dir, "..", "views", "preload", "index.js"), "utf8")}`
```

`window.__ELECTROBUN__` が `true` なら preload は効いている。

**ネイティブダイアログは使わない。** `Utils.showMessageBox` は UI スレッドへ同期ディスパッチする実装で、WebView からの RPC ハンドラ内で呼ぶとダイアログが表示されないまま RPC がタイムアウトする（Windows で実測）。再開確認ダイアログでこれが起きると `viewerReady` が false のままになり、ビューアが黒画面で固まる。ConfirmModal / ErrorModal は `useElectrobunModal` から modalfy の Web モーダルへ流している。preload の `__electrobunShowConfirm` / `__electrobunShowError` は Electrobun 側の修正後に戻すため残している。

## 状態の永続化（localStorage は使わない）

同梱 Web バンドルを配信する Bun サーバーは `port: 0`（ランダム）で起動するため、WebView の origin は起動ごとに変わる。localStorage（AsyncStorage の Web 実装）は origin 単位なので、起動をまたいで接続設定・選択ライブラリ・ナビゲーション状態などを保持できない。

アプリ状態はメインプロセス（Bun）のファイル保存へ切り替えている。`src-electrobun/index.ts` の RPC（`storageGet/Set/Remove/Clear`）が `Utils.paths.appData/com.electrobun.shoin/storage/<key>.json` に保存し、`preload.ts` が `window.__electrobunStorageGet/Set/Remove/Clear` として注入する。`app/utils/storage/storage.ts` は `isElectrobun()` のときだけこのブリッジを使い、それ以外（Android/iOS は AsyncStorage ネイティブ、Web は固定オリジンの localStorage）は従来どおり。保存内容は `root-v1`（接続設定・認証・ライブラリ・読書履歴などの RootStore 全体）と `NAVIGATION_STATE`（最後に開いていた画面）で、起動時に復元される。

## Calibre API のプロキシ（CORS 回避）

Electrobun の WebView はブラウザと同じ CORS 判定を行うため、`http://127.0.0.1:<port>` から Calibre へ直接アクセスすると CORS で失敗する（Android はネイティブ通信なので発生しない）。Electrobun の API には CORS を無効化する設定が無いため、同梱 Web バンドルを配信している Bun サーバーがリバースプロキシになる。

- プロキシのパスは `/__calibre/<encodeURIComponent(CalibreのベースURL)>/...`。`src-electrobun/calibreProxy.ts` が上流 URL に解決し、`Authorization`・Range・POST ボディをそのまま流す。
- `api.setUrl()` は Electrobun のときだけ axios の baseURL をプロキシに差し替える。`settingStore.api.baseUrl` にはユーザーが入力した元 URL をそのまま保存するので、ConnectScreen の表示・再接続・OPDS は従来どおり。
- Digest 認証の `uri` は上流のパスでなければ通らないため、`api.ts` は元 URL を保持し、プロキシ URL を上流に戻してから計算する。ベース URL にパス（例: `http://host/calibre`）がある場合は、そのパスも含めて連結する。
- 上流の `401 + WWW-Authenticate` はそのまま返さず、`X-Calibre-WWW-Authenticate` に載せ替える。同一オリジンの WebView2 / WebKitGTK は `WWW-Authenticate` を見ると自前の認証ダイアログを開き、アプリの `LoginModal` や Digest ネゴシエーションに 401 が届かなくなるため。`api.ts` は両方のヘッダーを読む。
- 開発時は Metro（`localhost:8081`）からプロキシへクロスオリジンになるため、プロキシは CORS ヘッダーと `OPTIONS` を処理し、`X-Calibre-WWW-Authenticate`（互換のため `WWW-Authenticate` も）を expose する。
- 制約: 自己署名 HTTPS の Calibre は Bun の `fetch` が証明書エラーで止まる。ブラウザのように警告を承認して続行することはできない。

動作確認は、アプリ起動中に待受ポートを調べて直接叩ける。

```bash
# http://calibre.local:8080 をエンコードした例
curl "http://127.0.0.1:<proxy-port>/__calibre/http%3A%2F%2Fcalibre.local%3A8080/interface-data/init"
```

## 配布ビルドと OTA（canary のみ）

Electrobun は **自動更新（Updater）を内蔵**している。このリポジトリでは **canary チャンネルだけ**を配信する（stable は未運用）。

### 成果物

`bun run desktop:build`（`bun run build:web` + `electrobun build --env=canary`）で `artifacts/` に次が出る。`artifacts/` は gitignore 済み。

- `canary-<os>-<arch>-update.json` … 更新マニフェスト（チャンネル / ハッシュ / tar 名）
- `canary-<os>-<arch>-shoin-canary.tar.zst` … 更新本体
- `canary-<os>-<arch>-<hash>.patch` … 前版との差分（前回リリースがある場合）
- `*-Setup.*` … インストーラ

### 配信先

GitHub Releases の**固定タグ** `desktop-canary`（prerelease）に、インストーラと更新ファイルを同居させ、`gh release upload --clobber` で上書きする。`electrobun.config.ts` の `release.baseUrl` は次で固定。

```
https://github.com/Amka78/shoin/releases/download/desktop-canary
```

アプリはトークン無しでここを取得するため、**リポジトリが public であること**が前提。

### CI

- `.github/workflows/desktop-canary.yml`（手動）: `desktop-build.yml` を呼び、macOS arm64 / macOS x64 / Windows x64 / Linux x64 をビルドして**インストーラ込み**で `desktop-canary` にアップロードする。
- `.github/workflows/desktop-ota.yml`（`v*` タグ push）: 同じビルドを行い、**OTA 用ファイル（update.json / tar.zst / patch）だけ**を `desktop-canary` に上書きする。バージョンは `bun run version` で3ファイル（`package.json` / `app.config.ts` / `electrobun.config.ts`）に同期される。

Electrobun はクロスコンパイルできないため、各 OS のネイティブランナーでビルドする（`macos-14` = arm64、`macos-15-intel` = x64）。

### 署名

現状は**未署名**。macOS は Gatekeeper の警告が出るので右クリック→「開く」、Windows は SmartScreen の警告を許可して起動する。証明書を用意できたら `electrobun.config.ts` の macOS 設定で `codesign` / `notarize` を有効化する。

### 動作

アプリ起動時に `Updater.checkForUpdate()` を実行し、更新があればネイティブダイアログで確認 → `downloadUpdate()` → `applyUpdate()`（再起動）。通信失敗や更新失敗はログのみで起動は継続する。開発実行（`ELECTROBUN_WEB_URL` あり）と `dev` チャンネルではチェックしない。

## よくある症状

| 症状 | 原因 |
| --- | --- |
| `libwebkit2gtk-4.1.so.0: cannot open shared object file` | Linux の前提パッケージ不足（上記 apt） |
| `X11 Error: GLXBadWindow` | WSLg の GLX。`WEBKIT_DISABLE_COMPOSITING_MODE=1` で回避（スクリプト設定済み） |
| ログに `GTK EVENT LOOP STARTED` は出るがウィンドウが出ない | `Resources/app/bun/index.js` が生成されていない（Hutch のビルドログを確認） |
| 画面が「問題が発生しました」になる | WebView 内の JS エラー。Metro のログを確認する |
| 401 後にログイン画面が出ない／一瞬だけ出て消える | `react-native-modalfy` の `closeModal()` がアニメーション終了時点の最新モーダルを閉じてしまう競合。`patches/react-native-modalfy+3.7.0.patch` で修正済み（`bun install` の postinstall で適用） |