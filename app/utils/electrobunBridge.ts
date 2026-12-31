/**
 * Electrobun bridge utilities for native OS dialog integration.
 * These functions are available only when running inside Electrobun desktop shell.
 * The preload script (src-electrobun/preload.ts) injects __ELECTROBUN__ and the
 * dialog bridge functions into globalThis before the web app loads.
 */

declare global {
  interface Window {
    __ELECTROBUN__?: boolean
    __ELECTROBUN_PROXY_ORIGIN?: string
    /**
     * メインプロセスが preload で注入するウィンドウ ID。
     * 別ウィンドウ（viewer）が「戻る」で自身を閉じる RPC の宛先特定に使う。
     */
    __ELECTROBUN_WINDOW_ID?: string
    /**
     * Web リリース（Docker）で nginx が index.html に注入するフラグ。
     * 有効な場合、アプリは同一オリジンの /__calibre/ をプロキシとして使う。
     */
    __CALIBRE_WEB_PROXY__?: boolean
    __electrobunShowConfirm?: (
      title: string,
      message: string,
      okLabel: string,
      cancelLabel: string,
    ) => Promise<boolean>
    __electrobunShowError?: (title: string, message: string) => Promise<void>
    /**
     * 起動をまたいだ状態保存（storage.ts から利用）。WebView の localStorage は
     * Electrobun のローカルサーバーのポートが起動ごとに変わるため origin 単位で
     * 引き継がれず、メインプロセスのユーザーデータ領域へファイル保存する。
     */
    __electrobunStorageGet?: (key: string) => Promise<string | null>
    __electrobunStorageSet?: (key: string, value: string) => Promise<void>
    __electrobunStorageRemove?: (key: string) => Promise<void>
    __electrobunStorageClear?: () => Promise<void>
    /**
     * Mihiraki 連携（本の詳細メニュー「Mihiraki で編集」）。メインプロセスが
     * 作業フォルダへ書籍を取得 → mihiraki.exe を起動 → 書き出しを検出し、
     * 確認後に Calibre へ書き戻す。
     */
    __electrobunMihirakiEditStart?: (params: {
      baseUrl: string
      username: string
      password: string
      libraryId: string
      bookId: number
      format: string
      bookTitle: string
      mihirakiPath: string
    }) => Promise<{ jobId: string; error?: string }>
    __electrobunMihirakiEditStatus?: (jobId: string) => Promise<MihirakiEditStatus>
    __electrobunMihirakiEditWriteBack?: (jobId: string) => Promise<{ error?: string }>
    __electrobunMihirakiEditCancel?: (jobId: string) => Promise<void>
    /**
     * ライブラリの本メニュー「別ウィンドウで開く」。メインプロセスが
     * URL deep-link 付きで 2 枚目の BrowserWindow を生成する。
     */
    __electrobunOpenViewerWindow?: (params: {
      libraryId: string
      bookId: number
      format: string
      bookTitle?: string
    }) => Promise<{ ok: boolean }>
    /** 別ウィンドウ自身の「戻る」ボタンから呼び、そのウィンドウを閉じる。 */
    __electrobunCloseViewerWindow?: (windowId: string) => Promise<void>
    /**
     * ダイアログの子ウィンドウ表示。ライブラリ行の「編集」等からモーダルを
     * 2 枚目の BrowserWindow で開く。dialogId を dialogPollResult でポーリングする。
     */
    __electrobunOpenDialogWindow?: (params: {
      dialogType: string
      params: Record<string, unknown>
    }) => Promise<{ ok: boolean; dialogId?: string }>
    /** ダイアログウィンドウの完了状態のポーリング（親ウィンドウ側から呼ぶ）。 */
    __electrobunDialogPollResult?: (dialogId: string) => Promise<{
      status: "open" | "done"
      result?: Record<string, unknown>
    }>
    /** ダイアログウィンドウ自身が起動後に自分のパラメータを取得する。 */
    __electrobunDialogGetParams?: (windowId: string) => Promise<{
      params: Record<string, unknown> | null
    }>
    /** ダイアログウィンドウ自身が保存・キャンセル完了時に result を登録して閉じる。 */
    __electrobunDialogComplete?: (
      windowId: string,
      result?: Record<string, unknown>,
    ) => Promise<void>
  }
}

