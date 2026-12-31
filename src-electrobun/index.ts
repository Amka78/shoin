import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs"
import { join, normalize, sep } from "node:path"
import { BrowserView, BrowserWindow, Updater, Utils } from "electrobun/bun"
import { DEFAULT_LOG_SINK_PORT, startLogSink } from "../scripts/logSink"
import { AppWindowFocusCoordinator } from "./appWindowFocus"
import {
  CALIBRE_PROXY_PREFIX,
  buildCorsHeaders,
  proxyCalibreRequest,
  resolveCalibreTarget,
} from "./calibreProxy"
import { type MihirakiEditRequest, MihirakiJob, type MihirakiJobState } from "./mihiraki"
import type { AppRPCType } from "./shared/rpcTypes"
import {
  DEFAULT_WINDOW_HEIGHT,
  DEFAULT_WINDOW_WIDTH,
  type WindowSize,
  createWindowStateWriter,
  isUsableWindowSize,
  parseWindowSize,
} from "./windowState"

const bundledWebRoot = join(import.meta.dir, "..", "views", "app")

// Bun.serve の既定ボディ上限は 128MB で、それを超える書籍（大きめの CBZ/PDF）の
// アップロードは 413 やストリーム途中の接続断になり「cannot-connect」に見える。
// 大型書籍のアップロードを受けられるよう上限を 1GiB に引き上げる。
const MAX_PROXY_UPLOAD_BYTES = 1024 * 1024 * 1024

// dist/index.html は /_expo/... の絶対パスを参照するため views:// では解決できない。
// 同梱した Web バンドルを 127.0.0.1 で配信し、同じサーバーで Calibre プロキシも提供する。
function startLocalServer(): { origin: string; appUrl: string } {
  const indexPath = join(bundledWebRoot, "index.html")
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    maxRequestBodySize: MAX_PROXY_UPLOAD_BYTES,
    async fetch(request) {
      const target = resolveCalibreTarget(request.url)
      if (target) {
        return proxyCalibreRequest(request, target)
      }

      const { pathname } = new URL(request.url)
      if (pathname.startsWith(CALIBRE_PROXY_PREFIX)) {
        return new Response("Not a Calibre proxy request", {
          status: 404,
          headers: buildCorsHeaders(request),
        })
      }

      const filePath = normalize(join(bundledWebRoot, decodeURIComponent(pathname)))
      if (
        filePath.startsWith(bundledWebRoot + sep) &&
        existsSync(filePath) &&
        statSync(filePath).isFile()
      ) {
        return new Response(Bun.file(filePath))
      }
      return new Response(Bun.file(indexPath))
    },
  })

  const origin = `http://127.0.0.1:${server.port}`
  return { origin, appUrl: `${origin}/` }
}

const localServer = startLocalServer()

// ELECTROBUN_WEB_URL は開発時のみ設定する（bun run desktop）。未設定なら同梱バンドルを配信する。
const devServerUrl = process.env.ELECTROBUN_WEB_URL

// 開発時はブラウザ側のログを logs/electrobun.ndjson に落とす。
// ポートが埋まっている（dev:web が起動済みなど）場合は既存の受け口に相乗りする。
const logSinkUrl = devServerUrl
  ? (() => {
      try {
        return startLogSink({ echo: true }).url
      } catch {
        return `http://127.0.0.1:${DEFAULT_LOG_SINK_PORT}`
      }
    })()
  : ""

// Electrobun 2.0.5 の Linux では preload に views:// URL を渡しても実行されないため、
// ビルド済みの preload バンドルを読み込んでインライン JavaScript として渡す。
// プロキシのポートは起動ごとに変わるので、preload の先頭で注入する。
// ウィンドウ ID は別ウィンドウ（viewer）を「戻る」で閉じる際の RPC の宛先特定に使う。
function buildPreloadScript(windowId: string): string {
  return `window.__ELECTROBUN_PROXY_ORIGIN = ${JSON.stringify(localServer.origin)};
window.__LOG_SINK_URL = ${JSON.stringify(logSinkUrl)};
window.__ELECTROBUN_WINDOW_ID = ${JSON.stringify(windowId)};
${readFileSync(join(import.meta.dir, "..", "views", "preload", "index.js"), "utf8")}`
}

// WebView の localStorage はランダムポート由来の origin 単位なので起動をまたいで
// 共有できない。アプリ状態（接続設定・選択ライブラリ・ナビゲーションなど）は
// ユーザーデータ領域のファイルにキー単位で保存する。
const storageRoot = join(Utils.paths.appData, "com.electrobun.shoin", "storage")
mkdirSync(storageRoot, { recursive: true })

function storageFilePath(key: string): string {
  const safeKey = key.replace(/[^a-zA-Z0-9._-]/g, "_")
  return join(storageRoot, `${safeKey}.json`)
}

