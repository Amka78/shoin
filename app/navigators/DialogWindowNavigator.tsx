import { BookDetailModalContent } from "@/components/Modals/BookDetailModal"
import { BookEditModal } from "@/components/Modals/BookEditModal"
import type { ModalStackParams } from "@/components/Modals/Types"
import { useStores } from "@/models"
import { api } from "@/services/api"
import { closeCurrentDialogWindow, parseDialogWindowRequest } from "@/utils/dialogWindow"
import { dialogGetParams } from "@/utils/electrobunBridge"
import { logger } from "@/utils/logger"
import { openViewerInNewWindow } from "@/utils/openViewerInNewWindow"
import { observer } from "mobx-react-lite"
import { type ComponentType, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ActivityIndicator, StyleSheet, View, useColorScheme } from "react-native"
import { useModal } from "react-native-modalfy"

// ダイアログウィンドウが BookEditModal へ渡す最小の modal API 契約。
// modalfy の ModalProvider を起動しないため、params / closeModal だけを持つ独自の型とする。
type BookEditDialogModal = ComponentType<{
  modal: {
    params: {
      imageUrl: string
      imageHeaders?: Record<string, string> | undefined
    }
    closeModal: () => void
  }
  /** タイトル・閉じるボタンを出さず、ウィンドウ全体をモーダルで埋める。 */
  presentation?: "window"
}>

type DialogType = "BookEditModal" | "BookDetailModal"

type DialogWindowParams = {
  dialogType: DialogType
  imageUrl: string
  imageHeaders?: Record<string, string>
}

const SUPPORTED_DIALOG_TYPES: readonly string[] = ["BookEditModal", "BookDetailModal"]

/**
 * ダイアログの子ウィンドウ（?dialog=...&windowId=...）専用ルート。
 *
 * フルアプリ（AppNavigator）は起動せず、メインプロセスが預けたパラメータを
 * dialogGetParams で取得し、親と同じライブラリ・本をストア上で再選択してから
 * 指定モーダル（BookEditModal / BookDetailModal）を直接描画する。
 * 詳細（BookDetailModal）はモーダル内メニューと同等の操作を提供し、
 * サブモーダル（変換・編集・OCR・Mihiraki・削除確認）はこのウィンドウの
 * ModalProvider 上に開く。保存・キャンセル・✕ はいずれもウィンドウを閉じて
 * メインプロセスへ結果を伝える。
 */
