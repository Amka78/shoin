import { Platform } from "react-native"

import type { ViewerOpenRequest } from "@/navigators/types"
import { closeViewerWindow, getElectrobunWindowId, isElectrobun } from "@/utils/electrobunBridge"

type ViewerWindowRoute = "Viewer" | "PDFViewer"

export type ViewerWindowRequest = {
  route: ViewerWindowRoute
  request: ViewerOpenRequest
}

function getViewerSearchParams(): URLSearchParams | null {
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
 * 現在のウィンドウが「別ウィンドウでの閲覧」用に起動されたかを判定する。
 *
 * メインプロセスはライブラリの本メニューから 2 枚目の BrowserWindow を、
 * Viewer 専用ブートのパラメータ（?viewerTab=...&viewerBookId=...）付きで開く。
 * このウィンドウでは「戻る」がウィンドウを閉じる動作になり、NAVIGATION_STATE の
 * 永続化もスキップされる（共有ストレージのメインウィンドウ状態を上書きしないため）。
 *
 * 判定は `AppNavigator.tsx` の getViewerTabInfo と基準を揃える。
 */
export function isViewerWindow(): boolean {
  const params = getViewerSearchParams()
  if (!params) {
    return false
  }
  return (
    params.has("viewerTab") ||
    params.has("viewerBookId") ||
    params.has("viewerLibraryId") ||
    params.has("viewerFormat")
  )
}

/**
 * Viewer 専用ウィンドウの起動パラメータを URL から解析する。
 * bookId / libraryId / format が揃っている場合のみ { route, request } を返し、
 * 不完全な場合は null（ウィンドウを閉じる側で扱う）。
 */
export function parseViewerWindowRequest(): ViewerWindowRequest | null {
  const params = getViewerSearchParams()
  if (!params) {
    return null
  }

  const rawRoute = params.get("viewerTab")
  const rawBookId = params.get("viewerBookId")
  const libraryId = params.get("viewerLibraryId")
  const format = params.get("viewerFormat")

  if (!rawBookId || !libraryId || !format) {
    return null
  }

  const bookId = Number(rawBookId)
  if (!Number.isInteger(bookId) || bookId <= 0) {
    return null
  }

  const route: ViewerWindowRoute =
    rawRoute === "PDFViewer" || rawRoute === "Viewer"
      ? rawRoute
      : format === "PDF"
        ? "PDFViewer"
        : "Viewer"

  return { route, request: { bookId, libraryId, format } }
}

/**
 * 別ウィンドウ自身を閉じる（メインプロセスへ RPC）。
 * 別ウィンドウ以外・Electrobun 以外では何もしない。
 */
export async function closeCurrentViewerWindow(): Promise<void> {
  if (!isElectrobun() || !isViewerWindow()) {
    return
  }
  const windowId = getElectrobunWindowId()
  if (windowId) {
    await closeViewerWindow(windowId)
  }
}

type GoBackNavigation = { goBack: () => void }

/**
 * ビューアの「戻る」動作。別ウィンドウ（viewer）ではウィンドウ自身を閉じ、
 * 通常ウィンドウではナビゲーションスタックを戻る。
 */
export async function exitViewerOrGoBack(navigation: GoBackNavigation): Promise<void> {
  if (isViewerWindow()) {
    await closeCurrentViewerWindow()
    return
  }
  navigation.goBack()
}