async function storageRead(key: string): Promise<string | null> {
  const filePath = storageFilePath(key)
  try {
    if (!existsSync(filePath)) return null
    return readFileSync(filePath, "utf8")
  } catch (error) {
    console.error("[electrobun] storage read failed", key, error)
    return null
  }
}

async function storageWrite(key: string, value: string): Promise<void> {
  try {
    await Bun.write(storageFilePath(key), value)
  } catch (error) {
    // 状態保存の失敗は致命的ではないが、次回起動時に設定が再開されなくなる
    // ため握りつぶさずログへ残す。
    console.error("[electrobun] storage write failed", key, error)
  }
}

// ── メインウィンドウの大きさ ────────────────────────────────────────────────
// 起動をまたいで同じ大きさで開けるよう、resize の結果を保存する。
const windowStatePath = join(Utils.paths.appData, "com.electrobun.shoin", "window-state.json")

function readSavedWindowSize(): WindowSize | null {
  try {
    if (!existsSync(windowStatePath)) return null
    return parseWindowSize(readFileSync(windowStatePath, "utf8"))
  } catch (error) {
    console.error("[electrobun] window state read failed", error)
    return null
  }
}

const windowState = createWindowStateWriter((raw) => {
  void Bun.write(windowStatePath, raw).catch((error) => {
    console.error("[electrobun] window state write failed", error)
  })
})

// 作業ルートは書院のユーザーデータ領域の下。書き戻し成功・キャンセル時に削除する。
const mihirakiWorkRoot = join(Utils.paths.appData, "com.electrobun.shoin", "mihiraki-work")
mkdirSync(mihirakiWorkRoot, { recursive: true })

const mihirakiJobs = new Map<string, MihirakiJob>()
let mihirakiJobSeq = 0

// 別ウィンドウ（viewer）の管理。「戻る」ボタンからの close RPC の宛先特定に使う。
const viewerWindows = new Map<string, BrowserWindow>()
let viewerWindowSeq = 0

// ダイアログの子ウィンドウの管理。開いた側（親）は dialogPollResult で完了を
// ポーリングするため、closed 後も result が確定するまでエントリを保持する。
type DialogWindowEntry = {
  win: BrowserWindow
  dialogType: string
  params: Record<string, unknown>
  result?: Record<string, unknown>
  /** ウィンドウが閉じられた（閉じた後は再表示しない） */
  closed: boolean
  /** アプリ非アクティブ時にこちらで隠した（親がアクティブに戻ったら再表示する） */
  hiddenByApp: boolean
}
const dialogWindows = new Map<string, DialogWindowEntry>()
let dialogWindowSeq = 0

// 親ウィンドウの状態（非アクティブ・最小化・非表示）に子ダイアログを追従させる。
// メインウィンドウ生成後に初期化する（RPC ハンドラはそれ以降にしか呼ばれない）。
let focusCoordinator: AppWindowFocusCoordinator | null = null

function mihirakiJobId(): string {
  mihirakiJobSeq += 1
  return `${Date.now()}-${mihirakiJobSeq}`
}

function mihirakiState(jobId: string): MihirakiJobState | null {
  return mihirakiJobs.get(jobId)?.getState() ?? null
}

/**
 * RPC リクエストを MihirakiJob.run 用の引数へ変換する（AppRPCType の params 依存）。
 */
function toMihirakiRequest(p: {
  baseUrl: string
  username: string
  password: string
  libraryId: string
  bookId: number
  format: string
  bookTitle: string
  mihirakiPath: string
}): MihirakiEditRequest {
  return {
    baseUrl: p.baseUrl,
    username: p.username,
    password: p.password,
    libraryId: p.libraryId,
    bookId: p.bookId,
    format: p.format,
    bookTitle: p.bookTitle,
    mihirakiPath: p.mihirakiPath,
  }
}

