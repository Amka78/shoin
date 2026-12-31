import type { ModalStackParams } from "@/components/Modals/Types"
import { useStores } from "@/models"
import { api } from "@/services/api"
import {
  canEditWithMihiraki as canEditWithMihirakiFormats,
  openMihirakiEdit,
} from "@/utils/openMihirakiEdit"
import type { UsableModalProp } from "react-native-modalfy"
import { useDeleteBook } from "./useDeleteBook"
import { useDownloadBook } from "./useDownloadBook"

export type UseBookDetailActionsOptions = {
  /** サブモーダルを開き、詳細を閉じるための modal API（親の modalfy / ダイアログの子ウィンドウ） */
  modal: UsableModalProp<ModalStackParams>
  /** 表紙・変換・編集で使う画像 URL */
  imageUrl: string
  imageHeaders?: Record<string, string>
  /** 詳細（モーダル / 子ウィンドウ）を閉じる */
  closeDetail: () => void
  /**
   * 「書籍を開く」の実装。メインウィンドウは Viewer へ遷移し、
   * ダイアログの子ウィンドウは Viewer を別ウィンドウで開く。
   */
  openBook: () => Promise<void> | void
}

/**
 * 本の詳細（モーダル / 子ウィンドウ）のメニュー操作を組み立てる。
 *
 * デスクトップの詳細モーダルと Electrobun の子ウィンドウで同じメニューを
 * 提供するため、「開く」だけを呼び出し元の実装（openBook）に差し替える。
 */
export function useBookDetailActions(options: UseBookDetailActionsOptions) {
  const { calibreRootStore } = useStores()
  const downloadBookHook = useDownloadBook()
  const deleteBookHook = useDeleteBook()

  const selectedLibrary = calibreRootStore.selectedLibrary
  const selectedBook = selectedLibrary?.selectedBook
  const formats = (selectedBook?.metaData?.formats ?? []) as Array<string | number>

  const onOpenBook = async () => {
    if (!selectedBook) return
    await options.openBook()
    options.closeDetail()
  }

  const onDownloadBook = async () => {
    await downloadBookHook.execute(options.modal)
  }

  const onConvertBook = () => {
    options.modal.openModal("BookConvertModal", { imageUrl: options.imageUrl })
  }

  const onEditBook = () => {
    options.modal.openModal("BookEditModal", {
      imageUrl: options.imageUrl,
      imageHeaders: options.imageHeaders,
    })
  }

  const onRunCoverOcr = () => {
    if (!selectedLibrary || !selectedBook) return
    options.modal.openModal("BookOcrReviewModal", {
      imageUrl: api.getBookThumbnailUrl(selectedBook.id, selectedLibrary.id, "1200x1600"),
    })
  }

  const onDeleteBook = async () => {
    await deleteBookHook.execute(options.modal)
  }

  const canEditWithMihiraki = canEditWithMihirakiFormats(formats)

  const onEditWithMihiraki = () => {
    if (!selectedLibrary || !selectedBook) return
    openMihirakiEdit({
      modal: options.modal,
      libraryId: selectedLibrary.id,
      bookId: selectedBook.id,
      formats,
      bookTitle: selectedBook.metaData?.title ?? "",
    })
  }

  return {
    canEditWithMihiraki,
    onOpenBook,
    onDownloadBook,
    onConvertBook,
    onEditBook,
    onRunCoverOcr,
    onDeleteBook,
    onEditWithMihiraki,
  }
}
