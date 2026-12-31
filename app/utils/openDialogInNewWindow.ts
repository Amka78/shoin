import { dialogPollResult, openDialogWindow } from "@/utils/electrobunBridge"

const DIALOG_POLL_INTERVAL_MS = 400
/** 起動失敗等でウィンドウが閉じない場合にスクリムが残り続けないようにする上限 */
const DIALOG_OPEN_TIMEOUT_MS = 3 * 60 * 1000

export type DialogOpenResult = {
  /** dialogComplete が「保存して閉じた」とき true（保存経由以外は false） */
  saved: boolean
  /** ✕ボタン等で dialogComplete を経ずに閉じられたとき true */
  closedByUser: boolean
}

type OpenDialogInNewWindowOptions = {
  dialogType: string
  /** モーダル側へ渡すパラメータ（JSON シリアライズ可能な値のみ。windowId は不要） */
  params: Record<string, unknown>
  /** ウィンドウ幅（未指定はメインプロセスの既定 960） */
  width?: number
  /** ウィンドウ高さ（未指定はメインプロセスの既定 680） */
  height?: number
}

/**
 * ダイアログを子ウィンドウ（2 枚目の BrowserWindow）で開き、完了まで待つ。
 *
 * メインプロセスへ openDialogWindow RPC を送り、生成されたウィンドウが
 * dialogComplete（保存・キャンセル）または ✕ ボタンで閉じられるまで
 * dialogPollResult をポーリングする（Mihiraki の status ポーリングと同じパターン）。
 * 非 Electrobun では ok:false のまま即座に closedByUser で返る。
 */
export async function openDialogInNewWindow(
  options: OpenDialogInNewWindowOptions,
): Promise<DialogOpenResult> {
  const { ok, dialogId } = await openDialogWindow({
    dialogType: options.dialogType,
    params: options.params,
    width: options.width,
    height: options.height,
  })
  if (!ok || !dialogId) {
    return { saved: false, closedByUser: true }
  }

  const deadline = Date.now() + DIALOG_OPEN_TIMEOUT_MS
  for (;;) {
    const poll = await dialogPollResult(dialogId)
    if (poll.status === "done") {
      const result = poll.result ?? {}
      return {
        saved: result.saved === true,
        closedByUser: result.closedByUser === true,
      }
    }
    if (Date.now() >= deadline) {
      return { saved: false, closedByUser: true }
    }
    await new Promise((resolve) => setTimeout(resolve, DIALOG_POLL_INTERVAL_MS))
  }
}
