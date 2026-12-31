import { BookImageItem, BookListItem } from "@/components"
import type { BookDetailMenuProps } from "@/components"
import { buildTagQuery } from "@/components/LeftSideMenu/leftSideMenuQuery"
import type { Book, FieldMetadataMap } from "@/models/calibre"
import { api } from "@/services/api"
import { canOpenViewerInNewWindow } from "@/utils/openViewerInNewWindow"
import { observer } from "mobx-react-lite"
import { memo, useCallback, useMemo } from "react"
import {
  type CustomColumn,
  type LibraryTableColumnVisibility,
  type LibraryTableColumnWidths,
  LibraryTableItem,
} from "./LibraryTableItem"
import type { ThumbnailImageSource } from "./buildThumbnailSourceCache"

export type LibraryBookViewMode = "grid" | "list" | "table"

/**
 * 行から呼ぶ操作群。LibraryScreen 側で useLatestCallback により参照を固定する。
 * memo 化した行に毎レンダー新しい関数を渡すと全行が再レンダーされるため。
 */
export type LibraryBookRowActions = {
  openBook: (bookId: number) => Promise<void>
  downloadBook: (bookId: number) => Promise<void>
  convertBook: (bookId: number, imageUrl: string) => Promise<void>
  editBook: (
    bookId: number,
    imageUrl: string,
    imageHeaders: Record<string, string> | undefined,
  ) => Promise<void>
  runCoverOcr: (bookId: number, imageUrl: string) => Promise<void>
  openBookDetail: (bookId: number, imageUrl: string) => Promise<void>
  deleteBook: (bookId: number) => Promise<void>
  clearBookCache: (bookId: number) => void
  /** デスクトップ（Electrobun）のみ: Viewer を別ウィンドウで開く */
  openInNewWindow: (bookId: number) => void
}

export type LibraryBookRowProps = {
  book: Book
  viewMode: LibraryBookViewMode
  libraryId: string
  isSelected: boolean
  /** 単一選択中だけ true。選択アクション（アイコン列）を出す条件。 */
  showSelectionDetails: boolean
  source: ThumbnailImageSource
  readStatus: "reading" | "finished" | null
  readingProgress: number | null
  isCached: boolean
  isSelectionMode: boolean
  coverWidth: number
  coverHeight: number
  columnWidths: LibraryTableColumnWidths
  columnVisibility: LibraryTableColumnVisibility
  fieldMetadataList: FieldMetadataMap | undefined
  customColumns: CustomColumn[]
  onBookPress: (bookId: number) => void
  onBookLongPress: (bookId: number) => void
  onMetadataSearch: (query: string) => Promise<void>
  actions: LibraryBookRowActions
}

/**
 * 一覧の1行。選択状態が変わった行だけが再レンダーされるよう memo で包み、
 * 行ごとのコールバックとメニュー props は item 単位で固定する。
 */
export const LibraryBookRow = memo(
  observer(function LibraryBookRow({
    book,
    viewMode,
    libraryId,
    isSelected,
    showSelectionDetails,
    source,
    readStatus,
    readingProgress,
    isCached,
    isSelectionMode,
    coverWidth,
    coverHeight,
    columnWidths,
    columnVisibility,
    fieldMetadataList,
    customColumns,
    onBookPress,
    onBookLongPress,
    onMetadataSearch,
    actions,
  }: LibraryBookRowProps) {
    const bookId = book.id
    const meta = book.metaData

    const handlePress = useCallback(() => {
      onBookPress(bookId)
    }, [bookId, onBookPress])

    const handleImagePress = useCallback(async () => {
      handlePress()
    }, [handlePress])

    const handleLongPress = useCallback(() => {
      onBookLongPress(bookId)
    }, [bookId, onBookLongPress])

    const handleAuthorPress = useMemo(() => {
      if (isSelectionMode) return undefined
      return (author: string) => {
        void onMetadataSearch(buildTagQuery("authors", author))
      }
    }, [isSelectionMode, onMetadataSearch])

    const handleHoverSearchPress = useCallback(
      (query: string) => {
        void onMetadataSearch(query)
      },
      [onMetadataSearch],
    )

    const handleCachedIconPress = useCallback(() => {
      actions.clearBookCache(bookId)
    }, [actions, bookId])

    const ocrImageUrl = api.getBookThumbnailUrl(bookId, libraryId, "1200x1600")
    const { uri: imageUrl, headers: imageHeaders } = source

    const detailMenuProps = useMemo<BookDetailMenuProps>(
      () => ({
        onOpenBook: () => actions.openBook(bookId),
        onDownloadBook: () => {
          void actions.downloadBook(bookId)
        },
        onConvertBook: () => {
          void actions.convertBook(bookId, imageUrl)
        },
        onEditBook: () => {
          void actions.editBook(bookId, imageUrl, imageHeaders)
        },
        onRunCoverOcr: () => {
          void actions.runCoverOcr(bookId, ocrImageUrl)
        },
        onOpenBookDetail: () => {
          void actions.openBookDetail(bookId, imageUrl)
        },
        onDeleteBook: () => {
          void actions.deleteBook(bookId)
        },
        onOpenInNewWindow: canOpenViewerInNewWindow()
          ? () => actions.openInNewWindow(bookId)
          : undefined,
      }),
      [actions, bookId, imageHeaders, imageUrl, ocrImageUrl],
    )

    if (viewMode === "list") {
      return (
        <BookListItem
          book={book}
          source={source}
          readStatus={readStatus}
          readingProgress={readingProgress ?? undefined}
          isCached={isCached}
          isSelected={isSelected}
          onPress={handlePress}
          onLongPress={handleLongPress}
          onAuthorPress={handleAuthorPress}
          detailMenuProps={detailMenuProps}
          showSelectionActions={showSelectionDetails}
        />
      )
    }

    if (viewMode === "table") {
      return (
        <LibraryTableItem
          book={book}
          source={source}
          libraryId={libraryId}
          isSelected={isSelected}
          columnWidths={columnWidths}
          columnVisibility={columnVisibility}
          showSelectionActions={showSelectionDetails}
          detailMenuProps={detailMenuProps}
          fieldMetadataList={fieldMetadataList}
          customColumns={customColumns}
          onPress={handlePress}
          onLongPress={handleLongPress}
        />
      )
    }

    return (
      <BookImageItem
        source={source}
        coverWidth={coverWidth}
        coverHeight={coverHeight}
        showCachedIcon={isCached}
        onCachedIconPress={handleCachedIconPress}
        readingProgress={readingProgress}
        readStatus={readStatus}
        onPress={handleImagePress}
        onLongPress={handleLongPress}
        onOpenBookDetail={detailMenuProps.onOpenBookDetail}
        hoverSearchMetadata={{
          authors: meta ? [...meta.authors] : [],
          series: meta?.series,
          tags: meta ? [...meta.tags] : [],
          formats: meta ? [...meta.formats] : [],
        }}
        onHoverSearchPress={handleHoverSearchPress}
        detailMenuProps={detailMenuProps}
        selected={isSelected}
        showSelectionDetails={showSelectionDetails}
      />
    )
  }),
)