const rpc = BrowserView.defineRPC<AppRPCType>({
  maxRequestTime: 10000,
  handlers: {
    requests: {
      showNativeConfirm: async ({ title, message, okLabel, cancelLabel }) => {
        const { response } = await Utils.showMessageBox({
          type: "question",
          title,
          message,
          detail: message,
          buttons: [okLabel, cancelLabel],
          defaultId: 0,
          cancelId: 1,
        })
        return response === 0
      },
      showNativeError: async ({ title, message }) => {
        await Utils.showMessageBox({
          type: "error",
          title,
          message,
          buttons: ["OK"],
        })
      },
      storageGet: async ({ key }) => {
        return { value: await storageRead(key) }
      },
      storageSet: async ({ key, value }) => {
        await storageWrite(key, value)
      },
      storageRemove: async ({ key }) => {
        try {
          rmSync(storageFilePath(key), { force: true })
        } catch (error) {
          console.error("[electrobun] storage remove failed", key, error)
        }
      },
      storageClear: async () => {
        try {
          rmSync(storageRoot, { recursive: true, force: true })
          mkdirSync(storageRoot, { recursive: true })
        } catch (error) {
          console.error("[electrobun] storage clear failed", error)
        }
      },
      // ── Mihiraki 連携 ──────────────────────────────────────────────────
      mihirakiEditStart: async (params) => {
        const jobId = mihirakiJobId()
        const job = new MihirakiJob(jobId, mihirakiWorkRoot)
        mihirakiJobs.set(jobId, job)
        // バックグラウンドで実行（RPC は即返る。進行状況は mihirakiEditStatus でポーリング）
        void job
          .run(toMihirakiRequest(params))
          .catch((error) => console.error("[electrobun] mihiraki job crashed", error))
        return { jobId }
      },
      mihirakiEditStatus: async (params) => {
        const state = mihirakiState(params.jobId)
        if (!state) return { status: "error", error: "ジョブが見つかりません" }
        return state
      },
      mihirakiEditWriteBack: async (params) => {
        const job = mihirakiJobs.get(params.jobId)
        if (!job) return { error: "ジョブが見つかりません" }
        // ジョブが保持する元リクエストの認証・本情報で書き戻す（fire-and-forget・
        // 進行状況は mihirakiEditStatus でポーリング）
        void job
          .writeBack()
          .catch((error) => console.error("[electrobun] mihiraki write-back crashed", error))
        return {}
      },
      mihirakiEditCancel: async (params) => {
        const job = mihirakiJobs.get(params.jobId)
        if (job) {
          job.kill()
          mihirakiJobs.delete(params.jobId)
        }
      },
      // 別ウィンドウでの閲覧。ライブラリの本メニューから呼ばれ、既存の
      // URL deep-link 付きで 2 枚目の BrowserWindow を生成する。
      openViewerWindow: async ({ libraryId, bookId, format, bookTitle }) => {
        try {
          const id = `viewer-${++viewerWindowSeq}`
          const baseUrl = devServerUrl ?? localServer.appUrl
          const route = format === "PDF" ? "PDFViewer" : "Viewer"
          const url =
            `${baseUrl}?viewerTab=${route}` +
            `&viewerBookId=${encodeURIComponent(String(bookId))}` +
            `&viewerLibraryId=${encodeURIComponent(libraryId)}` +
            `&viewerFormat=${encodeURIComponent(format)}`

          const viewerWindow = new BrowserWindow({
            title: bookTitle ? `Shoin - ${bookTitle}` : "Shoin",
            frame: {
              width: 1200,
              height: 800,
            },
            url,
            preload: buildPreloadScript(id),
            rpc,
          })
          viewerWindows.set(id, viewerWindow)
          // アプリ内の別ウィンドウがフォーカスされている間は「アプリはアクティブ」と
          // みなせるよう、フォーカス追跡に加える（ダイアログの誤隠しを防ぐ）。
          focusCoordinator?.track(viewerWindow)
          viewerWindow.on("close", () => {
            viewerWindows.delete(id)
          })
          return { ok: true }
        } catch (error) {
          console.error("[electrobun] openViewerWindow failed", error)
          return { ok: false }
        }
      },
      closeViewerWindow: async ({ windowId }) => {
        const viewerWindow = viewerWindows.get(windowId)
        if (viewerWindow) {
          viewerWindows.delete(windowId)
          viewerWindow.close()
        }
      },
      // ── ダイアログの子ウィンドウ表示 ──────────────────────────────────
      // ライブラリ行の「編集」等から 2 枚目の BrowserWindow を生成する。
      // ウィンドウ側は ?dialog=...&windowId=... の deep-link で DialogWindowRoot を
      // 起動し、dialogGetParams で引数を受け取ってモーダルを直接描画する。
      openDialogWindow: async ({ dialogType, params, width, height }) => {
        try {
          const id = `dialog-${++dialogWindowSeq}`
          const baseUrl = devServerUrl ?? localServer.appUrl
          const url =
            `${baseUrl}?dialog=${encodeURIComponent(dialogType)}` +
            `&windowId=${encodeURIComponent(id)}`
          const bookTitle = typeof params.bookTitle === "string" ? params.bookTitle : ""

          const dialogWindow = new BrowserWindow({
            title: bookTitle ? `Shoin - ${bookTitle}` : "Shoin",
            // サイズ未指定（編集など）は従来の 960x680。本詳細は内容サイズを指定してくる。
            frame: {
              width: width ?? 960,
              height: height ?? 680,
            },
            // モーダルなので最小化させない（最小化されると親側の scrim だけが残る）
            styleMask: { Miniaturizable: false },
            url,
            preload: buildPreloadScript(id),
            rpc,
          })
          const entry: DialogWindowEntry = {
            win: dialogWindow,
            dialogType,
            params,
            closed: false,
            hiddenByApp: false,
          }
          dialogWindows.set(id, entry)
          // ダイアログは最前面で表示し、親は scrim で操作を遮断する（モーダル性のエミュレーション）
          dialogWindow.setAlwaysOnTop(true)
          // 親が非アクティブ・最小化・非表示になったら隠し、戻ったら再表示する
          focusCoordinator?.track(dialogWindow)
          dialogWindow.on("close", () => {
            entry.closed = true
            if (entry.result === undefined) {
              // dialogComplete を経ずに閉じられた（✕ボタン等）。親側のポーリングに伝える。
              entry.result = { closedByUser: true }
            }
          })
          return { ok: true, dialogId: id }
        } catch (error) {
          console.error("[electrobun] openDialogWindow failed", error)
          return { ok: false }
        }
      },
      // ダイアログウィンドウの完了状態のポーリング。done を返した時点で破棄する。
      dialogPollResult: async ({ dialogId }) => {
        const entry = dialogWindows.get(dialogId)
        if (!entry) {
          return { status: "done", result: { closedByUser: true } }
        }
        if (entry.result !== undefined) {
          dialogWindows.delete(dialogId)
          return { status: "done", result: entry.result }
        }
        return { status: "open" }
      },
      // ダイアログウィンドウ自身が起動後に自分のパラメータを取得する。
      dialogGetParams: async ({ windowId }) => {
        const entry = dialogWindows.get(windowId)
        return { params: entry?.params ?? null }
      },
      // ダイアログウィンドウ自身が保存・キャンセル完了時に呼ぶ。result を登録して閉じる。
      dialogComplete: async ({ windowId, result = {} }) => {
        const entry = dialogWindows.get(windowId)
        if (!entry) return
        entry.result = result
        entry.win.close()
      },
    },
    messages: {},
  },
})

