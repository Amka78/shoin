import type { ModalStackParams } from "@/components/Modals/Types"
import { isElectrobun, openViewerWindow } from "@/utils/electrobunBridge"

/** デスクトップ（Electrobun）の別ウィンドウ閲覧が使えるときだけ true。 */
export function canOpenViewerInNewWindow(): boolean {
  return (
    isElectrobun() &&
    typeof window !== "undefined" &&
    typeof window.__electrobunOpenViewerWindow === "function"
  )
}

type OpenViewerInNewWindowOptions = {
  modal: {
    openModal: (name: "FormatSelectModal", params: ModalStackParams["FormatSelectModal"]) => void
  }
  libraryId: string
  bookId: number
  formats: Array<string | number>
  /** 未指定なら formats が 1 つのとき直接開き、複数のとき形式選択モーダルを出す */
  preferredFormat?: string | null
  bookTitle?: string
}

/**
 * ライブラリの本メニュー「別ウィンドウで開く」。対象形式が複数あれば選択、
 * 1 つ（または preferredFormat 指定）なら直接メインプロセスへ RPC を送り、
 * URL deep-link 付きの 2 枚目の BrowserWindow を生成する。
 * 形式が無い（＝デスクトップでない等）ときは何もしない。
 */
export function openViewerInNewWindow(options: OpenViewerInNewWindowOptions): void {
  const { modal, libraryId, bookId, formats, preferredFormat, bookTitle } = options
  const formatList = formats.map((f) => String(f))

  const openWindow = (format: string) => {
    void openViewerWindow({ libraryId, bookId, format, bookTitle })
  }

  if (preferredFormat && formatList.includes(preferredFormat)) {
    openWindow(preferredFormat)
    return
  }

  if (formatList.length === 1) {
    openWindow(formatList[0])
    return
  }

  if (formatList.length > 1) {
    modal.openModal("FormatSelectModal", {
      formats: formatList,
      titleTx: "modal.formatSelectModal.title",
      onSelectFormat: openWindow,
    })
  }
}
