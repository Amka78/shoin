import { Platform } from "react-native"

import {
  type DialogResult,
  dialogComplete,
  getElectrobunWindowId,
  isElectrobun,
} from "@/utils/electrobunBridge"

export type DialogWindowRequest = {
  dialogType: string
  windowId: string
}

function getDialogSearchParams(): URLSearchParams | null {
  if (Platform.OS !== "web" || typeof globalThis === "undefined") {
    return null
  }

  const location = (globalThis as { location?: Location }).location
  if (!location?.search) {
    return null
  }
  return new URLSearchParams(location.search)
}

/**
 * 現在のウィンドウが「ダイアログの子ウィンドウ」として起動されたかを判定する。
 *
 * メインプロセスはライブラリ行の「編集」等から、ダイアログ専用ブートのパラメータ
 * （?dialog=...&windowId=...）付きで 2 枚目の BrowserWindow を開く。
 * このウィンドウではフルアプリ（AppNavigator）を起動せず、DialogWindowRoot が
 * 指定モーダルだけを直接描画する。
 */
export function isDialogWindow(): boolean {
  const params = getDialogSearchParams()
  if (!params) {
    return false
  }
  return params.has("dialog")
}

/**
 * ダイアログウィンドウの起動パラメータを URL から解析する。
 * dialogType / windowId が揃っている場合のみ { dialogType, windowId } を返し、
 * 不完全な場合は null（ウィンドウを閉じる側で扱う）。
 */
export function parseDialogWindowRequest(): DialogWindowRequest | null {
  const params = getDialogSearchParams()
  if (!params) {
    return null
  }

  const dialogType = params.get("dialog")
  const windowId = params.get("windowId")
  if (!dialogType || !windowId) {
    return null
  }

  return { dialogType, windowId }
}

/**
 * ダイアログウィンドウ自身を閉じる（メインプロセスへ RPC）。
 * ダイアログウィンドウ以外・Electrobun 以外では何もしない。
 */
export async function closeCurrentDialogWindow(result?: DialogResult): Promise<void> {
  if (!isElectrobun() || !isDialogWindow()) {
    return
  }
  const windowId = getElectrobunWindowId()
  if (windowId) {
    await dialogComplete(windowId, result)
  }
}