const savedWindowSize = readSavedWindowSize()

const mainWindow = new BrowserWindow({
  title: "Shoin",
  frame: savedWindowSize ?? {
    width: DEFAULT_WINDOW_WIDTH,
    height: DEFAULT_WINDOW_HEIGHT,
  },
  url: devServerUrl ?? localServer.appUrl,
  preload: buildPreloadScript("main"),
  rpc,
})

function isMaximizedOrFullScreen(): boolean {
  try {
    return mainWindow.isMaximized() || mainWindow.isFullScreen()
  } catch {
    return false
  }
}

function rememberMainWindowSize(size: WindowSize): void {
  // 起動直後の resize は 0x0 を報告することがあるため、実サイズのみ扱う
  if (!isUsableWindowSize(size)) return
  // 最大化・全画面時のサイズを通常サイズとして保存すると、次回起動が
  // 「画面いっぱいの通常ウィンドウ」になってしまうため保存しない。
  if (isMaximizedOrFullScreen()) return
  windowState.remember(size)
}

mainWindow.on("resize", (event) => {
  rememberMainWindowSize((event as { data: WindowSize }).data)
})

// 親ウィンドウが閉じられたら子ウィンドウも閉じる（子が残ると
// exitOnLastWindowClosed まで終了できず、孤児ウィンドウが残る）。
mainWindow.on("close", () => {
  // ドラッグ直後に終了しても最後の大きさが残るよう、保留分を書き切る
  try {
    const { width, height } = mainWindow.getFrame()
    rememberMainWindowSize({ width, height })
  } catch (error) {
    console.error("[electrobun] window size capture failed", error)
  }
  windowState.flush()
  for (const entry of dialogWindows.values()) {
    if (!entry.closed) entry.win.close()
  }
  for (const viewerWindow of viewerWindows.values()) {
    viewerWindow.close()
  }
})

// 子ダイアログを親ウィンドウの非アクティブ・最小化・非表示に追従させる。
focusCoordinator = new AppWindowFocusCoordinator(mainWindow, () => dialogWindows.values())

async function checkForUpdates(): Promise<void> {
  try {
    const localInfo = await Updater.getLocalInfo()
    if (devServerUrl || !localInfo.baseUrl || localInfo.channel === "dev") {
      return
    }

    const update = await Updater.checkForUpdate()
    if (!update.updateAvailable) return

    const { response } = await Utils.showMessageBox({
      type: "question",
      title: "アップデートがあります",
      message: `新しいバージョン ${update.version} を利用できます。`,
      detail: "今すぐ更新して再起動しますか？",
      buttons: ["更新する", "後で"],
      defaultId: 0,
      cancelId: 1,
    })
    if (response !== 0) return

    await Updater.downloadUpdate()
    await Updater.applyUpdate()
  } catch (error) {
    console.error("Update check failed", error)
  }
}

void checkForUpdates()