export const DialogWindowRoot = observer(function DialogWindowRoot() {
  const { authenticationStore, calibreRootStore, settingStore } = useStores()
  const [dialogParams, setDialogParams] = useState<DialogWindowParams | null>(null)
  const startedRef = useRef(false)

  useEffect(() => {
    if (startedRef.current) return
    const parsed = parseDialogWindowRequest()
    if (!parsed || !SUPPORTED_DIALOG_TYPES.includes(parsed.dialogType)) {
      // 起動パラメータ不正・未対応モーダルの場合は自己完結で閉じる。
      void closeCurrentDialogWindow()
      return
    }
    startedRef.current = true
    let cancelled = false

    const prepare = async (): Promise<boolean> => {
      // AppNavigator の AppStack と同様に API の URL / 認証情報を同期する。
      // ダイアログウィンドウはストアの再ハイドレーション完了後に描画される
      // （app.tsx の rehydrated ガード）ため、認証状態はこの時点で確定している。
      if (settingStore.api.baseUrl) {
        api.setUrl(settingStore.api.baseUrl)
      }
      if (authenticationStore.isAuthenticated) {
        api.setCredentials(
          authenticationStore.userId,
          authenticationStore.password,
          authenticationStore.token ?? "",
        )
      }

      const params = await dialogGetParams(parsed!.windowId)
      if (!params) return false

      const libraryId = params.libraryId
      const bookId = params.bookId
      if (
        typeof libraryId !== "string" ||
        typeof bookId !== "number" ||
        !Number.isInteger(bookId) ||
        bookId <= 0
      ) {
        return false
      }

      // 親ウィンドウと同じライブラリ・本をストア上で再選択する
      // （Viewer ウィンドウの prepareViewerSession / 一覧の selectBookForAction と同じ戦略）。
      if (calibreRootStore.selectedLibrary?.id !== libraryId) {
        if (calibreRootStore.libraryMap?.has(libraryId)) {
          calibreRootStore.setLibrary(libraryId)
        } else {
          // 永続化された libraryMap に無い場合のみ Calibre から再取得する。
          await calibreRootStore.initialize()
          if (!calibreRootStore.libraryMap?.has(libraryId)) return false
          calibreRootStore.setLibrary(libraryId)
        }
      }
      const selectedLibrary = calibreRootStore.selectedLibrary
      if (!selectedLibrary || selectedLibrary.id !== libraryId) return false
      if (selectedLibrary.selectedBook?.id !== bookId && !selectedLibrary.setBook?.(bookId)) {
        await calibreRootStore.searchLibrary(settingStore.booksPerPage)
        if (!selectedLibrary.setBook?.(bookId)) return false
      }
      const selectedBook = selectedLibrary.selectedBook
      if (!selectedBook || selectedBook.id !== bookId) return false

      setDialogParams({
        dialogType: parsed!.dialogType as DialogType,
        imageUrl: typeof params.imageUrl === "string" ? params.imageUrl : "",
        imageHeaders: params.imageHeaders as Record<string, string> | undefined,
      })
      return true
    }

    void prepare()
      .then((ok) => {
        if (cancelled) return
        if (!ok) {
          // パラメータ不正・対象書籍が見つからない場合は自己クローズする。
          void closeCurrentDialogWindow()
        }
      })
      .catch((error) => {
        logger.warn("DialogWindowRoot prepare failed", error)
        if (!cancelled) void closeCurrentDialogWindow()
      })

    return () => {
      cancelled = true
    }
  }, [authenticationStore, calibreRootStore, settingStore])

  const colorScheme = useColorScheme()
  const backgroundColor = colorScheme === "dark" ? "#1c1c1e" : "#f2f2f7"

  if (!dialogParams) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    )
  }

  if (dialogParams.dialogType === "BookDetailModal") {
    return (
      <View style={[styles.root, { backgroundColor }]}>
        <BookDetailDialog params={dialogParams} />
      </View>
    )
  }

  // 編集はウィンドウ全体をモーダルで埋めるため、modalfy のスタックには積まず、
  // BookEditModal が使う最小の modal API（params / closeModal）だけを組み立てて渡す。
  // 保存成功・キャンセルはいずれも closeModal → ウィンドウクローズ（dialogComplete）で完了する。
  const modal = {
    params: {
      imageUrl: dialogParams.imageUrl,
      imageHeaders: dialogParams.imageHeaders,
    },
    closeModal: () => {
      void closeCurrentDialogWindow()
    },
  }

  // BookEditModal は observer でラップされており実効的な props 型が void に解決されるため、
  // ローカル契約（BookEditDialogModal）へ明示的に変換して渡す。
  const DialogBookEditModal = BookEditModal as unknown as BookEditDialogModal

  return (
    <View style={[styles.root, { backgroundColor }]}>
      {/* 子ウィンドウではウィンドウ自体がモーダルなので、タイトル・閉じるボタンを
          出さずにウィンドウ全体をモーダルで埋める。 */}
      <DialogBookEditModal modal={modal} presentation="window" />
    </View>
  )
})

/**
 * 詳細の子ウィンドウ。モーダル版と同じメニュー操作を持ち、
 * 「書籍を開く」だけはこのウィンドウでは Viewer を別ウィンドウで開く。
 */
const BookDetailDialog = observer(function BookDetailDialog({
  params,
}: {
  params: DialogWindowParams
}) {
  const { calibreRootStore, settingStore } = useStores()
  const modal = useModal<ModalStackParams>()
  const closeDetail = useCallback(() => {
    void closeCurrentDialogWindow()
  }, [])
  // 詳細を閉じる操作（✕・削除・「開く」）は、モーダルを閉じる代わりに
  // この子ウィンドウ自体を閉じる。
  const dialogModal = useMemo(() => ({ ...modal, closeModal: closeDetail }), [modal, closeDetail])

  const selectedLibrary = calibreRootStore.selectedLibrary
  const selectedBook = selectedLibrary?.selectedBook

  const openBook = () => {
    if (!selectedLibrary || !selectedBook) return
    openViewerInNewWindow({
      modal: dialogModal,
      libraryId: selectedLibrary.id,
      bookId: selectedBook.id,
      formats: selectedBook.metaData?.formats ?? [],
      preferredFormat: settingStore.preferredFormat,
      bookTitle: selectedBook.metaData?.title ?? "",
    })
  }

  return (
    <BookDetailModalContent
      modal={dialogModal}
      imageUrl={params.imageUrl}
      imageHeaders={params.imageHeaders}
      openBook={openBook}
      closeDetail={closeDetail}
      presentation="window"
    />
  )
})

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
})
