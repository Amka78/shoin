import {
  Box,
  type CalibreFieldOperator,
  type FlatList,
  HStack,
  IconButton,
  LEFT_SIDE_MENU_WIDTH,
  LeftSideMenu,
  LibraryActions,
  type QueryOperator,
  SearchInputField,
  SelectionActionBar,
  SortMenu,
  StaggerContainer,
  VirtualLibraryButton,
  buildItemKey,
  buildTagQuery,
  normalizeTagQuery,
} from "@/components"
import { BOOK_DETAIL_WINDOW_SIZE } from "@/components/Modals/bookDetailWindowSize"
import { useBulkDownloadBooks } from "@/hooks/useBulkDownloadBooks"
import { useConvergence } from "@/hooks/useConvergence"
import { useDeleteBook } from "@/hooks/useDeleteBook"
import { useDownloadBook } from "@/hooks/useDownloadBook"
import { useElectrobunModal } from "@/hooks/useElectrobunModal"
import { useLatestCallback } from "@/hooks/useLatestCallback"
import { useOpenViewer } from "@/hooks/useOpenViewer"
import { useStores } from "@/models"
import type { Book, SavedSearch } from "@/models/calibre"
import type { ApppNavigationProp } from "@/navigators/types"
import { api } from "@/services/api"
import { deleteCachedBookImages } from "@/utils/bookImageCache"
import { getGridCoverSize, getGridNumColumns } from "@/utils/coverSize"
import { isElectrobun } from "@/utils/electrobunBridge"
import { getNextLibraryViewMode, normalizeLibraryViewMode } from "@/utils/libraryViewMode"
import { openDialogInNewWindow } from "@/utils/openDialogInNewWindow"
import { openViewerInNewWindow } from "@/utils/openViewerInNewWindow"
import { perfLog, perfNow } from "@/utils/perf"
import { useIsFocused, useNavigation } from "@react-navigation/native"
import { observer } from "mobx-react-lite"
import type React from "react"
import { type FC, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native"
import { LibraryBookList } from "./LibraryBookList"
import { LibraryBookRow, type LibraryBookRowActions } from "./LibraryBookRow"
import { LibraryDisconnectedState } from "./LibraryDisconnectedState"
import {
  DEFAULT_LIBRARY_TABLE_COLUMN_WIDTHS,
  type LibraryTableColumnKey,
  type LibraryTableColumnWidths,
  LibraryTableHeader,
  clampColumnWidth,
  computeLibraryTableMinWidth,
  createLibraryTableFieldLabels,
} from "./LibraryTableItem"
import { buildThumbnailSourceCache } from "./buildThumbnailSourceCache"
import {
  buildQueryFromParts,
  getLeftSideMenuSelectedNames,
  getNextLeftSideMenuSelectionState,
  parseQueryParts,
} from "./librarySearchState"
import { useDesktopSetupModals } from "./useDesktopSetupModals"
import { useLibrary } from "./useLibrary"
import { useLibraryScrollPosition } from "./useLibraryScrollPosition"

type LibrarySearchHeaderProps = {
  isLarge: boolean
  selectedLibrary: ReturnType<typeof useStores>["calibreRootStore"]["selectedLibrary"]
  settingStore: ReturnType<typeof useStores>["settingStore"]
  headerSearchText: string
  searchSuggestions: string[]
  onSearch: (searchCondition?: string) => Promise<void>
  onSort: (sortKey: string) => void
  onToggleSortOrder: () => void
  onSelectVirtualLibrary: (vl: string | null) => Promise<void>
  applySavedSearch: (entry: SavedSearch) => Promise<void>
  completeSearchParameter: (text: string) => string
  completeOperator: (text: string) => string
  setHeaderSearchText: (text: string) => void
}

const LibrarySearchHeader = observer(function LibrarySearchHeader({
  isLarge,
  selectedLibrary,
  settingStore,
  headerSearchText,
  searchSuggestions,
  onSearch,
  onSort,
  onToggleSortOrder,
  onSelectVirtualLibrary,
  applySavedSearch,
  completeSearchParameter,
  completeOperator,
  setHeaderSearchText,
}: LibrarySearchHeaderProps) {
  const modal = useElectrobunModal()
  const [draftText, setDraftText] = useState(headerSearchText)

  // Only sync draft text when headerSearchText changes externally (e.g., after search)
  // Use a ref to track previous value and avoid resetting on every render
  const prevHeaderTextRef = useRef(headerSearchText)

  useEffect(() => {
    if (prevHeaderTextRef.current !== headerSearchText) {
      setDraftText(headerSearchText)
      prevHeaderTextRef.current = headerSearchText
    }
  }, [headerSearchText])

  return (
    <HStack alignItems="center" flex={1} pl={isLarge ? "$48" : 0} space="sm">
      <Box flex={1} minWidth={0} maxWidth={isLarge ? 700 : undefined}>
        <SearchInputField
          value={draftText}
          // 入力中はヘッダーのローカル state だけを更新する。1文字ごとに LibraryScreen
          // （一覧・サムネイル・navigation options）を再レンダーさせないため、
          // 親へは検索確定（onSubmit）まで伝えない。
          onChangeText={setDraftText}
          onSubmit={(text) => {
            // Apply completion at search time to avoid interfering with IME
            const withParam = completeSearchParameter(text)
            const withOperator = completeOperator(withParam)
            setHeaderSearchText(withOperator)
            void onSearch(withOperator)
          }}
          suggestions={searchSuggestions}
          placeholderTx={
            selectedLibrary?.ftsEnabled
              ? "libraryScreen.searchPlaceholderFts"
              : "libraryScreen.searchPlaceholder"
          }
          size="md"
          width="$full"
          testID="library-search-input"
          savedSearches={selectedLibrary?.savedSearches?.slice() ?? []}
          onSaveSearch={(text) => {
            modal.openModal("SaveSearchModal", { initialName: text })
          }}
          showSaveLabel={isLarge}
          onLoadSearch={(entry) => {
            void applySavedSearch(entry)
          }}
          recentSearches={settingStore.recentSearches.slice()}
        />
      </Box>
      <VirtualLibraryButton
        virtualLibraries={selectedLibrary?.virtualLibraries?.slice() ?? []}
        selectedVl={selectedLibrary?.searchSetting?.vl}
        savedSearches={selectedLibrary?.savedSearches?.slice() ?? []}
        onSelect={(name) => {
          void onSelectVirtualLibrary(name)
        }}
        onSelectSavedSearch={(entry) => {
          void applySavedSearch(entry)
        }}
        onManageSavedSearches={() => {
          modal.openModal("SavedSearchManagerModal", {})
        }}
        isLargeScreen={isLarge}
      />
      <SortMenu
        selectedSort={selectedLibrary?.searchSetting?.sort ?? undefined}
        selectedSortOrder={selectedLibrary?.searchSetting?.sortOrder ?? undefined}
        field={selectedLibrary?.sortField}
        onSortChange={onSort}
        onSortOrderToggle={onToggleSortOrder}
        isLargeScreen={isLarge}
      />
    </HStack>
  )
})

export const LibraryScreen: FC = observer(() => {
  const { calibreRootStore, settingStore } = useStores()

  const selectedLibrary = calibreRootStore.selectedLibrary
  const navigation = useNavigation<ApppNavigationProp>()
  const modal = useElectrobunModal()
  const isFocused = useIsFocused()
  const [itemOperators, setItemOperators] = useState<Record<string, QueryOperator>>({})
  const [itemCalibreOperators, setItemCalibreOperators] = useState<
    Record<string, CalibreFieldOperator>
  >({})
  /** ダイアログ（編集・詳細）を子ウィンドウ（Electrobun）で開いている間、親への操作を遮断するスクリム */
  const [dialogScrim, setDialogScrim] = useState(false)

  const convergenceHook = useConvergence()
  const window = useWindowDimensions()

  const coverSize = getGridCoverSize({
    mode: settingStore.coverSizeMode,
    overridesByMode: settingStore.coverSizeOverridesByMode,
    windowWidth: window.width,
  })

  const canUseTableMode = convergenceHook.isDesktop
  const viewMode = normalizeLibraryViewMode(
    settingStore.getLibraryViewMode(convergenceHook.isLarge),
    canUseTableMode,
  )
  const handleToggleViewMode = useCallback(() => {
    settingStore.setLibraryViewMode(
      getNextLibraryViewMode(viewMode, canUseTableMode),
      convergenceHook.isLarge,
    )
  }, [canUseTableMode, convergenceHook.isLarge, settingStore, viewMode])

  const openViewerHook = useOpenViewer()
  const deleteBookHook = useDeleteBook()
  const downloadBookHook = useDownloadBook()
  const bulkDownloadHook = useBulkDownloadBooks()
  const libraryHook = useLibrary()
  // ヘッダーには hook オブジェクト丸ごとではなく、安定した値・関数だけを渡す。
  // libraryHook の identity が変わるたびに navigation.setOptions が走るのを避けるため。
  const {
    applySavedSearch,
    completeOperator,
    completeSearchParameter,
    headerSearchText,
    onSearch,
    onSelectVirtualLibrary,
    onSort,
    onToggleSortOrder,
    setHeaderSearchText,
  } = libraryHook
  const searchSuggestions = libraryHook.getSearchSuggestions()
  useDesktopSetupModals()
  const listRef = useRef<React.ElementRef<typeof FlatList>>(null)
  const [authStateVersion, setAuthStateVersion] = useState(() => api.getAuthStateVersion())

  useEffect(() => {
    return api.subscribeAuthState((version) => {
      setAuthStateVersion(version)
    })
  }, [])

  const thumbnailSourceCacheRef = useRef<
    Map<
      Book["id"],
      {
        authStateVersion: number
        source: { uri: string; headers: Record<string, string> | undefined }
      }
    >
  >(new Map())

  // 表示順は books マップの挿入順ではなく bookIds（サーバーの book_ids 順 = ソート順）に従う
  const bookList = selectedLibrary?.books
    ? selectedLibrary.bookIds
        .map((bookId) => selectedLibrary.books.get(bookId.toString()))
        .filter((book): book is Book => book !== undefined)
    : []
  const tableFieldLabels = useMemo(
    () =>
      selectedLibrary
        ? createLibraryTableFieldLabels(selectedLibrary.fieldMetadataList)
        : undefined,
    [selectedLibrary],
  )
  const storedTableColumnWidths = settingStore.getLibraryTableColumnWidths()
  // 行（memo）へ渡すため、内容が変わらない限り同じオブジェクトを保つ。
  const tableColumnWidths = useMemo<LibraryTableColumnWidths>(
    () => ({
      title: clampColumnWidth(
        storedTableColumnWidths.title ?? DEFAULT_LIBRARY_TABLE_COLUMN_WIDTHS.title,
      ),
      authors: clampColumnWidth(
        storedTableColumnWidths.authors ?? DEFAULT_LIBRARY_TABLE_COLUMN_WIDTHS.authors,
      ),
      seriesName: clampColumnWidth(
        storedTableColumnWidths.seriesName ?? DEFAULT_LIBRARY_TABLE_COLUMN_WIDTHS.seriesName,
      ),
      seriesIndex: clampColumnWidth(
        storedTableColumnWidths.seriesIndex ?? DEFAULT_LIBRARY_TABLE_COLUMN_WIDTHS.seriesIndex,
      ),
      tags: clampColumnWidth(
        storedTableColumnWidths.tags ?? DEFAULT_LIBRARY_TABLE_COLUMN_WIDTHS.tags,
      ),
      publisher: clampColumnWidth(
        storedTableColumnWidths.publisher ?? DEFAULT_LIBRARY_TABLE_COLUMN_WIDTHS.publisher,
      ),
      pubdate: clampColumnWidth(
        storedTableColumnWidths.pubdate ?? DEFAULT_LIBRARY_TABLE_COLUMN_WIDTHS.pubdate,
      ),
    }),
    [storedTableColumnWidths],
  )
  const handleColumnResize = useCallback(
    (column: LibraryTableColumnKey, width: number) => {
      settingStore.setLibraryTableColumnWidth(column, width)
    },
    [settingStore],
  )
  const tableColumnVisibility = settingStore.getLibraryTableColumnVisibility()
  const handleColumnVisibilityChange = useCallback(
    (column: string, visible: boolean) => {
      settingStore.setLibraryTableColumnVisibility(column, visible)
    },
    [settingStore],
  )
  const customColumns = useMemo(() => {
    if (!selectedLibrary?.fieldMetadataList) return []
    const result: Array<{ key: string; label: string; datatype: string; isMultiple: boolean }> = []
    selectedLibrary.fieldMetadataList.forEach((meta, key) => {
      if (meta.isCustom) {
        result.push({
          key,
          label: meta.name ?? key,
          datatype: meta.datatype ?? "text",
          isMultiple: !!meta.isMultiple,
        })
      }
    })
    return result
  }, [selectedLibrary?.fieldMetadataList])
  const visibleBookIds = useMemo(() => bookList.map((book) => book.id), [bookList])
  const allVisibleBooksSelected = libraryHook.areAllBooksSelected(visibleBookIds)
  const restoreListScrollOffset = useCallback((offset: number) => {
    requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({ animated: false, offset })
    })
  }, [])
  const { rememberScrollOffset, restoreScrollOffset } = useLibraryScrollPosition({
    libraryId: selectedLibrary?.id,
    isFocused,
    onRestoreOffset: restoreListScrollOffset,
  })

  useEffect(() => {
    if (bookList.length === 0) {
      return
    }

    restoreScrollOffset()
  }, [bookList.length, restoreScrollOffset])

  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      rememberScrollOffset(event.nativeEvent.contentOffset.y)
    },
    [rememberScrollOffset],
  )

  // O(1) lookup for cached books instead of O(n) scan per renderItem
  const cachedBookIds = useMemo(() => {
    const set = new Set<number>()
    for (const h of calibreRootStore.readingHistories) {
      if (h.libraryId === selectedLibrary?.id && h.cachedPath.length > 0) {
        set.add(h.bookId)
      }
    }
    return set
  }, [calibreRootStore.readingHistories, selectedLibrary?.id])

  // Build readingProgress map (best serverPosFrac per book) for the progress bar
  const readingProgressById = useMemo(() => {
    const map = new Map<number, number>()
    for (const h of calibreRootStore.readingHistories) {
      if (
        h.libraryId === selectedLibrary?.id &&
        typeof h.serverPosFrac === "number" &&
        h.serverPosFrac > 0
      ) {
        const existing = map.get(h.bookId)
        if (existing === undefined || h.serverPosFrac > existing) {
          map.set(h.bookId, h.serverPosFrac)
        }
      }
    }
    return map
  }, [calibreRootStore.readingHistories, selectedLibrary?.id])

  // サムネイル URL は表示中の全冊分の文字列連結を含むため、画面が再レンダーされるたびに
  // 作り直さない。ID と改訂番号をキーにして、中身が変わったときだけ再構築する。
  const thumbnailCacheKey = bookList
    .map((book) => {
      const libraryId = selectedLibrary?.id ?? ""
      return `${book.id}:${calibreRootStore.getBookThumbnailRevision(libraryId, book.id)}`
    })
    .join(",")

  // bookList の内容は thumbnailCacheKey（ID + 改訂番号）で検証しているため依存に含めない。
  // biome-ignore lint/correctness/useExhaustiveDependencies: bookList の内容は thumbnailCacheKey（ID + 改訂番号）で検証している
  const thumbnailSourceById = useMemo(
    () =>
      buildThumbnailSourceCache({
        authStateVersion,
        bookList,
        getAuthHeaders: (url) => api.getAuthHeaders(url),
        getBookThumbnailUrl: (bookId, libraryId) => {
          const thumbnailUrl = api.getBookThumbnailUrl(bookId, libraryId)
          const revision = calibreRootStore.getBookThumbnailRevision(libraryId, bookId)
          return `${thumbnailUrl}&rev=${revision}`
        },
        libraryId: selectedLibrary?.id ?? "",
        previousCache: thumbnailSourceCacheRef.current,
      }),
    [authStateVersion, calibreRootStore, selectedLibrary?.id, thumbnailCacheKey],
  )

  useEffect(() => {
    thumbnailSourceCacheRef.current = thumbnailSourceById
  }, [thumbnailSourceById])

  const handleBackPress = useCallback(() => {
    // 検索条件が入力済みなら、戻る代わりに検索をクリアする（ヘッダーの戻るボタンと共通の挙動）
    if (selectedLibrary?.searchSetting?.query !== "") {
      libraryHook.onSearch("")
      return true
    }
    return false
  }, [libraryHook.onSearch, selectedLibrary?.searchSetting?.query])

  // ハードウェア戻るボタン（Android）でもアプリ内の戻るボタンと同じく検索クリアを行う。
  // GO_BACK のみ対象にし、ログアウト等の navigate による画面遷移は阻害しない。
  useEffect(() => {
    const unsubscribe = navigation.addListener("beforeRemove", (event) => {
      if (event.data.action.type !== "GO_BACK") return
      if (handleBackPress()) {
        event.preventDefault()
      }
    })
    return unsubscribe
  }, [navigation, handleBackPress])

  const libraryActions = useMemo(
    () => (
      <LibraryActions
        viewMode={viewMode}
        onToggleViewMode={handleToggleViewMode}
        onUploadFile={libraryHook.onUploadFile}
        navigation={navigation}
      />
    ),
    [handleToggleViewMode, libraryHook.onUploadFile, navigation, viewMode],
  )

  // biome-ignore lint/correctness/useExhaustiveDependencies: navigation.setOptions is stable; navigation prop is not a dep in React Navigation patterns
  useLayoutEffect(() => {
    navigation.setOptions({
      // デスクトップは Library がルート画面のため「戻る」は不要。代わりにライブラリ切替（CalibreRootModal）を開く。
      headerLeft: convergenceHook.isLarge
        ? (props) => {
            return (
              <IconButton
                name="bookshelf"
                onPress={() => {
                  modal.openModal("CalibreRootModal", {})
                }}
                iconSize="md-"
              />
            )
          }
        : (props) => {
            return (
              <IconButton
                name="arrow-left"
                onPress={() => {
                  if (handleBackPress()) return
                  if (navigation.canGoBack()) {
                    navigation.goBack()
                  } else {
                    navigation.navigate("CalibreRoot")
                  }
                }}
                iconSize="md-"
              />
            )
          },
      headerTitle: () => (
        <LibrarySearchHeader
          // ライブラリ切替時は draft を新しい検索条件へリセットする
          key={selectedLibrary?.id ?? "none"}
          isLarge={convergenceHook.isLarge}
          selectedLibrary={selectedLibrary}
          settingStore={settingStore}
          headerSearchText={headerSearchText}
          searchSuggestions={searchSuggestions}
          onSearch={onSearch}
          onSort={onSort}
          onToggleSortOrder={onToggleSortOrder}
          onSelectVirtualLibrary={onSelectVirtualLibrary}
          applySavedSearch={applySavedSearch}
          completeSearchParameter={completeSearchParameter}
          completeOperator={completeOperator}
          setHeaderSearchText={setHeaderSearchText}
        />
      ),
      headerRight: convergenceHook.isLarge
        ? () => {
            return <HStack space="sm">{libraryActions}</HStack>
          }
        : undefined,
    })
  }, [
    applySavedSearch,
    completeOperator,
    completeSearchParameter,
    convergenceHook.isLarge,
    handleBackPress,
    headerSearchText,
    libraryActions,
    modal,
    navigation,
    onSearch,
    onSelectVirtualLibrary,
    onSort,
    onToggleSortOrder,
    searchSuggestions,
    selectedLibrary,
    setHeaderSearchText,
    settingStore,
    viewMode,
  ])

  // 表示中のリストが検索結果の更新で古くなっている場合、books に存在しない ID を
  // selectedBook に設定すると MST の参照解決で落ちる。再取得してから再試行する。
  const selectBookForAction = useLatestCallback(async (bookId: number) => {
    const library = calibreRootStore.selectedLibrary
    if (!library) return false
    if (library.setBook(bookId)) return true

    await calibreRootStore.searchLibrary(settingStore.booksPerPage)
    return calibreRootStore.selectedLibrary?.setBook(bookId) ?? false
  })

  const handleBookMetadataSearch = useCallback(
    async (query: string) => {
      libraryHook.setHeaderSearchText(query)
      await libraryHook.onSearch(query)
    },
    [libraryHook.onSearch, libraryHook.setHeaderSearchText],
  )

  // 行（memo）へ渡す操作は useLatestCallback で参照を固定する。
  // 毎レンダー新しい関数を渡すと、選択のたびに全行が再レンダーされる。
  const openBookForRow = useLatestCallback(async (bookId: number) => {
    if (!(await selectBookForAction(bookId))) return
    await openViewerHook.execute(modal)
  })

  const downloadBookForRow = useLatestCallback(async (bookId: number) => {
    if (!(await selectBookForAction(bookId))) return
    await downloadBookHook.execute(modal)
  })

  const convertBookForRow = useLatestCallback(async (bookId: number, imageUrl: string) => {
    if (!(await selectBookForAction(bookId))) return
    const book = calibreRootStore.selectedLibrary?.selectedBook
    if (!book?.metaData?.formats?.length) {
      return
    }
    modal.openModal("BookConvertModal", { imageUrl })
  })

  const editBookForRow = useLatestCallback(
    async (bookId: number, imageUrl: string, imageHeaders: Record<string, string> | undefined) => {
      if (!(await selectBookForAction(bookId))) return
      // デスクトップ（Electrobun）では、編集モーダルを子ウィンドウ（2 枚目 BrowserWindow）で開く。
      // 開いている間は親をスクリムで遮断し、完了後に一覧を再取得して保存内容を反映する。
      if (isElectrobun()) {
        const library = calibreRootStore.selectedLibrary
        const book = library?.selectedBook
        if (!library || !book) return
        setDialogScrim(true)
        try {
          await openDialogInNewWindow({
            dialogType: "BookEditModal",
            params: {
              libraryId: library.id,
              bookId: book.id,
              imageUrl,
              imageHeaders,
              bookTitle: book.metaData?.title ?? "",
            },
          })
        } finally {
          setDialogScrim(false)
        }
        // 子ウィンドウのストアは親と非共有のため、一覧（pubdate 等）を再取得して最新化する
        await onSearch(headerSearchText)
        return
      }
      if (convergenceHook.isLarge) {
        modal.openModal("BookEditModal", { imageUrl, imageHeaders })
      } else {
        navigation.navigate("BookEdit", { imageUrl, imageHeaders })
      }
    },
  )

  const runCoverOcrForRow = useLatestCallback(async (bookId: number, ocrImageUrl: string) => {
    if (!(await selectBookForAction(bookId))) return
    if (convergenceHook.isLarge) {
      modal.openModal("BookOcrReviewModal", { imageUrl: ocrImageUrl })
      return
    }

    navigation.navigate("BookOcrReview", { imageUrl: ocrImageUrl })
  })

  const openBookDetailForRow = useLatestCallback(async (bookId: number, imageUrl: string) => {
    if (!(await selectBookForAction(bookId))) return
    // 詳細の表紙も一覧と同じ認証ヘッダーで取得する（Digest 環境では無いと 401 になる）
    const imageHeaders = api.getAuthHeaders(imageUrl) ?? undefined
    // デスクトップ（Electrobun）では、詳細（表紙・メニュー・項目）を子ウィンドウで開く。
    // 開いている間は親をスクリムで遮断し、閉じた後に一覧を再取得して
    // 子ウィンドウ内での編集・削除を反映する。
    if (isElectrobun()) {
      const library = calibreRootStore.selectedLibrary
      const book = library?.selectedBook
      if (!library || !book) return
      setDialogScrim(true)
      try {
        await openDialogInNewWindow({
          dialogType: "BookDetailModal",
          params: {
            libraryId: library.id,
            bookId: book.id,
            imageUrl,
            imageHeaders,
            bookTitle: book.metaData?.title ?? "",
          },
          // 編集（960x680）と違い、詳細は表紙＋メニュー＋項目で収まる内容サイズで開く
          width: BOOK_DETAIL_WINDOW_SIZE.width,
          height: BOOK_DETAIL_WINDOW_SIZE.height,
        })
      } finally {
        setDialogScrim(false)
      }
      await onSearch(headerSearchText)
      return
    }
    if (convergenceHook.isLarge) {
      // メニュー操作（変換・編集・OCR・Mihiraki・削除）は詳細モーダル側で組み立てる。
      modal.openModal("BookDetailModal", {
        imageUrl,
        imageHeaders,
        onLinkPress: (query: string) => {
          libraryHook.onSearch(query)
        },
      })
    } else {
      navigation.navigate("BookDetail", {
        imageUrl,
        onLinkPress: (query) => {
          libraryHook.onSearch(query)
        },
        onNavigateToBookOcr: ({ imageUrl: nextImageUrl }) => {
          if (convergenceHook.isLarge) {
            modal.openModal("BookOcrReviewModal", {
              imageUrl: nextImageUrl,
            })
            return
          }

          navigation.navigate("BookOcrReview", {
            imageUrl: nextImageUrl,
          })
        },
      })
    }
  })

  const deleteBookForRow = useLatestCallback(async (bookId: number) => {
    if (!(await selectBookForAction(bookId))) return
    await deleteBookHook.execute(modal)
  })

  const clearBookCacheForRow = useLatestCallback((bookId: number) => {
    modal.openModal("ConfirmModal", {
      titleTx: "modal.cacheClearConfirmModal.title",
      messageTx: "modal.cacheClearConfirmModal.message",
      onOKPress: async () => {
        try {
          const libraryId = calibreRootStore.selectedLibrary?.id
          if (!libraryId) return
          const targetReadingHistories = calibreRootStore.readingHistories.filter((history) => {
            return history.libraryId === libraryId && history.bookId === bookId
          })

          const cachedPathList = targetReadingHistories.flatMap((history) => history.cachedPath)
          calibreRootStore.removeReadingHistoriesByBook(libraryId, bookId)

          await deleteCachedBookImages(cachedPathList)
        } catch (e) {
          modal.closeModal("ConfirmModal")
          modal.openModal("ErrorModal", {
            titleTx: "common.error",
            message: e instanceof Error ? e.message : String(e),
          })
        }
      },
    })
  })

  // 別ウィンドウでの閲覧。本の選択状態は変えない（URL deep-link が別ウィンドウ側で解決する）。
  const openInNewWindowForRow = useLatestCallback((bookId: number) => {
    const library = calibreRootStore.selectedLibrary
    if (!library) return
    const book = library.books.get(bookId.toString())
    if (!book) {
      return
    }
    openViewerInNewWindow({
      modal,
      libraryId: library.id,
      bookId,
      formats: book.metaData?.formats ?? [],
      preferredFormat: settingStore.preferredFormat,
      bookTitle: book.metaData?.title ?? undefined,
    })
  })

  const rowActions = useMemo<LibraryBookRowActions>(
    () => ({
      openBook: openBookForRow,
      downloadBook: downloadBookForRow,
      convertBook: convertBookForRow,
      editBook: editBookForRow,
      runCoverOcr: runCoverOcrForRow,
      openBookDetail: openBookDetailForRow,
      deleteBook: deleteBookForRow,
      clearBookCache: clearBookCacheForRow,
      openInNewWindow: openInNewWindowForRow,
    }),
    [
      clearBookCacheForRow,
      convertBookForRow,
      deleteBookForRow,
      downloadBookForRow,
      editBookForRow,
      openBookDetailForRow,
      openBookForRow,
      openInNewWindowForRow,
      runCoverOcrForRow,
    ],
  )

  const renderItem = useCallback(
    ({ item }: { item: Book }) => {
      const libraryId = selectedLibrary!.id
      const isSelected = libraryHook.isBookSelected(item.id)

      const thumbnailUri = api.getBookThumbnailUrl(item.id, libraryId)
      const imageSource = thumbnailSourceById.get(item.id)?.source ?? {
        uri: thumbnailUri,
        headers: api.getAuthHeaders(thumbnailUri),
      }

      return (
        <LibraryBookRow
          book={item}
          viewMode={viewMode}
          libraryId={libraryId}
          isSelected={isSelected}
          showSelectionDetails={isSelected && libraryHook.selectedBookIds.size === 1}
          source={imageSource}
          readStatus={calibreRootStore.getReadingStatus(libraryId, item.id)}
          readingProgress={readingProgressById.get(item.id) ?? null}
          isCached={cachedBookIds.has(item.id)}
          isSelectionMode={libraryHook.isSelectionMode}
          coverWidth={coverSize.width}
          coverHeight={coverSize.height}
          columnWidths={tableColumnWidths}
          columnVisibility={tableColumnVisibility}
          fieldMetadataList={selectedLibrary?.fieldMetadataList}
          customColumns={customColumns}
          onBookPress={libraryHook.handleBookPress}
          onBookLongPress={libraryHook.enterMultiSelection}
          onMetadataSearch={handleBookMetadataSearch}
          actions={rowActions}
        />
      )
    },
    [
      cachedBookIds,
      calibreRootStore,
      coverSize.height,
      coverSize.width,
      customColumns,
      handleBookMetadataSearch,
      libraryHook.enterMultiSelection,
      libraryHook.handleBookPress,
      libraryHook.isBookSelected,
      libraryHook.isSelectionMode,
      libraryHook.selectedBookIds,
      readingProgressById,
      rowActions,
      selectedLibrary,
      tableColumnVisibility,
      tableColumnWidths,
      thumbnailSourceById,
      viewMode,
    ],
  )

  const onBulkEdit = () => {
    if (libraryHook.selectedBooks.length === 0) return

    if (!convergenceHook.isLarge) {
      navigation.navigate("BulkEdit", {
        bookIds: libraryHook.selectedBooks.map((book) => book.id),
        libraryId: selectedLibrary!.id,
        onComplete: () => {
          libraryHook.clearSelection()
        },
      })
      return
    }

    modal.openModal("BulkEditModal", {
      books: libraryHook.selectedBooks,
      libraryId: selectedLibrary!.id,
      onComplete: () => {
        libraryHook.clearSelection()
      },
    })
  }

  const onBulkDownload = async () => {
    if (libraryHook.selectedBooks.length === 0) return
    await bulkDownloadHook.execute(libraryHook.selectedBooks, selectedLibrary!.id, modal)
  }

  const onBulkDelete = () => {
    if (libraryHook.selectedBookIds.size === 0) return
    modal.openModal("ConfirmModal", {
      titleTx: "modal.bulkDeleteConfirmModal.title",
      messageTx: "modal.bulkDeleteConfirmModal.message",
      onOKPress: async () => {
        try {
          const bookIds = Array.from(libraryHook.selectedBookIds)
          await api.deleteBooks(selectedLibrary!.id, bookIds)
          libraryHook.clearSelection()
          await libraryHook.onSearch()
        } catch (e) {
          modal.openModal("ErrorModal", {
            titleTx: "common.error",
            message: e instanceof Error ? e.message : String(e),
          })
        }
      },
    })
  }

  const onBulkCopyAuthors = async () => {
    if (libraryHook.selectedBooks.length === 0) return
    const allAuthors = new Set<string>()
    for (const book of libraryHook.selectedBooks) {
      for (const author of book.metaData!.authors ?? []) {
        if (author.trim()) {
          allAuthors.add(author.trim())
        }
      }
    }
    const text = Array.from(allAuthors).join(", ")
    if (text && navigator.clipboard) {
      await navigator.clipboard.writeText(text)
    }
  }

  const onBulkCopyTags = async () => {
    if (libraryHook.selectedBooks.length === 0) return
    const allTags = new Set<string>()
    for (const book of libraryHook.selectedBooks) {
      for (const tag of book.metaData!.tags ?? []) {
        if (tag.trim()) {
          allTags.add(tag.trim())
        }
      }
    }
    const text = Array.from(allTags).join(", ")
    if (text && navigator.clipboard) {
      await navigator.clipboard.writeText(text)
    }
  }

  const onBulkPasteAuthors = async () => {
    if (libraryHook.selectedBooks.length === 0) return
    if (!navigator.clipboard) return
    try {
      const text = await navigator.clipboard.readText()
      const newAuthors = text
        .split(/[,;、]/)
        .map((s) => s.trim())
        .filter(Boolean)
      if (newAuthors.length === 0) return

      for (const book of libraryHook.selectedBooks) {
        const existingAuthors = (book.metaData!.authors ?? []).map((a) => a.trim()).filter(Boolean)
        const mergedAuthors = Array.from(new Set([...existingAuthors, ...newAuthors]))
        await book.update(selectedLibrary!.id, { authors: mergedAuthors }, ["authors"])
      }
      if (settingStore.bulkEditAutoRefresh) {
        await libraryHook.onSearch()
      }
    } catch {
      // Clipboard access denied
    }
  }

  const onBulkPasteTags = async () => {
    if (libraryHook.selectedBooks.length === 0) return
    if (!navigator.clipboard) return
    try {
      const text = await navigator.clipboard.readText()
      const newTags = text
        .split(/[,;、]/)
        .map((s) => s.trim())
        .filter(Boolean)
      if (newTags.length === 0) return

      for (const book of libraryHook.selectedBooks) {
        const existingTags = (book.metaData!.tags ?? []).map((t) => t.trim()).filter(Boolean)
        const mergedTags = Array.from(new Set([...existingTags, ...newTags]))
        await book.update(selectedLibrary!.id, { tags: mergedTags }, ["tags"])
      }
      if (settingStore.bulkEditAutoRefresh) {
        await libraryHook.onSearch()
      }
    } catch {
      // Clipboard access denied
    }
  }

  const onBulkExtractSeries = async () => {
    if (libraryHook.selectedBooks.length === 0) return
    const SERIES_PATTERN = /^(.+?)\s+(\d+|[Vv]ol\.?\s*\d+|第\s*\d+\s*巻)$/

    for (const book of libraryHook.selectedBooks) {
      const title = book.metaData!.title?.trim() ?? ""
      const match = title.match(SERIES_PATTERN)
      if (match) {
        const seriesName = match[1].trim()
        const seriesNumber = match[2].trim()
        // Extract numeric value from seriesNumber (e.g., "1", "Vol.2", "第1巻")
        const numMatch = seriesNumber.match(/(\d+)/)
        const seriesIndex = numMatch ? Number(numMatch[1]) : null
        await book.update(selectedLibrary!.id, { series: seriesName, seriesIndex }, [
          "series",
          "seriesIndex",
        ])
      }
    }
    if (settingStore.bulkEditAutoRefresh) {
      await libraryHook.onSearch()
    }
  }

  const LibraryCore = (
    <>
      {libraryHook.isSelectionMode && (
        <SelectionActionBar
          selectedCount={libraryHook.selectedBookIds.size}
          allVisibleSelected={allVisibleBooksSelected}
          onToggleVisibleSelection={() => {
            libraryHook.toggleBooksSelection(visibleBookIds)
          }}
          onBulkEdit={onBulkEdit}
          onBulkDownload={onBulkDownload}
          onBulkDelete={onBulkDelete}
          onBulkCopyAuthors={viewMode === "table" ? onBulkCopyAuthors : undefined}
          onBulkCopyTags={viewMode === "table" ? onBulkCopyTags : undefined}
          onBulkPasteAuthors={viewMode === "table" ? onBulkPasteAuthors : undefined}
          onBulkPasteTags={viewMode === "table" ? onBulkPasteTags : undefined}
          onBulkExtractSeries={viewMode === "table" ? onBulkExtractSeries : undefined}
          onClearSelection={libraryHook.clearSelection}
          toggleVisibleSelectionDisabled={visibleBookIds.length === 0}
        />
      )}
      {selectedLibrary ? (
        <LibraryBookList
          bookList={bookList}
          listRef={listRef}
          renderItem={renderItem}
          numColumns={
            viewMode === "grid"
              ? getGridNumColumns({
                  windowWidth: window.width,
                  coverWidth: coverSize.width,
                  sidebarWidth: convergenceHook.isLarge ? LEFT_SIDE_MENU_WIDTH : 0,
                })
              : 1
          }
          isFocused={isFocused}
          handleListScroll={handleListScroll}
          restoreScrollOffset={restoreScrollOffset}
          onEndReached={async () => {
            if (calibreRootStore.isFetchingMore) return
            await calibreRootStore.searchMoreLibrary()
          }}
          onRefresh={async () => {
            await libraryHook.onSearch()
          }}
          preparing={libraryHook.searching}
          wrapInHorizontalScroll={viewMode === "table"}
          horizontalContentWidth={
            viewMode === "table" ? computeLibraryTableMinWidth(tableColumnWidths) : undefined
          }
          ListHeaderComponent={
            viewMode === "table" && tableFieldLabels ? (
              <LibraryTableHeader
                labels={tableFieldLabels}
                columnWidths={tableColumnWidths}
                columnVisibility={tableColumnVisibility}
                onColumnResize={handleColumnResize}
                onColumnVisibilityChange={handleColumnVisibilityChange}
                customColumns={customColumns}
              />
            ) : undefined
          }
        />
      ) : (
        <LibraryDisconnectedState />
      )}
      {convergenceHook.isLarge ? null : (
        <StaggerContainer
          menusHeight={270}
          menus={
            <>
              <IconButton
                name="filter-variant"
                variant="staggerChild"
                onPress={() => {
                  navigation.navigate("DetailSearch", {
                    initialQuery: selectedLibrary?.searchSetting?.query ?? "",
                    onSearch: (query) => {
                      libraryHook.onSearch(query)
                    },
                  })
                }}
              />
              {libraryActions}
            </>
          }
        />
      )}
    </>
  )

  return (
    <Box flex={1}>
      {convergenceHook.isLarge ? (
        <Box flex={1} flexDirection="row">
          <LeftSideMenu
            onNodePress={async (query) => {
              const start = perfNow()
              perfLog("search", "menu.press", {
                queryLength: query.length,
                query: query.slice(0, 120),
              })
              // クリックは「この検索条件だけで検索」。条件の追加は長押しのみ。
              setItemOperators({})
              setItemCalibreOperators({})
              libraryHook.setHeaderSearchText(query)
              await libraryHook.onSearch(query)
              perfLog("search", "menu.done", {
                queryLength: query.length,
                totalMs: Math.round((perfNow() - start) * 10) / 10,
              })
            }}
            onNodeLongPress={async (query) => {
              // 長押しは既存の検索条件へ追加（選択済みなら解除）
              const nextSelectionState = getNextLeftSideMenuSelectionState({
                currentSearchText: libraryHook.headerSearchText,
                clickedQuery: query,
                itemOperators,
              })

              if (nextSelectionState.shouldResetMenuSettings) {
                setItemCalibreOperators({})
              }

              setItemOperators(nextSelectionState.nextOperators)
              libraryHook.setHeaderSearchText(nextSelectionState.nextQuery)
              await libraryHook.onSearch(nextSelectionState.nextQuery)
            }}
            onItemOperatorChange={async (itemKey, op) => {
              const nextOperators = { ...itemOperators, [itemKey]: op }
              setItemOperators(nextOperators)
              const currentQuery = libraryHook.headerSearchText
              const parts = parseQueryParts(currentQuery)
              const nextQuery = buildQueryFromParts(parts, nextOperators)
              libraryHook.setHeaderSearchText(nextQuery)
              await libraryHook.onSearch(nextQuery)
            }}
            onItemCalibreOperatorChange={async (categoryKey, value, newOp) => {
              const itemKey = buildItemKey(categoryKey, value)
              const oldOp = itemCalibreOperators[itemKey] ?? "="
              setItemCalibreOperators((prev) => ({ ...prev, [itemKey]: newOp }))
              const currentQuery = libraryHook.headerSearchText
              const parts = parseQueryParts(currentQuery)
              const oldNorm = normalizeTagQuery(buildTagQuery(categoryKey, value, oldOp))
              const updatedParts = parts.map((p) =>
                normalizeTagQuery(p) === oldNorm ? buildTagQuery(categoryKey, value, newOp) : p,
              )
              if (updatedParts.some((p, i) => p !== parts[i])) {
                const nextQuery = buildQueryFromParts(updatedParts, itemOperators)
                libraryHook.setHeaderSearchText(nextQuery)
                await libraryHook.onSearch(nextQuery)
              }
            }}
            tagBrowser={selectedLibrary?.tagBrowser ?? []}
            busy={libraryHook.searching}
            itemOperators={itemOperators}
            itemCalibreOperators={itemCalibreOperators}
            selectedNames={getLeftSideMenuSelectedNames(libraryHook.headerSearchText)}
          />
          <Box flex={1}>{LibraryCore}</Box>
        </Box>
      ) : (
        LibraryCore
      )}
      {/* ダイアログ（編集・詳細）を子ウィンドウ（Electrobun）で開いている間、親への操作を遮断する */}
      {dialogScrim ? (
        <View pointerEvents="auto" style={styles.dialogScrim} testID="dialogScrim" />
      ) : null}
    </Box>
  )
})

const styles = StyleSheet.create({
  dialogScrim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
    zIndex: 10,
  },
})
