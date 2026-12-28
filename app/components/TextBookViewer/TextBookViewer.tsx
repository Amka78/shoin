import { GradientBackground, PageManager, ViewerHeader } from "@/components"
import { AnnotationPanel } from "@/components/AnnotationPanel"
import { useElectrobunModal } from "@/hooks/useElectrobunModal"
import { toggleWebFullscreen, useViewerKeyboardShortcuts } from "@/hooks/useViewerKeyboardShortcuts"
import { observer } from "mobx-react-lite"
import { useStores } from "@/models"
import type { Annotation } from "@/models/calibre"
import type { ApppNavigationProp } from "@/navigators/types"
import { useAnnotations } from "@/screens/ViewerScreen/useAnnotations"
import type { useViewer } from "@/screens/ViewerScreen/useViewer"
import { usePalette } from "@/theme"
import type { BookReadingStyleType } from "@/type/types"
import { exitViewerOrGoBack } from "@/utils/viewerWindow"
import { useNavigation } from "@react-navigation/native"
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Platform, Share, StyleSheet, View } from "react-native"
import { TextBookSpine } from "./TextBookSpine"
import {
  buildSpinePageOffsets,
  estimateSpinePageCounts,
  mapDisplayPageToSpineLocation,
  mapSpineLocationToDisplayPage,
  normalizeDisplayPageForReadingStyle,
  normalizeStoredSpinePageCounts,
} from "./pagination"

const isFacingReadingStyle = (readingStyle: BookReadingStyleType) => {
  return readingStyle === "facingPage" || readingStyle === "facingPageWithTitle"
}

// 表示ページが属する見開き（スプレッド）グループ。見開きでは 2 つの表示ページ（例: 6 と 7）
// が同じスプレッドに載るため、webview が「スプレッドの左端ページ」を報告して表示ページが
// 1つ前の値（例: 6）になっても、同じスプレッド内なら巻き戻し扱いしない根拠に使う。
const getFacingSpreadGroup = (readingStyle: BookReadingStyleType, page: number) => {
  if (readingStyle === "facingPageWithTitle") {
    return page === 0 ? -1 : Math.floor(page / 2)
  }
  return Math.floor(page / 2)
}

type TextBookViewerProps = {
  viewerHook: ReturnType<typeof useViewer>
  getAuthHeader?: (path: string) => Record<string, string> | undefined
  seriesInfo?: import("@/components/ViewerHeader/ViewerHeader").SeriesNavigationInfo | null
  onPreviousSeriesBook?: () => void
  onNextSeriesBook?: () => void
}