/** RPC 生レスポンス（error は持つ場合と持たない場合がある） */
export type MihirakiEditStatus = {
  status: "downloading" | "editing" | "exported" | "uploaded" | "error"
  exportName?: string
  exportPath?: string
  error?: string
}

export function isElectrobun(): boolean {
  return typeof window !== "undefined" && window.__ELECTROBUN__ === true
}

export async function showNativeConfirm(
  title: string,
  message: string,
  okLabel = "OK",
  cancelLabel = "Cancel",
): Promise<boolean> {
  if (!isElectrobun() || !window.__electrobunShowConfirm) {
    return false
  }
  return window.__electrobunShowConfirm(title, message, okLabel, cancelLabel)
}

export async function showNativeError(title: string, message: string): Promise<void> {
  if (!isElectrobun() || !window.__electrobunShowError) {
    return
  }
  await window.__electrobunShowError(title, message)
}

/** Reads a persisted value from the Electrobun main process. Returns null if unavailable. */
export async function storageGet(key: string): Promise<string | null> {
  if (!isElectrobun() || !window.__electrobunStorageGet) {
    return null
  }
  return window.__electrobunStorageGet(key)
}

/** Persists a value in the Electrobun main process. */
export async function storageSet(key: string, value: string): Promise<void> {
  if (!isElectrobun() || !window.__electrobunStorageSet) {
    return
  }
  await window.__electrobunStorageSet(key, value)
}

/** Removes a persisted value in the Electrobun main process. */
export async function storageRemove(key: string): Promise<void> {
  if (!isElectrobun() || !window.__electrobunStorageRemove) {
    return
  }
  await window.__electrobunStorageRemove(key)
}

/** Clears all persisted values in the Electrobun main process. */
export async function storageClear(): Promise<void> {
  if (!isElectrobun() || !window.__electrobunStorageClear) {
    return
  }
  await window.__electrobunStorageClear()
}

// ── Mihiraki 連携 ───────────────────────────────────────────────────────────

export type MihirakiEditStartParams = {
  baseUrl: string
  username: string
  password: string
  libraryId: string
  bookId: number
  format: string
  bookTitle: string
  mihirakiPath: string
}

/**
 * Mihiraki 編集ジョブを開始する。返り値の jobId で mihirakiEditStatus をポーリングする。
 * 非 Electrobun（Web / モバイル）では実行されず error を返す。
 */
export async function mihirakiEditStart(
  params: MihirakiEditStartParams,
): Promise<{ jobId?: string; error?: string }> {
  if (!isElectrobun() || !window.__electrobunMihirakiEditStart) {
    return { error: "Mihiraki 連携はデスクトップ版のみです" }
  }
  return window.__electrobunMihirakiEditStart(params)
}

/** Mihiraki 編集ジョブの進行状況（ポーリング）。 */
export async function mihirakiEditStatus(jobId: string): Promise<MihirakiEditStatus> {
  if (!isElectrobun() || !window.__electrobunMihirakiEditStatus) {
    return { status: "error", error: "Mihiraki 連携はデスクトップ版のみです" }
  }
  return window.__electrobunMihirakiEditStatus(jobId)
}

/** 書き出しファイルを Calibre へ書き戻す。 */
export async function mihirakiEditWriteBack(jobId: string): Promise<{ error?: string }> {
  if (!isElectrobun() || !window.__electrobunMihirakiEditWriteBack) {
    return { error: "Mihiraki 連携はデスクトップ版のみです" }
  }
  return window.__electrobunMihirakiEditWriteBack(jobId)
}

