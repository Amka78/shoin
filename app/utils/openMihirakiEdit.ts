import type { ModalStackParams } from "@/components/Modals/Types"
import { isElectrobun } from "@/utils/electrobunBridge"

/** Mihiraki で編集できる形式（大文字） */
export const MIHIRAKI_EDITABLE_FORMATS = ["EPUB", "CBZ"] as const

/** デスクトップ（Electrobun）かつ対象形式（EPUB/CBZ）が有るときだけ利用可能。 */
export function canEditWithMihiraki(formats: Array<string | number>): boolean {
  return (
    isElectrobun() &&
    formats.some((f) =>
      MIHIRAKI_EDITABLE_FORMATS.includes(
        String(f).toUpperCase() as (typeof MIHIRAKI_EDITABLE_FORMATS)[number],
      ),
    )
  )
}

type OpenMihirakiEditOptions = {
  modal: {
    openModal: (
      name: "MihirakiEditModal" | "FormatSelectModal",
      params: ModalStackParams["MihirakiEditModal"] | ModalStackParams["FormatSelectModal"],
    ) => void
  }
  libraryId: string
  bookId: number
  formats: Array<string | number>
  bookTitle: string
}

/**
 * 本の詳細メニュー「Mihiraki で編集」: 対象形式が複数あれば選択、1 つなら直接
 * 編集モーダルを開く。形式が無い（＝デスクトップでない等）ときは何もしない。
 */
export function openMihirakiEdit(options: OpenMihirakiEditOptions): void {
  const { modal, libraryId, bookId, formats, bookTitle } = options
  const editable = formats.filter((f) =>
    MIHIRAKI_EDITABLE_FORMATS.includes(
      String(f).toUpperCase() as (typeof MIHIRAKI_EDITABLE_FORMATS)[number],
    ),
  )
  if (editable.length === 0) return

  const openEdit = (format: string) => {
    modal.openModal("MihirakiEditModal", {
      libraryId,
      bookId,
      format: format.toUpperCase(),
      bookTitle,
    })
  }

  if (editable.length === 1) {
    openEdit(String(editable[0]))
    return
  }
  modal.openModal("FormatSelectModal", {
    formats: editable.map(String),
    titleTx: "modal.formatSelectModal.editTitle",
    onSelectFormat: openEdit,
  })
}
