import {
  BookImageItem,
  BookListItem,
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
import { useBulkDownloadBooks } from "@/hooks/useBulkDownloadBooks"
import { useConvergence } from "@/hooks/useConvergence"
import { useDeleteBook } from "@/hooks/useDeleteBook"
import { useDownloadBook } from "@/hooks/useDownloadBook"
import { useElectrobunModal } from "@/hooks/useElectrobunModal"
import { useOpenViewer } from "@/hooks/useOpenViewer"
import { useStores } from "@/models"
import type { Book } from "@/models/calibre"
import type { ApppNavigationProp } from "@/navigators/types"
import { api } from "@/services/api"
import { deleteCachedBookImages } from "@/utils/bookImageCache"
import { getGridCoverSize, getGridNumColumns } from "@/utils/coverSize"
import { getNextLibraryViewMode, normalizeLibraryViewMode } from "@/utils/libraryViewMode"
import { canEditWithMihiraki, openMihirakiEdit } from "@/utils/openMihirakiEdit"
import { perfLog, perfNow } from "@/utils/perf"
import { useIsFocused, useNavigation } from "@react-navigation/native"
import { observer } from "mobx-react-lite"
import type React from "react"
import { type FC, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  useWindowDimensions,
} from "react-native"
import { LibraryBookList } from "./LibraryBookList"
import { LibraryDisconnectedState } from "./LibraryDisconnectedState"
import {
  DEFAULT_LIBRARY_TABLE_COLUMN_WIDTHS,
  type LibraryTableColumnKey,
  type LibraryTableColumnWidths,
  LibraryTableHeader,
  LibraryTableItem,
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
  convergenceHook: ReturnType<typeof useConvergence>
  libraryHook: ReturnType<typeof useLibrary>
  selectedLibrary: ReturnType<typeof useStores>["calibreRootStore"]["selectedLibrary"]
  settingStore: ReturnType<typeof useStores>["settingStore"]
  onSort: (sortKey: string) => void
  onSelectVirtualLibrary: (vl: string | null) => Promise<void>
}

const LibrarySearchHeader = observer(
  ({
    convergenceHook,
    libraryHook,
    selectedLibrary,
    settingStore,
    onSort,
    onSelectVirtualLibrary,
  }: LibrarySearchHeaderProps) => {
    const modal = useElectrobunModal()
    const [draftText, setDraftText] = useState(libraryHook.headerSearchText)

    // Only sync draft text when headerSearchText changes externally (e.g., after search)
    // Use a ref to track previous value and avoid resetting on every render
    const prevHeaderTextRef = useRef(libraryHook.headerSearchText)

    useEffect(() => {
      if (prevHeaderTextRef.current !== libraryHook.headerSearchText) {
        setDraftText(libraryHook.headerSearchText)
        prevHeaderTextRef.current = libraryHook.headerSearchText
      }
    }, [libraryHook.headerSearchText])

    return (
      <HStack alignItems="center" flex={1} pl={convergenceHook.isLarge ? "$48" : 0} space="sm">
        <Box flex={1} minWidth={0} maxWidth={convergenceHook.isLarge ? 700 : undefined}>
          <SearchInputField
            value={draftText}
            onChangeText={(text) => {
              setDraftText(text)
              libraryHook.setHeaderSearchText(text)
            }}
            onSubmit={(text) => {
              // Apply completion at search time to avoid interfering with IME
              const withParam = libraryHook.completeSearchParameter(text)
              const withOperator = libraryHook.completeOperator(withParam)
              libraryHook.setHeaderSearchText(withOperator)
              libraryHook.onSearch(withOperator)
            }}
            suggestions={libraryHook.getSearchSuggestions()}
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
            showSaveLabel={convergenceHook.isLarge}
            onLoadSearch={(entry) => {
              void libraryHook.applySavedSearch(entry)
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
            void libraryHook.applySavedSearch(entry)
          }}
          onManageSavedSearches={() => {
            modal.openModal("SavedSearchManagerModal", {})
          }}
          isLargeScreen={convergenceHook.isLarge}
        />
        <SortMenu
          selectedSort={selectedLibrary?.searchSetting?.sort ?? undefined}
          selectedSortOrder={selectedLibrary?.searchSetting?.sortOrder ?? undefined}
          field={selectedLibrary?.sortField}
          onSortChange={onSort}
          isLargeScreen={convergenceHook.isLarge}
        />
      </HStack>
    )
  },
)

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
  const handleToggleViewMode = () => {
    settingStore.setLibraryViewMode(
      getNextLibraryViewMode(viewMode, canUseTableMode),
      convergenceHook.isLarge,
    )
  }

  const openViewerHook = useOpenViewer()
  const deleteBookHook = useDeleteBook()
  const downloadBookHook = useDownloadBook()
  const bulkDownloadHook = useBulkDownloadBooks()
  const libraryHook = useLibrary()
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
  const tableColumnWidths: LibraryTableColumnWidths = {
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
  }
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

  const thumbnailSourceById = buildThumbnailSourceCache({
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
  })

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
  }, [libraryHook, selectedLibrary?.searchSetting?.query])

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

  const libraryActions = (
    <LibraryActions
      viewMode={viewMode}
      onToggleViewMode={handleToggleViewMode}
      onUploadFile={libraryHook.onUploadFile}
      navigation={navigation}
    />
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
          convergenceHook={convergenceHook}
          libraryHook={libraryHook}
          selectedLibrary={selectedLibrary}
          settingStore={settingStore}
          onSort={libraryHook.onSort}
          onSelectVirtualLibrary={libraryHook.onSelectVirtualLibrary}
        />
      ),
      headerRight: convergenceHook.isLarge
        ? () => {
            return <HStack space="sm">{libraryActions}</HStack>
          }
        : undefined,
    })
  }, [convergenceHook.isLarge, libraryHook, libraryActions, navigation, selectedLibrary, viewMode])

  const renderItem = useCallback(
    ({ item }: { item: Book }) => {
      const hasReadingHistory = cachedBookIds.has(item.id)
      const readingProgress = readingProgressById.get(item.id) ?? null
      const isSelected = libraryHook.isBookSelected(item.id)
      const showSingleSelectionDetails = isSelected && libraryHook.selectedBookIds.size === 1
      const readStatus = calibreRootStore.getReadingStatus(selectedLibrary!.id, item.id)

      const thumbnailUri = api.getBookThumbnailUrl(item.id, selectedLibrary!.id)
      const imageSource = thumbnailSourceById.get(item.id)?.source ?? {
        uri: thumbnailUri,
        headers: api.getAuthHeaders(thumbnailUri),
      }
      const imageUrl = imageSource.uri
      const ocrImageUrl = api.getBookThumbnailUrl(item.id, selectedLibrary!.id, "1200x1600")
      // 表示中のリストが検索結果の更新で古くなっている場合、books に存在しない ID を
      // selectedBook に設定すると MST の参照解決で落ちる。再取得してから再試行する。
      const selectBookForAction = async (bookId: number) => {
        const library = calibreRootStore.selectedLibrary
        if (!library) return false
        if (library.setBook(bookId)) return true

        await calibreRootStore.searchLibrary(settingStore.booksPerPage)
        return calibreRootStore.selectedLibrary?.setBook(bookId) ?? false
      }
      const handleBookMetadataSearch = async (query: string) => {
        libraryHook.setHeaderSearchText(query)
        await libraryHook.onSearch(query)
      }

      const onOpenBook = async () => {
        if (!(await selectBookForAction(item.id))) return
        await openViewerHook.execute(modal)
      }

      const onDownloadBook = async () => {
        if (!(await selectBookForAction(item.id))) return
        await downloadBookHook.execute(modal)
      }

      const onConvertBook = async () => {
        if (!(await selectBookForAction(item.id))) return
        const book = calibreRootStore.selectedLibrary?.selectedBook
        if (!book?.metaData?.formats?.length) {
          return
        }
        modal.openModal("BookConvertModal", { imageUrl })
      }

      const onEditBook = async () => {
        if (!(await selectBookForAction(item.id))) return
        if (convergenceHook.isLarge) {
          modal.openModal("BookEditModal", {
            imageUrl: imageUrl,
            imageHeaders: imageSource.headers,
          })
        } else {
          navigation.navigate("BookEdit", {
            imageUrl: imageUrl,
            imageHeaders: imageSource.headers,
          })
        }
      }

      const onRunCoverOcr = async () => {
        if (!(await selectBookForAction(item.id))) return
        if (convergenceHook.isLarge) {
          modal.openModal("BookOcrReviewModal", {
            imageUrl: ocrImageUrl,
          })
          return
        }

        navigation.navigate("BookOcrReview", {
          imageUrl: ocrImageUrl,
        })
      }

      const onOpenBookDetail = async () => {
        if (!(await selectBookForAction(item.id))) return
        if (convergenceHook.isLarge) {
          const selectedBook = calibreRootStore.selectedLibrary?.selectedBook
          modal.openModal("BookDetailModal", {
            imageUrl: imageUrl,
            onLinkPress: (query) => {
              libraryHook.onSearch(query)
            },
            onEditWithMihiraki:
              selectedBook && canEditWithMihiraki(selectedBook.metaData?.formats ?? [])
                ? () =>
                    openMihirakiEdit({
                      modal,
                      libraryId: calibreRootStore.selectedLibrary!.id,
                      bookId: selectedBook.id,
                      formats: selectedBook.metaData?.formats ?? [],
                      bookTitle: selectedBook.metaData?.title ?? "",
                    })
                : undefined,
          })
        } else {
          navigation.navigate("BookDetail", {
            imageUrl: imageUrl,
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
      }

      const onDeleteBook = async () => {
        if (!(await selectBookForAction(item.id))) return
        await deleteBookHook.execute(modal)
      }

      const onClearBookCache = () => {
        modal.openModal("ConfirmModal", {
          titleTx: "modal.cacheClearConfirmModal.title",
          messageTx: "modal.cacheClearConfirmModal.message",
          onOKPress: async () => {
            try {
              const targetReadingHistories = calibreRootStore.readingHistories.filter((history) => {
                return history.libraryId === selectedLibrary!.id && history.bookId === item.id
              })

              const cachedPathList = targetReadingHistories.flatMap((history) => history.cachedPath)
              calibreRootStore.removeReadingHistoriesByBook(selectedLibrary!.id, item.id)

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
      }

      const detailMenuProps = {
        onOpenBook: onOpenBook,
        onDownloadBook: onDownloadBook,
        onOpenBookDetail: onOpenBookDetail,
        onConvertBook: onConvertBook,
        onEditBook: onEditBook,
        onRunCoverOcr: onRunCoverOcr,
        onDeleteBook: onDeleteBook,
      }

      if (viewMode === "list") {
        return (
          <BookListItem
            book={item}
            source={imageSource}
            readStatus={readStatus}
            readingProgress={readingProgress ?? undefined}
            isCached={hasReadingHistory}
            isSelected={isSelected}
            onPress={() => libraryHook.handleBookPress(item.id)}
            onLongPress={() => libraryHook.enterMultiSelection(item.id)}
            onAuthorPress={
              libraryHook.isSelectionMode
                ? undefined
                : (author) => {
                    void handleBookMetadataSearch(buildTagQuery("authors", author))
                  }
            }
            detailMenuProps={detailMenuProps}
            showSelectionActions={showSingleSelectionDetails}
          />
        )
      }

      if (viewMode === "table") {
        return (
          <LibraryTableItem
            book={item}
            source={imageSource}
            libraryId={selectedLibrary!.id}
            isSelected={isSelected}
            columnWidths={tableColumnWidths}
            columnVisibility={tableColumnVisibility}
            showSelectionActions={showSingleSelectionDetails}
            detailMenuProps={detailMenuProps}
            fieldMetadataList={selectedLibrary!.fieldMetadataList}
            customColumns={customColumns}
            onPress={() => libraryHook.handleBookPress(item.id)}
            onLongPress={() => {
              libraryHook.enterMultiSelection(item.id)
            }}
          />
        )
      }

      return (
        <BookImageItem
          source={imageSource}
          coverWidth={coverSize.width}
          coverHeight={coverSize.height}
          showCachedIcon={hasReadingHistory}
          onCachedIconPress={onClearBookCache}
          readingProgress={readingProgress}
          readStatus={readStatus}
          onPress={async () => {
            libraryHook.handleBookPress(item.id)
          }}
          onLongPress={() => libraryHook.enterMultiSelection(item.id)}
          onOpenBookDetail={onOpenBookDetail}
          hoverSearchMetadata={{
            authors: [...item.metaData!.authors],
            series: item.metaData!.series,
            tags: [...item.metaData!.tags],
            formats: [...item.metaData!.formats],
          }}
          onHoverSearchPress={(query) => {
            void handleBookMetadataSearch(query)
          }}
          detailMenuProps={detailMenuProps}
          selected={isSelected}
          showSelectionDetails={showSingleSelectionDetails}
        />
      )
    },
    [
      selectedLibrary,
      openViewerHook,
      deleteBookHook,
      downloadBookHook,
      libraryHook,
      convergenceHook,
      modal,
      navigation,
      cachedBookIds,
      readingProgressById,
      thumbnailSourceById,
      viewMode,
      coverSize,
      calibreRootStore,
      settingStore,
      tableColumnWidths,
      tableColumnVisibility,
      customColumns,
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
            // TEMP DIAGNOSTIC: Track onEndReached calls
            console.log(
              JSON.stringify({
                tag: "LibraryScreen-onEndReached",
                isFetchingMore: calibreRootStore.isFetchingMore,
                totalNum: calibreRootStore.selectedLibrary?.searchSetting?.totalNum,
                offset: calibreRootStore.selectedLibrary?.searchSetting?.offset,
                bookListLength: bookList.length,
              }),
            )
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

  return convergenceHook.isLarge ? (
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
  )
})