/** Mihiraki 編集ジョブをキャンセルする（起動中のプロセス終了 + 作業フォルダ削除）。 */
export async function mihirakiEditCancel(jobId: string): Promise<void> {
  if (!isElectrobun() || !window.__electrobunMihirakiEditCancel) {
    return
  }
  await window.__electrobunMihirakiEditCancel(jobId)
}

// ── 別ウィンドウでの閲覧 ───────────────────────────────────────────────────

export type OpenViewerWindowParams = {
  libraryId: string
  bookId: number
  format: string
  bookTitle?: string
}

/**
 * ライブラリの本メニュー「別ウィンドウで開く」。Electrobun のメインプロセスが
 * URL deep-link 付きの 2 枚目の BrowserWindow を生成する。
 * 非 Electrobun（Web / モバイル）では実行されず false を返す。
 */
export async function openViewerWindow(params: OpenViewerWindowParams): Promise<boolean> {
  if (!isElectrobun() || !window.__electrobunOpenViewerWindow) {
    return false
  }
  const { ok } = await window.__electrobunOpenViewerWindow(params)
  return ok
}

/**
 * 別ウィンドウ自身の「戻る」ボタンから呼び、そのウィンドウを閉じる。
 * 非 Electrobun では何もしない。
 */
export async function closeViewerWindow(windowId: string): Promise<void> {
  if (!isElectrobun() || !window.__electrobunCloseViewerWindow) {
    return
  }
  await window.__electrobunCloseViewerWindow(windowId)
}

/** メインプロセスが注入した現在のウィンドウ ID（無ければ undefined）。 */
export function getElectrobunWindowId(): string | undefined {
  return typeof window !== "undefined" ? window.__ELECTROBUN_WINDOW_ID : undefined
}

// ── ダイアログの子ウィンドウ表示 ───────────────────────────────────────────

export type DialogWindowParams = {
  /** 描画するモーダル名（例: "BookEditModal"） */
  dialogType: string
  /** モーダル側へ渡すパラメータ（JSON シリアライズ可能な値のみ） */
  params: Record<string, unknown>
  /** ウィンドウ幅（未指定はメインプロセスの既定 960） */
  width?: number
  /** ウィンドウ高さ（未指定はメインプロセスの既定 680） */
  height?: number
}

export type DialogResult = Record<string, unknown>

export type DialogPollStatus = {
  status: "open" | "done"
  result?: DialogResult
}

/**
 * ダイアログの子ウィンドウを開く。メインプロセスが URL deep-link 付きの
 * 2 枚目の BrowserWindow を生成し、dialogId を返す。
 * 非 Electrobun（Web / モバイル）では実行されず ok:false を返す。
 */
export async function openDialogWindow(
  params: DialogWindowParams,
): Promise<{ ok: boolean; dialogId?: string }> {
  if (!isElectrobun() || !window.__electrobunOpenDialogWindow) {
    return { ok: false }
  }
  return window.__electrobunOpenDialogWindow(params)
}

/** ダイアログウィンドウの完了状態のポーリング（親ウィンドウ側から呼ぶ）。 */
export async function dialogPollResult(dialogId: string): Promise<DialogPollStatus> {
  if (!isElectrobun() || !window.__electrobunDialogPollResult) {
    return { status: "done", result: { closedByUser: true } }
  }
  return window.__electrobunDialogPollResult(dialogId)
}

/** ダイアログウィンドウ自身が起動後に自分のパラメータを取得する。 */
export async function dialogGetParams(windowId: string): Promise<Record<string, unknown> | null> {
  if (!isElectrobun() || !window.__electrobunDialogGetParams) {
    return null
  }
  const { params } = await window.__electrobunDialogGetParams(windowId)
  return params
}

/**
 * ダイアログウィンドウ自身が保存・キャンセル完了時に呼ぶ。
 * result をメインプロセスに登録してウィンドウを閉じる。
 */
export async function dialogComplete(windowId: string, result?: DialogResult): Promise<void> {
  if (!isElectrobun() || !window.__electrobunDialogComplete) {
    return
  }
  await window.__electrobunDialogComplete(windowId, result)
}
