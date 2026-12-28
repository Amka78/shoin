import { Electroview } from "electrobun/view"
import type { AppRPCType } from "./shared/rpcTypes"

const rpc = Electroview.defineRPC<AppRPCType>({
  handlers: {
    requests: {},
    messages: {},
  },
})

const electroview = new Electroview({ rpc })

// Expose Electrobun context flag and native dialog bridges to the web app
;(globalThis as any).__ELECTROBUN__ = true

;(globalThis as any).__electrobunShowConfirm = async (
  title: string,
  message: string,
  okLabel: string,
  cancelLabel: string,
): Promise<boolean> => {
  const { response } = await electroview.rpc.request.showNativeConfirm({
    title,
    message,
    okLabel,
    cancelLabel,
  })
  return response === 0
}

;(globalThis as any).__electrobunShowError = async (
  title: string,
  message: string,
): Promise<void> => {
  await electroview.rpc.request.showNativeError({ title, message })
}

// 永続化ストレージ。WebView の localStorage はランダムポートで origin が変わり
// 引き継がれないため、メインプロセスのユーザーデータ領域へファイル保存する。
;(globalThis as any).__electrobunStorageGet = async (key: string): Promise<string | null> => {
  const { value } = await electroview.rpc.request.storageGet({ key })
  return value
}

;(globalThis as any).__electrobunStorageSet = async (key: string, value: string): Promise<void> => {
  await electroview.rpc.request.storageSet({ key, value })
}

;(globalThis as any).__electrobunStorageRemove = async (key: string): Promise<void> => {
  await electroview.rpc.request.storageRemove({ key })
}

;(globalThis as any).__electrobunStorageClear = async (): Promise<void> => {
  await electroview.rpc.request.storageClear({})
}

// ── Mihiraki 連携 ─────────────────────────────────────────────────────────
// 本の詳細メニュー「Mihiraki で編集」から使う。ジョブ開始・状態・書き戻し・キャンセル。
type MihirakiStartParams = AppRPCType["bun"]["requests"]["mihirakiEditStart"]["params"]
type MihirakiStatusResult = AppRPCType["bun"]["requests"]["mihirakiEditStatus"]["response"]

;(globalThis as any).__electrobunMihirakiEditStart = async (
  params: MihirakiStartParams,
): Promise<{ jobId: string; error?: string }> =>
  electroview.rpc.request.mihirakiEditStart(params)

;(globalThis as any).__electrobunMihirakiEditStatus = async (
  jobId: string,
): Promise<MihirakiStatusResult> => electroview.rpc.request.mihirakiEditStatus({ jobId })

;(globalThis as any).__electrobunMihirakiEditWriteBack = async (
  jobId: string,
): Promise<{ error?: string }> => electroview.rpc.request.mihirakiEditWriteBack({ jobId })

;(globalThis as any).__electrobunMihirakiEditCancel = async (jobId: string): Promise<void> => {
  await electroview.rpc.request.mihirakiEditCancel({ jobId })
}

// ── 別ウィンドウでの閲覧 ─────────────────────────────────────────────────
// ライブラリの本メニュー「別ウィンドウで開く」と、別ウィンドウ自身の「戻る」。
type OpenViewerWindowParams = AppRPCType["bun"]["requests"]["openViewerWindow"]["params"]

;(globalThis as any).__electrobunOpenViewerWindow = async (
  params: OpenViewerWindowParams,
): Promise<{ ok: boolean }> => electroview.rpc.request.openViewerWindow(params)

;(globalThis as any).__electrobunCloseViewerWindow = async (windowId: string): Promise<void> => {
  await electroview.rpc.request.closeViewerWindow({ windowId })
}

// ── ダイアログの子ウィンドウ表示 ─────────────────────────────────────────
// ライブラリ行の「編集」等からモーダルを子ウィンドウで表示する。
type OpenDialogWindowParams = AppRPCType["bun"]["requests"]["openDialogWindow"]["params"]
type DialogPollResult = AppRPCType["bun"]["requests"]["dialogPollResult"]["response"]
type DialogGetParamsResult = AppRPCType["bun"]["requests"]["dialogGetParams"]["response"]

;(globalThis as any).__electrobunOpenDialogWindow = async (
  params: OpenDialogWindowParams,
): Promise<{ ok: boolean; dialogId?: string }> => electroview.rpc.request.openDialogWindow(params)

;(globalThis as any).__electrobunDialogPollResult = async (
  dialogId: string,
): Promise<DialogPollResult> => electroview.rpc.request.dialogPollResult({ dialogId })

;(globalThis as any).__electrobunDialogGetParams = async (
  windowId: string,
): Promise<DialogGetParamsResult> => electroview.rpc.request.dialogGetParams({ windowId })

;(globalThis as any).__electrobunDialogComplete = async (
  windowId: string,
  result?: Record<string, unknown>,
): Promise<void> => {
  await electroview.rpc.request.dialogComplete({ windowId, result })
}