export const TextBookViewer = observer(function TextBookViewer({
  getAuthHeader,
  viewerHook,
  seriesInfo,
  onPreviousSeriesBook,
  onNextSeriesBook,
}: TextBookViewerProps) {
  const palette = usePalette()
  const navigation = useNavigation<ApppNavigationProp>()
  const modal = useElectrobunModal()
  const { settingStore } = useStores()
  const { annotations, addBookmark, addHighlight, deleteAnnotation, exportAnnotationsAsMarkdown } =
    useAnnotations()
  const [showAnnotationPanel, setShowAnnotationPanel] = useState(false)
  const [currentDisplayPage, setCurrentDisplayPage] = useState(0)
  const [spinePageCounts, setSpinePageCounts] = useState<number[]>([])
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null)
  const [pendingAnchorSpineIndex, setPendingAnchorSpineIndex] = useState<number | null>(null)
  const [pendingResumeLocation, setPendingResumeLocation] = useState(viewerHook.resumeSpineLocation)
  const [autoPageTurning, setAutoPageTurning] = useState(false)
  const [autoPageTurnIntervalMs, setAutoPageTurnIntervalMs] = useState(
    settingStore.autoPageTurnIntervalMs,
  )
  const spinePageCountsRef = useRef<number[]>([])

  const selectedBook = viewerHook.selectedBook
  const selectedLibrary = viewerHook.selectedLibrary

  const spinePaths: string[] = selectedBook ? Array.from(selectedBook.path) : []
  const spineContentLengths: number[] = selectedBook
    ? Array.from(selectedBook.spineItemLengths)
    : []
  const totalSpines = spinePaths.length
  const estimatedSpinePageCounts = useMemo(
    () => estimateSpinePageCounts(totalSpines, spinePageCounts, spineContentLengths),
    [spineContentLengths, spinePageCounts, totalSpines],
  )
  const { totalPages } = useMemo(
    () => buildSpinePageOffsets(totalSpines, estimatedSpinePageCounts),
    [estimatedSpinePageCounts, totalSpines],
  )
  const normalizedDisplayPage = normalizeDisplayPageForReadingStyle(
    currentDisplayPage,
    totalPages,
    viewerHook.readingStyle,
  )
  const currentLocation = useMemo(
    () =>
      mapDisplayPageToSpineLocation(normalizedDisplayPage, totalSpines, estimatedSpinePageCounts),
    [estimatedSpinePageCounts, normalizedDisplayPage, totalSpines],
  )
  const currentSpineIndex = currentLocation.spineIndex
  const currentPageInSpine = currentLocation.pageInSpine
  const currentSpinePath = spinePaths[currentSpineIndex]
  const currentSpineAnnotations = annotations
    .filter((annotation) => annotation.spineIndex === currentSpineIndex)
    .map((annotation) => ({
      uuid: annotation.uuid,
      highlightedText: annotation.highlightedText ?? null,
      styleWhich: annotation.styleWhich ?? null,
    }))
  const reverse =
    viewerHook.pageDirection === "left" && viewerHook.readingStyle !== "verticalScroll"
  const facingPage = isFacingReadingStyle(viewerHook.readingStyle)
  const facingSecondPageExists =
    facingPage &&
    (viewerHook.readingStyle !== "facingPageWithTitle" || normalizedDisplayPage > 0) &&
    normalizedDisplayPage + 1 < totalPages

  useEffect(() => {
    spinePageCountsRef.current = spinePageCounts
  }, [spinePageCounts])

  // useViewer は textSpinePageCounts を毎レンダー別配列で返し、ページ数を実測する
  // たびに内容も変わる。これを初期位置の再適用の条件にすると、ページ送りのたびに
  // initialPage へ巻き戻って改ページできなくなる。保存値の同期と初期位置の適用を
  // 分け、初期位置は「前回適用した値」との比較で判定する。
  useEffect(() => {
    const storedPageCounts = viewerHook.textSpinePageCounts
    if (!storedPageCounts) {
      return
    }

    setSpinePageCounts((previous) => {
      const unchanged =
        previous.length === storedPageCounts.length &&
        previous.every((pageCount, index) => pageCount === storedPageCounts[index])
      return unchanged ? previous : storedPageCounts
    })
  }, [viewerHook.textSpinePageCounts])

  const resumeLocationKey = viewerHook.resumeSpineLocation
    ? `${viewerHook.resumeSpineLocation.spineIndex}:${viewerHook.resumeSpineLocation.progressInSpine}`
    : ""
  const initialLocationKey = `${selectedBook?.id ?? ""}|${
    viewerHook.initialPage
  }|${resumeLocationKey}`
  const appliedInitialLocationRef = useRef<string | null>(null)

  useEffect(() => {
    if (appliedInitialLocationRef.current === initialLocationKey) {
      return
    }

    appliedInitialLocationRef.current = initialLocationKey
    setCurrentDisplayPage(viewerHook.initialPage)
    setPendingAnchor(null)
    setPendingAnchorSpineIndex(null)
    setPendingResumeLocation(viewerHook.resumeSpineLocation)
  }, [initialLocationKey, viewerHook.initialPage, viewerHook.resumeSpineLocation])

  useEffect(() => {
    if (!selectedBook || totalSpines <= 0) {
      return
    }

    void viewerHook.onPageChange(
      normalizedDisplayPage,
      totalPages,
      normalizeStoredSpinePageCounts(totalSpines, spinePageCountsRef.current),
      {
        spineIndex: currentLocation.spineIndex,
        pageInSpine: currentLocation.pageInSpine,
        estimatedSpinePageCounts,
      },
    )
  }, [
    currentLocation.pageInSpine,
    currentLocation.spineIndex,
    estimatedSpinePageCounts,
    normalizedDisplayPage,
    selectedBook,
    totalPages,
    totalSpines,
    viewerHook,
  ])

  useEffect(() => {
    if (normalizedDisplayPage >= Math.max(totalPages - 1, 0)) {
      viewerHook.onLastPage()
    }
  }, [normalizedDisplayPage, totalPages, viewerHook])

  const navigateToDisplayPage = useCallback(
    (page: number) => {
      const nextPage = normalizeDisplayPageForReadingStyle(
        page,
        totalPages,
        viewerHook.readingStyle,
      )
      setCurrentDisplayPage(nextPage)
    },
    [totalPages, viewerHook.readingStyle],
  )

  const navigateDirection = useCallback(
    (direction: "next" | "previous") => {
      if (totalPages <= 0) {
        return
      }

      let step = 1
      if (viewerHook.readingStyle === "facingPage") {
        step = 2
      } else if (viewerHook.readingStyle === "facingPageWithTitle") {
        if (direction === "next") {
          step = normalizedDisplayPage === 0 ? 1 : 2
        } else {
          step = normalizedDisplayPage <= 1 ? 1 : 2
        }
      }

      navigateToDisplayPage(normalizedDisplayPage + (direction === "next" ? step : -step))
    },
    [navigateToDisplayPage, normalizedDisplayPage, totalPages, viewerHook.readingStyle],
  )

  useEffect(() => {
    if (!autoPageTurning || totalPages <= 0 || normalizedDisplayPage >= totalPages - 1) {
      return undefined
    }

    const timeoutId = setTimeout(() => {
      navigateDirection("next")
    }, autoPageTurnIntervalMs)

    return () => {
      clearTimeout(timeoutId)
    }
  }, [
    autoPageTurnIntervalMs,
    autoPageTurning,
    navigateDirection,
    normalizedDisplayPage,
    totalPages,
  ])

  const handleShowToc = useCallback(() => {
    const toc = viewerHook.toc
    if (!toc) return

    modal.openModal("TocModal", {
      toc,
      onNavigate: (dest: string) => {
        const page = viewerHook.goToTocEntry(dest)
        const [, fragment] = dest.split("#", 2)
        const displayPage = mapSpineLocationToDisplayPage(
          { spineIndex: page, pageInSpine: 0 },
          totalSpines,
          estimatedSpinePageCounts,
        )
        setPendingAnchor(fragment || null)
        setPendingAnchorSpineIndex(page)
        navigateToDisplayPage(displayPage)
      },
    })
  }, [estimatedSpinePageCounts, modal, navigateToDisplayPage, totalSpines, viewerHook])

  const handleShowReadingSettings = useCallback(() => {
    modal.openModal("ReadingSettingsModal", {
      autoPageTurnIntervalMs,
      onAutoPageTurnIntervalChange: (intervalMs) => {
        const normalizedIntervalMs = Math.max(100, Math.floor(intervalMs))
        settingStore.setAutoPageTurnIntervalMs(normalizedIntervalMs)
        setAutoPageTurnIntervalMs(normalizedIntervalMs)
      },
    })
  }, [autoPageTurnIntervalMs, modal, settingStore])

  // ヘッダーの「しおり追加」ボタンとキーボードショートカット（b）で共用する
  const handleAddBookmark = useCallback(() => {
    modal.openModal("AnnotationModal", {
      onSave: async ({ notes }) => {
        await addBookmark(
          {
            spineIndex: currentSpineIndex,
            displayPage: normalizedDisplayPage,
            totalPages,
            spineName: currentSpinePath,
          },
          notes || undefined,
        )
      },
    })
  }, [addBookmark, currentSpineIndex, currentSpinePath, modal, normalizedDisplayPage, totalPages])

  const handleCloseMenu = useCallback(() => {
    if (viewerHook.showMenu) {
      viewerHook.onManageMenu()
    }
  }, [viewerHook])

  // キーボードショートカット（web / デスクトップ向け）。ページ方向に応じて矢印キーの意味を反転する。
  // 注釈パネル表示中はページ送り系キー（←/→/Space/Home/End）だけ無効化する。
  useViewerKeyboardShortcuts(
    {
      onNavigate: navigateDirection,
      onGoToFirstPage: () => navigateToDisplayPage(0),
      onGoToLastPage: () => navigateToDisplayPage(totalPages - 1),
      onToggleMenu: viewerHook.onManageMenu,
      onCloseMenu: handleCloseMenu,
      onOpenToc: viewerHook.toc ? handleShowToc : undefined,
      onToggleFullscreen: toggleWebFullscreen,
      onToggleAnnotationPanel: () => setShowAnnotationPanel((prev) => !prev),
      onAddBookmark: handleAddBookmark,
      onToggleAutoPageTurning: () => setAutoPageTurning((prev) => !prev),
    },
    {
      navigationEnabled: !showAnnotationPanel,
      pageDirection: viewerHook.pageDirection,
    },
  )

  const handleTextSelection = useCallback(
    (text: string) => {
      modal.openModal("AnnotationModal", {
        selectedText: text,
        onSave: async ({ text: selectedText, notes, styleWhich }) => {
          await addHighlight(
            {
              spineIndex: currentSpineIndex,
              displayPage: normalizedDisplayPage,
              totalPages,
              spineName: currentSpinePath,
            },
            selectedText ?? text,
            notes || undefined,
            styleWhich,
          )
        },
      })
    },
    [addHighlight, currentSpineIndex, currentSpinePath, modal, normalizedDisplayPage, totalPages],
  )

  const handleTapNavigate = useCallback(
    ({ width, x }: { x: number; y: number; width: number; height: number }) => {
      if (viewerHook.showMenu) {
        viewerHook.onManageMenu()
        return
      }

      if (!facingPage) {
        navigateDirection("next")
        return
      }

      const tappedLeftHalf = x < width / 2
      const direction =
        viewerHook.pageDirection === "left"
          ? tappedLeftHalf
            ? "next"
            : "previous"
          : tappedLeftHalf
            ? "previous"
            : "next"

      navigateDirection(direction)
    },
    [facingPage, navigateDirection, viewerHook],
  )

  const handlePaginationChange = useCallback(
    ({
      currentPage,
      totalPages: nextSpinePageCount,
    }: { currentPage: number; totalPages: number }) => {
      const normalizedSpinePageCount = Math.max(1, Math.floor(nextSpinePageCount))
      const previousCounts = spinePageCountsRef.current
      const previousSpinePageCount = previousCounts[currentSpineIndex]
      const nextCounts =
        previousSpinePageCount === normalizedSpinePageCount
          ? previousCounts
          : (() => {
              const updatedCounts = [...previousCounts]
              updatedCounts[currentSpineIndex] = normalizedSpinePageCount
              return updatedCounts
            })()

      if (nextCounts !== previousCounts) {
        spinePageCountsRef.current = nextCounts
        setSpinePageCounts(nextCounts)
      }

      const nextEstimatedCounts = estimateSpinePageCounts(
        totalSpines,
        nextCounts,
        spineContentLengths,
      )
      let resolvedPageInSpine = currentPage

      if (pendingResumeLocation?.spineIndex === currentSpineIndex) {
        resolvedPageInSpine = Math.max(
          0,
          Math.min(
            Math.round(
              pendingResumeLocation.progressInSpine * Math.max(normalizedSpinePageCount - 1, 0),
            ),
            normalizedSpinePageCount - 1,
          ),
        )
        setPendingResumeLocation(null)
      }

      const nextDisplayPage = mapSpineLocationToDisplayPage(
        { spineIndex: currentSpineIndex, pageInSpine: resolvedPageInSpine },
        totalSpines,
        nextEstimatedCounts,
      )
      setCurrentDisplayPage((prev) => {
        if (prev === nextDisplayPage) {
          return prev
        }

        // 見開きモードでは webview は奇数ページの要求でも同じスプレッドを表示し、
        // 「スプレッドの左端ページ」の currentPage を報告する。その報告で表示ページを
        // 書き換えると normalize の丸め（例: 6 → 5）がスパイン境界をまたいで前の章の
        // 先頭を指し、1 ページの章の境界で再マウントの無限ループになる（実機ログで
        // part0004 ↔ part0005 を確認）。同じスプレッド内の報告値のブレなら直前の
        // 表示ページを維持する。
        if (
          isFacingReadingStyle(viewerHook.readingStyle) &&
          getFacingSpreadGroup(viewerHook.readingStyle, prev) ===
            getFacingSpreadGroup(viewerHook.readingStyle, nextDisplayPage)
        ) {
          return prev
        }

        return nextDisplayPage
      })

      if (pendingAnchorSpineIndex === currentSpineIndex) {
        setPendingAnchor(null)
        setPendingAnchorSpineIndex(null)
      }
    },
    [
      currentSpineIndex,
      pendingAnchorSpineIndex,
      pendingResumeLocation,
      spineContentLengths,
      totalSpines,
      viewerHook.readingStyle,
    ],
  )

  const handleAnnotationJump = useCallback(
    (annotation: Annotation) => {
      setShowAnnotationPanel(false)
      const targetPage = mapSpineLocationToDisplayPage(
        { spineIndex: annotation.spineIndex, pageInSpine: 0 },
        totalSpines,
        estimatedSpinePageCounts,
      )
      navigateToDisplayPage(targetPage)
    },
    [estimatedSpinePageCounts, navigateToDisplayPage, totalSpines],
  )

  if (!selectedBook || !selectedLibrary || !currentSpinePath) {
    return null
  }

  return (
    <>
      <View style={styles.viewerContainer}>
        <GradientBackground
          colors={palette.gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.viewerGradient}
        >
          <ViewerHeader
            title={selectedBook.metaData!.title ?? ""}
            visible={viewerHook.showMenu}
            autoPageTurning={autoPageTurning}
            onToggleAutoPageTurning={() => {
              setAutoPageTurning((prev) => !prev)
            }}
            onLeftArrowPress={() => {
              void exitViewerOrGoBack(navigation)
            }}
            pageDirection={viewerHook.pageDirection}
            readingStyle={viewerHook.readingStyle}
            onSelectReadingStyle={(newReadingStyle) => {
              const targetPage = normalizeDisplayPageForReadingStyle(
                normalizedDisplayPage,
                totalPages,
                newReadingStyle,
              )
              viewerHook.onSetBookReadingStyle(newReadingStyle)
              setCurrentDisplayPage(targetPage)
            }}
            onSelectPageDirection={(pageDirection) => {
              viewerHook.onSetPageDirection(pageDirection)
            }}
            onAddBookmark={handleAddBookmark}
            onToggleAnnotationPanel={() => setShowAnnotationPanel((prev) => !prev)}
            supportsHighlight={true}
            onShowToc={viewerHook.toc ? handleShowToc : undefined}
            onShowReadingSettings={handleShowReadingSettings}
          />
          <View style={styles.viewerRoot}>
            <TextBookSpine
              key={currentSpinePath}
              libraryId={selectedLibrary.id}
              bookId={selectedBook.id}
              format={selectedBook.metaData!.selectedFormat ?? "AZW3"}
              hash={selectedBook.hash ?? 0}
              headers={getAuthHeader?.(currentSpinePath)}
              pagePath={currentSpinePath}
              size={
                selectedBook.metaData!.formatSizes.get(
                  selectedBook.metaData!.selectedFormat ?? "",
                ) ?? 0
              }
              currentPage={currentPageInSpine}
              readingStyle={viewerHook.readingStyle}
              pageDirection={viewerHook.pageDirection}
              leadingBlankPage={
                currentSpineIndex === 0 && viewerHook.readingStyle === "facingPageWithTitle"
              }
              isCoverPage={currentSpineIndex === 0}
              preferredWritingMode={selectedBook.primaryWritingMode ?? null}
              anchor={pendingAnchorSpineIndex === currentSpineIndex ? pendingAnchor : null}
              annotations={currentSpineAnnotations}
              onPaginationChange={handlePaginationChange}
              onNavigate={handleTapNavigate}
              onLongPress={viewerHook.onManageMenu}
              onTextSelect={handleTextSelection}
            />
          </View>
          <PageManager
            currentPage={normalizedDisplayPage}
            totalPage={Math.max(totalPages, 1)}
            onPageChange={navigateToDisplayPage}
            reverse={reverse}
            facingPage={facingPage}
            facingSecondPageExists={facingSecondPageExists}
            visible={viewerHook.showMenu}
            seriesInfo={seriesInfo}
            onPreviousSeriesBook={onPreviousSeriesBook}
            onNextSeriesBook={onNextSeriesBook}
          />
        </GradientBackground>
      </View>
      {showAnnotationPanel ? (
        <View style={styles.annotationPanelOverlay}>
          <AnnotationPanel
            annotations={annotations.slice()}
            supportsHighlight={true}
            onAnnotationPress={handleAnnotationJump}
            onDeleteAnnotation={(uuid) => {
              void deleteAnnotation(uuid)
            }}
            onExport={
              Platform.OS !== "web"
                ? async () => {
                    const message =
                      exportAnnotationsAsMarkdown(selectedBook.metaData!.title ?? "") ?? ""
                    await Share.share({ message })
                  }
                : undefined
            }
          />
        </View>
      ) : null}
    </>
  )
})

const styles = StyleSheet.create({
  annotationPanelOverlay: {
    backgroundColor: "rgba(0,0,0,0.55)",
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
    zIndex: 10,
  },
  viewerContainer: {
    flex: 1,
  },
  viewerGradient: {
    flex: 1,
  },
  viewerRoot: {
    flex: 1,
  },
})
