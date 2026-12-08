# Web 版の開発（CORS プロキシ）

Web 版をブラウザで開発していると、Calibre へのリクエストが別オリジンになり CORS で失敗する。デスクトップ版と同じ `/__calibre/<エンコードした接続先>/...` プロキシをローカルに立てることで回避できる。

## 起動

```bash
bun run dev:web
```

これだけで Calibre プロキシと Expo Web（Metro）が同時に起動する。ブラウザで `http://localhost:8081` を開く。

- プロキシは既定で `127.0.0.1:8082` を使う。使用中なら自動で空きポートに切り替わり、そのポートが Metro に渡される。
- ポートを固定したい場合は `CALIBRE_PROXY_PORT=8083 bun run dev:web`。
- ログレベルを上げる場合は `bun run dev:web --debug`、計測ログを有効にする場合は `bun run dev:web --perf`（`--perf=all` でモード指定）。フラグ以外の引数は `expo start` へ渡る。
- Ctrl+C で Metro とプロキシの両方が終了する。
- `EXPO_PUBLIC_*` は Metro の起動時にバンドルへ埋め込まれる。値は `dev:web` が自動設定するため、通常は意識しなくてよい。
- Web リリース（Docker）では、nginx が `index.html` に注入する `window.__CALIBRE_WEB_PROXY__` を見て同じ `/__calibre/` 経由になる（`DOCKER_DEPLOY.md` 参照）。`EXPO_PUBLIC_CALIBRE_PROXY_ORIGIN` は production ビルドでも有効。

### 別々に起動する場合

ターミナル1:

```bash
bun run dev:proxy
```

ターミナル2（表示されたポートに合わせる）:

```bash
EXPO_PUBLIC_CALIBRE_PROXY_ORIGIN=http://127.0.0.1:8082 bun run web:metro
```

## 仕組み

- `scripts/calibreProxyDevServer.ts` が `src-electrobun/calibreProxy.ts` の `resolveCalibreTarget` / `proxyCalibreRequest` をそのまま使う。
- 401 の認証チャレンジは `X-Calibre-WWW-Authenticate` として expose する（同一オリジンの WebView が自前の認証ダイアログを出さないよう、標準の `WWW-Authenticate` は載せ替える）。`Authorization`・Range・POST ボディを転送するため、Digest 認証もそのまま動く。
- `settingStore.api.baseUrl` には元の URL を保存したまま、リクエスト時だけプロキシ URL を使う（`app/utils/calibreProxy.ts`）。
- 相対 URL・同一オリジンの絶対 URL・OPDS の href は `api.toRequestUrl()` でプロキシ URL に変換する。`fetchWithAuth` / `downloadFileWithAuth` / `loadOPDS` と、OPDS のアイコン・サムネイルもこれを通す。
- FormData のアップロードでは apisauce の既定 `Content-Type: application/json` を外し、ブラウザに boundary 付きの `multipart/form-data` を設定させる。
- サムネイル・本文画像・PDF も同じプロキシ経由になる（`getCalibreRequestBase`）。

## 別ホストのプロキシを使う静的ビルド

Docker の `window.__CALIBRE_WEB_PROXY__` を使わず、静的ホスティングと別ホストのプロキシを組み合わせる場合は、ビルド時にプロキシのオリジンを埋め込む。`EXPO_PUBLIC_*` は production ビルドでも有効。

```bash
EXPO_PUBLIC_CALIBRE_PROXY_ORIGIN=https://proxy.example.com bun run build:web
```

同じオリジンにプロキシを置く場合は、Docker と同様に `window.__CALIBRE_WEB_PROXY__=true` を `index.html` に注入する。

## 注意

- 開発専用。`127.0.0.1` にのみバインドする。
- 任意の URL を上流へ転送するため、このプロセスを外部公開しない。

## トラブルシューティング: アップロードが失敗する

### 「CORS request did not succeed（ステータス null）」と出る

ブラウザの fetch が HTTP 応答を 1 つも受け取れなかった状態。プロキシ（または上流 Calibre）に到達していない可能性と、**開いているタブが古いバンドル**の可能性がある。

まず経路を確認する（401 チャレンジと 204 preflight が返れば代理・CORS は正常）:

```bash
# プロキシ経由の GET（401 = Calibre 生存・Digest 認証要求）
curl -sS -o /dev/null -w "%{http_code}\n" \
  "http://127.0.0.1:8082/__calibre/http%3A%2F%2F192.168.1.11%3A8081/interface-data/init"

# preflight（204 = CORS ヘッダー正常）
curl -sS -o /dev/null -w "%{http_code}\n" -X OPTIONS \
  -H "Origin: http://localhost:8081" -H "Access-Control-Request-Method: POST" \
  "http://127.0.0.1:8082/__calibre/http%3A%2F%2F192.168.1.11%3A8081/cdb/add-book/0/n/x.cbz/config"
```

どちらも正常なのにエラーが続く場合は**タブのハードリロード（Ctrl+Shift+R）**が先。dev:web を再起動するとプロキシのポートが変わり得る（8082 が埋まっていると空きポートへフォールバックし、そのポートがバンドルへ焼き込まれる）。再起動前に開いていたタブは古いポートを指したままで、死んだポートへ POST を続ける。

### 「file:/// を読み込み…禁止」のセキュリティエラーが出る

`http://` のページが `file:///` を fetch したり img の src に指定したりすると出る。**現行バンドルの web アップロードでは発生しない**（expo-document-picker の web 実装は File オブジェクトと blob: URI を返す）。表示される場合は古いバンドルが動作している証拠なので、上と同じくハードリロードで解消する。

### 「ws://localhost:9090 に接続できません」が出る

Reactotron（開発用デバッガー）が起動していないだけの無害なエラー。reactotron-app を起動するか、無視してよい。

### アップロードが何も表示されず失敗する（2026-12-01 修正済み）

以前はネットワーク断などの fetch 例外が未捕捉のまま unhandledrejection になり、UI に何も出なかった。2026-12-01 の修正で:

- `api.uploadFile` が fetch 例外を `{ kind: "cannot-connect" }` に変換し、必ず結果を返す（3 経路の POST は `postUploadForm` に集約）
- `onUploadFile` が失敗時に ErrorModal を出し、エラー内容を本文に表示する（try/catch は React Compiler の対象を避けるためモジュール関数 `uploadSelectedFile` に置く）

失敗時はモーダルの文面（例: `Failed to upload 009.cbz: NetworkError when attempting to fetch resource.`）と発生時刻を控え、同時刻帯の tag-browser API（UNKNOWN_ERROR）やサムネイルの Image load error の有無と照合すると、通信断の巻き添えかどうかが分かる。