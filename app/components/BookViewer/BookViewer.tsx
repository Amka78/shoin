import {
  Box,
  GradientBackground,
  HStack,
  PageManager,
  PagePressable,
  ViewerHeader,
} from "@/components"
import { AnnotationPanel } from "@/components/AnnotationPanel"
import { useElectrobunModal } from "@/hooks/useElectrobunModal"
import { useLatestCallback } from "@/hooks/useLatestCallback"
import { toggleWebFullscreen, useViewerKeyboardShortcuts } from "@/hooks/useViewerKeyboardShortcuts"
import { useStores } from "@/models"
import type { ApppNavigationProp } from "@/navigators/types"
import { useAnnotations } from "@/screens/ViewerScreen/useAnnotations"
import { useViewer } from "@/screens/ViewerScreen/useViewer"
import { usePalette } from "@/theme"
import { logger } from "@/utils/logger"
import { goToNextPage, goToPreviousPage } from "@/utils/pageTurnning"
import { exitViewerOrGoBack } from "@/utils/viewerWindow"
import { useNavigation } from "@react-navigation/native"
import { FlashList, type FlashListRef, type ListRenderItem } from "@shopify/flash-list"
import { observer } from "mobx-react-lite"
import React from "react"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import {
  Animated,
  type FlexAlignType,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Share,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { mapBookViewerIndex, resolveBookViewerInversionStrategy } from "./bookViewerInversion"
import { resolveVisibleCoverTargets } from "./coverSelection"
import { SINGLE_PAGE_TAP_MOVE_THRESHOLD, resolveSinglePageGesture } from "./pdfSinglePageGestures"
import { type FacingPageType, type FlashListHandle, useBookViewerState } from "./useBookViewerState"

const runOnNextFrame = (callback: () => void) => {
  if (typeof requestAnimationFrame === "function") {
    return requestAnimationFrame(() => {
      callback()
    })
  }

  return setTimeout(callback, 0) as unknown as number
}

const cancelScheduledFrame = (id: number) => {
  if (typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(id)
    return
  }

  clearTimeout(id)
}

export type RenderPageProps = {
  page: number
  direction: "next" | "previous"
  pageType: "singlePage" | "leftPage" | "rightPage"
  scrollIndex: number
  availableWidth: number
  availableHeight?: number
  onPress?: () => void
  onLongPress?: () => void
  annotations?: Array<{ uuid: string; highlightedText: string | null; styleWhich: string | null }>
  onTextSelect?: (text: string) => void
}
export type BookViewerProps = {
  totalPage: number
  renderPage: (props: RenderPageProps) => React.ReactNode
  bookTitle: string
  onPageChange?: (page: number) => void
  onLastPage?: () => void
  initialPage?: number
  performanceMode?: "default" | "android-pdf" | "web-pdf" | "pdf-single-page"
  disableNavigation?: boolean
  seriesInfo?: import("@/components/ViewerHeader/ViewerHeader").SeriesNavigationInfo | null
  onPreviousSeriesBook?: () => void
  onNextSeriesBook?: () => void
}

type FlashListCompatProps = {
  key?: string
  data: number[] | FacingPageType[]
  extraData?: unknown
  initialScrollIndex?: number | null
  onLoad?: () => void
  renderItem: ListRenderItem<number | FacingPageType>
  horizontal?: boolean
  pagingEnabled?: boolean
  inverted?: boolean
  ref?: React.Ref<FlashListRef<number | FacingPageType>>
  keyExtractor?: (_: number | FacingPageType, index: number) => string
  onViewableItemsChanged?: (info: {
    viewableItems: { index?: number | null; isViewable?: boolean }[]
  }) => void
  onMomentumScrollEnd?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void
  onScrollEndDrag?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void
  viewabilityConfig?: { itemVisiblePercentThreshold: number }
  estimatedItemSize?: number
  estimatedListSize?: { width: number; height: number }
  drawDistance?: number
  overrideItemLayout?: (
    layout: { span?: number; size?: number; offset?: number },
    item: number | FacingPageType,
    index: number,
  ) => void
  removeClippedSubviews?: boolean
  windowSize?: number
  initialNumToRender?: number
  maxToRenderPerBatch?: number
}

function FlashListCompat(props: FlashListCompatProps) {
  return React.createElement(
    FlashList as unknown as React.ComponentType<Record<string, unknown>>,
    props as unknown as Record<string, unknown>,
  )
}

export const BookViewer = observer(function BookViewer(props: BookViewerProps) {
  const { renderPage: renderPageProp, disableNavigation } = props
  const palette = usePalette()
  const viewerHook = useViewer()
  const { settingStore } = useStores()
  const modal = useElectrobunModal()
  const {
    annotations,
    addBookmark,
    addHighlight,
    deleteAnnotation,
    annotationsForPage,
    exportAnnotationsAsMarkdown,
  } = useAnnotations()
  const [showAnnotationPanel, setShowAnnotationPanel] = useState(false)
  const [jumpRequest, setJumpRequest] = useState<{ page: number; id: number } | null>(null)

  // デスクトップ(web)ではブックマーク一覧をヘッダーのブックマークボタンの真下に
  // ドロップダウン表示する。ブックマークが1件も無い本（一覧が全ページの単純な羅列に
  // しかならない場合）にはメニュー自体を表示しない。
  const bookmarkCount = annotations.length
  const isPlainAllPagesListing =
    bookmarkCount > 0 && typeof props.totalPage === "number" && bookmarkCount >= props.totalPage
  const showBookmarksPanel = showAnnotationPanel && bookmarkCount > 0 && !isPlainAllPagesListing

  const dimension = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const listViewportWidth = Math.max(1, dimension.width - insets.left - insets.right)

  const navigation = useNavigation<ApppNavigationProp>()
  const isWeb = Platform.OS === "web"
  const isAndroidPdfMode = props.performanceMode === "android-pdf" && Platform.OS === "android"
  const isWebPdfMode = props.performanceMode === "web-pdf" && Platform.OS === "web"
  const isSinglePagePdfMode =
    props.performanceMode === "pdf-single-page" ||
    props.performanceMode === "web-pdf" ||
    (props.performanceMode === "android-pdf" && Platform.OS === "android")
  const isHorizontalReading = viewerHook.readingStyle !== "verticalScroll"
  const isInverted =
    viewerHook.pageDirection === "left" && viewerHook.readingStyle !== "verticalScroll"
  const { useReversedData, useTransformInvert, usePagingEnabled } =
    resolveBookViewerInversionStrategy({
      isInverted,
      isSinglePagePdfMode,
      platformOS: Platform.OS,
    })
  // web の idle スナップがページ送りの scrollToIndex と競合しないよう、
  // 最後にプログラム的なスクロールが指示された時刻（performance.now()）と、
  // その着地点（DOM scrollLeft）を記録する。FlashList web は実測レイアウト幅で
  // オフセットを決めるため、scrollLeft と pageSize（estimatedItemSize）のずれが
  // ページ数に比例して累積する（[webp-diag] snap: mappedIndex 72 → 71 と 1 つ手前を指す）。
  // 着地点オフセットと照合すれば、何ページ目でも累積ズレに依存せず「ページ送り直後」を
  // 正しく判定できる。着地点はページ送り後の最初の idle 時点の scrollLeft に確定する。
  const lastProgrammaticScrollRef = useRef(0)
  const lastProgrammaticOffsetRef = useRef(0)
  const programmaticLandingCapturedRef = useRef(false)
  const flashListInstanceRef = useRef<FlashListRef<number | FacingPageType>>(null)
  const flashListDisplayStateRef = useRef({ itemCount: 0, useReversedData: false })
  const flashListRef = useRef<FlashListHandle>({
    scrollToIndex: (params) => {
      if (typeof performance !== "undefined") {
        lastProgrammaticScrollRef.current = performance.now()
      }
      // 新しいページ送りが始まったら、着地点の記録をやり直す
      programmaticLandingCapturedRef.current = false
      const mappedIndex = mapBookViewerIndex(
        params.index,
        flashListDisplayStateRef.current.itemCount,
        flashListDisplayStateRef.current.useReversedData,
      )
      // TEMP DIAGNOSTIC: webp 表示時のスクロールループ原因特定用。確認後に削除予定。
      logger.debug("[webp-diag] scrollToIndex", {
        index: params.index,
        mappedIndex,
        animated: params.animated,
      })

      const promise =
        flashListInstanceRef.current?.scrollToIndex({
          ...params,
          index: mappedIndex,
        }) ?? Promise.resolve()
      // FlashList web の animated scrollToIndex は 5 ステップ + 300ms の安定待ちを挟み、
      // 呼び出しから 500ms 以上 scroll イベントが続く。開始時刻だけのグレースでは
      // スナップがすり抜けて「ページ送り後にもう一回送られる」ため、スクロール完了時に
      // グレースの起点を更新して確実に抑止する。
      promise?.finally(() => {
        if (typeof performance !== "undefined") {
          lastProgrammaticScrollRef.current = performance.now()
        }
      })
      return promise
    },
  })
  const {
    pages,
    data,
    scrollIndex,
    currentPage,
    autoPageTurning,
    setAutoPageTurning,
    autoPageTurnIntervalMs,
    setAutoPageTurnIntervalMs,
    onViewableItemsChanged,
    syncScrollIndex,
    scrollToIndex,
    getScrollIndexForPage,
    getIndexForReadingStyleChange,
    anchoredPage,
  } = useBookViewerState({
    totalPage: props.totalPage,
    initialPage: props.initialPage,
    readingStyle: viewerHook.readingStyle,
    onPageChange: props.onPageChange,
    onLastPage: props.onLastPage,
    initialAutoPageTurnIntervalMs: settingStore.autoPageTurnIntervalMs,
    flashListRef,
  })
  const displayData: typeof data = useReversedData ? ([...data].reverse() as typeof data) : data
  // 読書スタイルが変わるとアイテム構造（1 ページ / 見開き）と寸法が変わるため、
  // FlashList は key で作り直す（horizontal のライブ切替は FlashList が実行時エラーにする）。
  // そのとき先頭（表紙の 1 枚）から始まって見開きへスクロールするのを避けるため、
  // 直近に読んでいたページの位置を initialScrollIndex で渡す。
  const initialScrollIndex =
    anchoredPage !== undefined
      ? mapBookViewerIndex(getScrollIndexForPage(anchoredPage), displayData.length, useReversedData)
      : undefined

  // FlashList を key で作り直した直後は、アイテムの実寸が測れるまでの数フレームだけ
  // 推定寸法（既定 200px）で配置され、別ページや左右に離れた 2 枚が一瞬見える。
  // 初回レイアウト（onLoad）と着地（restore-scroll）が終わるまで隠し、
  // 最後に短くフェードインして切り替えを見せる。
  const [revealedReadingStyle, setRevealedReadingStyle] = useState(viewerHook.readingStyle)
  const [listOpacity] = useState(() => new Animated.Value(1))
  const listHidden = revealedReadingStyle !== viewerHook.readingStyle
  const revealList = useCallback(() => {
    setRevealedReadingStyle(viewerHook.readingStyle)
  }, [viewerHook.readingStyle])

  useEffect(() => {
    if (listHidden) {
      listOpacity.setValue(0)
      return
    }
    Animated.timing(listOpacity, {
      toValue: 1,
      duration: 120,
      useNativeDriver: Platform.OS !== "web",
    }).start()
  }, [listHidden, listOpacity])

  // 初回レイアウトが通知されない場合でもリストを出しっぱなしにしないための保険
  useEffect(() => {
    if (!listHidden) {
      return undefined
    }
    const timeout = setTimeout(revealList, 500)
    return () => clearTimeout(timeout)
  }, [listHidden, revealList])

  const handleListLoad = useCallback(() => {
    // 横読みでは restore-scroll（実寸ベースの着地）が終わったタイミングで表示する。
    // 縦スクロールは restore-scroll が無いので、初回レイアウト後に表示する。
    if (isHorizontalReading) {
      return
    }
    runOnNextFrame(() => {
      runOnNextFrame(revealList)
    })
  }, [isHorizontalReading, revealList])
  // Layout effect so the ref is fresh before the viewer hook's passive effects
  // (initial page / reading-style conversion) call scrollToIndex in the same commit.
  useLayoutEffect(() => {
    flashListDisplayStateRef.current = { itemCount: displayData.length, useReversedData }
  }, [displayData.length, useReversedData])

  // biome-ignore lint/correctness/useExhaustiveDependencies: jumpRequest.id is the only meaningful change trigger; full object would cause infinite loops
  useEffect(() => {
    if (jumpRequest == null || !data.length) return
    const idx = getScrollIndexForPage(jumpRequest.page)
    scrollToIndex(idx, true)
  }, [jumpRequest?.id])

  // Ref for scrollIndex: used only in logging inside renderPage.
  // Keeping scrollIndex out of renderPage's reactive deps avoids recreating
  // the page renderer on every page turn, which would force FlashList to
  // re-render all visible items.
  const scrollIndexRef = useRef(scrollIndex)
  useEffect(() => {
    scrollIndexRef.current = scrollIndex
  }, [scrollIndex])

  // Stable wrapper for the latest handler. Passing the raw viewerHook.onManageMenu
  // (recreated every render) as a prop would recreate renderPage every render.
  const onManageMenu = useLatestCallback(viewerHook.onManageMenu)

  // Extract readingStyle as a primitive dep so renderPage is only recreated on style changes,
  // not on every page turn (which would change the whole viewerHook object reference).
  const viewerReadingStyle = viewerHook.readingStyle

  const handleShowToc = () => {
    const toc = viewerHook.toc
    if (!toc) return
    modal.openModal("TocModal", {
      toc,
      onNavigate: (dest: string) => {
        const page = viewerHook.goToTocEntry(dest)
        setJumpRequest({ page, id: Date.now() })
      },
    })
  }

  const handleShowReadingSettings = () => {
    modal.openModal("ReadingSettingsModal", {
      autoPageTurnIntervalMs,
      onAutoPageTurnIntervalChange: (intervalMs) => {
        const normalizedIntervalMs = Math.max(100, Math.floor(intervalMs))
        settingStore.setAutoPageTurnIntervalMs(normalizedIntervalMs)
        setAutoPageTurnIntervalMs(normalizedIntervalMs)
      },
    })
  }

  // ヘッダーの「しおり追加」ボタンとキーボードショートカット（b）で共用する
  const handleAddBookmark = () => {
    modal.openModal("AnnotationModal", {
      supportsHighlight: false,
      onSave: async ({ notes }) => {
        await addBookmark(currentPage, notes || undefined)
      },
    })
  }

  const handleCloseMenu = () => {
    if (viewerHook.showMenu) {
      viewerHook.onManageMenu()
    }
  }

  // scrollIndex is read through a ref and viewerHook.onManageMenu through a
  // latest-callback, so page turns do not recreate renderPage.
  const renderPage = useCallback(
    (renderProps: RenderPageProps) => {
      const handlePagePress = () => {
        // TEMP DIAGNOSTIC: リサイズでページが切り替わる原因の特定用。確認後に削除予定。
        logger.debug("[webp-diag] page-press", {
          index: renderProps.scrollIndex,
          direction: renderProps.direction,
        })
        const targetIndex =
          renderProps.direction === "previous"
            ? goToPreviousPage(renderProps.scrollIndex, 1)
            : goToNextPage(renderProps.scrollIndex, pages![viewerReadingStyle].length, 1)

        scrollToIndex(targetIndex, true, isHorizontalReading ? undefined : 0.5)
      }

      const pageProps = {
        ...renderProps,
        onPress: handlePagePress,
        onLongPress: onManageMenu,
        annotations: annotationsForPage(renderProps.page)
          .filter((a) => a.type === "highlight")
          .map((a) => ({
            uuid: a.uuid,
            highlightedText: a.highlightedText,
            styleWhich: a.styleWhich,
          })),
        onTextSelect: (text: string) => {
          modal.openModal("AnnotationModal", {
            selectedText: text,
            onSave: async ({ text: selText, notes, styleWhich }) => {
              await addHighlight(renderProps.page, selText ?? text, notes || undefined, styleWhich)
            },
          })
        },
      }

      let alignItems: FlexAlignType = "center"

      switch (renderProps.pageType) {
        case "singlePage":
          alignItems = "center"
          break
        case "leftPage":
          alignItems = "flex-end"
          break
        case "rightPage":
          alignItems = "flex-start"
          break
      }

      return (
        <PagePressable
          currentPage={renderProps.scrollIndex}
          direction={renderProps.direction}
          onLongPress={onManageMenu}
          disabled={disableNavigation}
          onPageChanging={(page) => {
            logger.debug(`current scroll index ${scrollIndexRef.current}`)
            logger.debug(`page pressed next page:${page}`)
            scrollToIndex(page, true, isHorizontalReading ? undefined : 0.5)
          }}
          totalPages={pages![viewerReadingStyle].length}
          transitionPages={1}
          style={{
            ...(isHorizontalReading ? styles.pageRoot : styles.verticalPageRoot),
            alignItems,
            width: renderProps.availableWidth,
          }}
        >
          {renderPageProp(pageProps)}
        </PagePressable>
      )
    },
    [
      isHorizontalReading,
      pages,
      viewerReadingStyle,
      renderPageProp,
      disableNavigation,
      scrollToIndex,
      annotationsForPage,
      addHighlight,
      modal,
      onManageMenu,
    ],
  )

  // viewerHook.pageDirection accessed as property for granular dep tracking
  const renderItemContent = useCallback(
    (item: number | FacingPageType, index: number) => {
      let renderComp: React.JSX.Element
      if (typeof item === "number" || (item as FacingPageType).page2 === undefined) {
        const num = typeof item === "number" ? item : (item as FacingPageType).page1
        renderComp = (
          <Box
            width={listViewportWidth}
            height={isHorizontalReading ? dimension.height : undefined}
            style={useTransformInvert ? styles.scaleXInverted : {}}
          >
            {renderPage({
              page: num ?? 0,
              direction: "next",
              pageType: "singlePage",
              scrollIndex: index,
              availableWidth: listViewportWidth,
              availableHeight: isHorizontalReading ? dimension.height : undefined,
            })}
          </Box>
        )
      } else {
        const leftPage = renderPage({
          page: viewerHook.pageDirection === "left" ? item.page2 ?? 0 : item.page1 ?? 0,
          direction: viewerHook.pageDirection === "left" ? "next" : "previous",
          pageType: "leftPage",
          scrollIndex: index,
          availableWidth: listViewportWidth / 2,
          availableHeight: dimension.height,
        })
        const rightPage = renderPage({
          page: viewerHook.pageDirection === "left" ? item.page1 ?? 0 : item.page2 ?? 0,
          direction: viewerHook.pageDirection === "left" ? "previous" : "next",
          pageType: "rightPage",
          scrollIndex: index,
          availableWidth: listViewportWidth / 2,
          availableHeight: dimension.height,
        })
        renderComp = (
          <HStack
            width={listViewportWidth}
            height={dimension.height}
            style={useTransformInvert ? styles.scaleXInverted : {}}
          >
            {leftPage}
            {rightPage}
          </HStack>
        )
      }

      return renderComp
    },
    [
      dimension.height,
      isHorizontalReading,
      listViewportWidth,
      renderPage,
      useTransformInvert,
      viewerHook.pageDirection,
    ],
  )

  const renderItem: ListRenderItem<number | FacingPageType> = useCallback(
    ({ item, index }) => {
      return renderItemContent(item, mapBookViewerIndex(index, displayData.length, useReversedData))
    },
    [displayData.length, renderItemContent, useReversedData],
  )

  const estimatedItemSize =
    viewerHook.readingStyle === "verticalScroll" ? dimension.height : listViewportWidth
  const flashListLayoutKey = `${viewerHook.readingStyle}:${viewerHook.pageDirection}:${listViewportWidth}x${dimension.height}`
  const currentHorizontalLayoutKey =
    viewerHook.readingStyle === "verticalScroll" ? undefined : flashListLayoutKey
  // 各アイテムはちょうどビューポート1枚分なので、サイズと位置を事前確定できる。
  // web では DOM 計測に任せた場合にアイテム幅が listViewportWidth からずれる
  // （実測: scrollWidth / itemCount ≈ 782 に対し listViewportWidth 742）ため、
  // ページ境界の算出が壊れる。android と同様に overrideItemLayout でサイズを与える。
  const useFixedItemSize = isHorizontalReading
  // removeClippedSubviews の web 有効化は未検証のため、従来の範囲を維持する
  const useFixedItemLayout = isHorizontalReading && !isWeb
  const windowSize = isAndroidPdfMode ? 2 : isWebPdfMode ? 10 : isWeb ? 5 : 3
  const maxToRenderPerBatch = isAndroidPdfMode ? 1 : isWebPdfMode ? 4 : 2
  const drawDistance = isAndroidPdfMode ? estimatedItemSize : undefined
  const webViewportStyle = isWeb
    ? ({ height: dimension.height, maxHeight: dimension.height } as const)
    : undefined
  const listContainerStyle = useTransformInvert ? styles.listInverted : styles.list
  const invertedProps = {
    inverted: isInverted && !useTransformInvert && !useReversedData,
  } as unknown as Record<string, boolean>
  const latestHorizontalIndexRef = useRef(scrollIndex)
  const currentRenderedIndex = Math.max(0, Math.min(scrollIndex, Math.max(data.length - 1, 0)))
  const currentRenderedItem = data[currentRenderedIndex]
  const currentCoverTargets = resolveVisibleCoverTargets(
    currentRenderedItem as number | FacingPageType | undefined,
    viewerHook.pageDirection,
  )
  const currentSinglePageTapNavigationMode =
    typeof currentRenderedItem === "number" ||
    (currentRenderedItem as FacingPageType | undefined)?.page2 === undefined
      ? "single"
      : "spread"
  const singlePageTouchStartRef = useRef<
    { x: number; y: number; longPressTriggered: boolean } | undefined
  >(undefined)
  const singlePageLongPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearSinglePageLongPressTimer = () => {
    if (singlePageLongPressTimerRef.current != null) {
      clearTimeout(singlePageLongPressTimerRef.current)
      singlePageLongPressTimerRef.current = null
    }
  }

  const navigateSinglePageDirection = (baseIndex: number, direction: "next" | "previous") => {
    const targetIndex =
      direction === "previous"
        ? goToPreviousPage(baseIndex, 1)
        : goToNextPage(baseIndex, data.length, 1)

    scrollToIndex(targetIndex, true, isHorizontalReading ? undefined : 0.5)
  }

  // キーボードショートカット（web / デスクトップ向け）。ページ方向に応じて矢印キーの意味を反転する。
  // scrollIndexRef は最新のスクロール位置を追従する ref なので、リスナーは張り直さずに済む。
  // 注釈パネル表示中はページ送り系キー（←/→/Space/Home/End）だけ無効化する。
  useViewerKeyboardShortcuts(
    {
      onNavigate: (direction) => {
        if (data.length === 0) {
          return
        }
        const currentIndex = Math.max(0, Math.min(scrollIndexRef.current, data.length - 1))
        navigateSinglePageDirection(currentIndex, direction)
      },
      onGoToFirstPage: () => {
        if (data.length === 0) {
          return
        }
        scrollToIndex(0, true, isHorizontalReading ? undefined : 0.5)
      },
      onGoToLastPage: () => {
        if (data.length === 0) {
          return
        }
        scrollToIndex(data.length - 1, true, isHorizontalReading ? undefined : 0.5)
      },
      onToggleMenu: viewerHook.onManageMenu,
      onCloseMenu: handleCloseMenu,
      onOpenToc: viewerHook.toc ? handleShowToc : undefined,
      onToggleFullscreen: toggleWebFullscreen,
      onToggleAnnotationPanel: () => setShowAnnotationPanel((prev) => !prev),
      onAddBookmark: handleAddBookmark,
      onToggleAutoPageTurning: () => setAutoPageTurning((prev) => !prev),
    },
    {
      enabled: !disableNavigation,
      navigationEnabled: !showAnnotationPanel,
      pageDirection: viewerHook.pageDirection,
    },
  )

  useEffect(() => {
    latestHorizontalIndexRef.current = scrollIndex
  }, [scrollIndex])

  // TEMP DIAGNOSTIC: リサイズでページが切り替わる原因の特定用。確認後に削除予定。
  useEffect(() => {
    logger.debug("[webp-diag] viewport", {
      width: listViewportWidth,
      height: dimension.height,
      readingStyle: viewerHook.readingStyle,
      pageDirection: viewerHook.pageDirection,
      index: scrollIndex,
    })
  }, [
    dimension.height,
    listViewportWidth,
    scrollIndex,
    viewerHook.pageDirection,
    viewerHook.readingStyle,
  ])

  useEffect(() => {
    return () => {
      clearSinglePageLongPressTimer()
    }
  }, [clearSinglePageLongPressTimer])

  useEffect(() => {
    if (!pages || !currentHorizontalLayoutKey) {
      return undefined
    }

    // 読書スタイルが変わると FlashList は key で作り直される（新しいリストは
    // initialScrollIndex で開く）。作り直し直後は推定寸法で配置されている可能性が
    // あるため、実寸が確定したフレームで現在 index に着地し直す。
    let secondFrame: number | undefined
    const firstFrame = runOnNextFrame(() => {
      secondFrame = runOnNextFrame(() => {
        // TEMP DIAGNOSTIC: リサイズでページが切り替わる原因の特定用。確認後に削除予定。
        logger.debug("[webp-diag] restore-scroll", {
          index: latestHorizontalIndexRef.current,
          layoutKey: currentHorizontalLayoutKey,
        })
        flashListRef.current?.scrollToIndex({
          index: latestHorizontalIndexRef.current,
          animated: false,
        })
        // 着地後にリストを表示する（再マウント直後の推定寸法フレームを隠す）
        revealList()
      })
    })

    return () => {
      cancelScheduledFrame(firstFrame)
      if (secondFrame !== undefined) {
        cancelScheduledFrame(secondFrame)
      }
    }
  }, [currentHorizontalLayoutKey, pages, revealList])

  // react-native-web は onMomentumScrollEnd / onScrollEndDrag を発火しない
  // （ScrollViewBase の handleScrollEnd が呼ぶのは onScroll のみ）ため、web では
  // scroll イベントの idle 検出でページ境界にスナップさせる。
  // pagingEnabled を web で無効化していることの代替。無効化の理由は RN-web が
  // pagingEnabled を scroll-snap-type: x mandatory + 各子への scroll-snap-align: start で
  // 実装しており、FlashList の仮想化で子が mount/unmount されるたびにスナップ点が失われ、
  // mandatory 指定によってスクロール位置が 0 へ強制的に引き戻されるため。
  // 反転データでは offset 0 = 最終ページなので、常に最終ページが表示されていた。
  useEffect(() => {
    if (!isWeb || !isHorizontalReading) {
      return undefined
    }
    const node = flashListInstanceRef.current?.getScrollableNode() as HTMLElement | null
    if (!node) {
      return undefined
    }

    // TEMP DIAGNOSTIC: webp 表示時のスクロールループ原因特定用。確認後に削除予定。
    logger.debug("[webp-diag] snap effect setup", {
      clientWidth: node.clientWidth,
      scrollWidth: node.scrollWidth,
      clientHeight: node.clientHeight,
      scrollHeight: node.scrollHeight,
      dataLength: data.length,
      estimatedItemSize,
      useReversedData,
    })
    let lastDiagLogAt = 0
    const diagLog = (payload: Record<string, unknown>, force = false) => {
      const now = performance.now()
      if (!force && now - lastDiagLogAt < 200) return
      lastDiagLogAt = now
      logger.debug("[webp-diag] snap", payload)
    }

    // スクロールが止まってからスナップするまでの待機時間
    const scrollIdleMs = 120
    const pageSize = estimatedItemSize
    // サブピクセル誤差でスナップが ping-pong しないための不感帯
    // （ページ送りの scrollToIndex とも競合し得るので、ページ幅の 2% は許容する）
    const deadZonePx = Math.max(4, pageSize * 0.02)
    const minSnapIntervalMs = 250
    // ページ送り等のプログラム的スクロール直後はスナップを抑止する時間
    const programmaticScrollGraceMs = 500
    // プログラム的スクロールからこの時間内は、現在位置がその着地点（DOM scrollLeft）と
    // 半ページ以内なら「ページ送り直後の余計なスナップ」とみなして発火しない。
    // web では FlashList の実測レイアウト幅と pageSize（estimatedItemSize）が一致せず、
    // round(offset/pageSize) がターゲットの 1 つ手前を指すことがある（[webp-diag] snap:
    // mappedIndex 72 → physicalIndex 71）。何ページ目でも累積ズレに追従できるよう index では
    // なくピクセル単位で比較する。着地点はページ送り後の最初の idle 時点で確定する
    // （アニメーション完了後の最終位置をそのまま使うため、ズレの影響を受けない）。
    const programmaticTargetGraceMs = 1500
    // プログラム的スクロールの着地点とみなす許容差（ページ幅の半分）
    const programmaticLandingTolerancePx = pageSize * 0.5
    let idleTimer: ReturnType<typeof setTimeout> | undefined
    let lastSnapAt = 0

    const snapToNearestPage = () => {
      if (pageSize <= 0 || data.length === 0) {
        return
      }

      const lastScrollAt = lastProgrammaticScrollRef.current
      const recentProgrammatic =
        lastScrollAt !== 0 && performance.now() - lastScrollAt < programmaticTargetGraceMs
      if (recentProgrammatic) {
        if (!programmaticLandingCapturedRef.current) {
          // ページ送りの着地点が確定する最初の idle。この位置を記録して今回は発火しない。
          programmaticLandingCapturedRef.current = true
          lastProgrammaticOffsetRef.current = node.scrollLeft
          diagLog({
            reason: "programmatic-landing-captured",
            scrollLeft: node.scrollLeft,
          })
          return
        }
        const offsetDelta = Math.abs(node.scrollLeft - lastProgrammaticOffsetRef.current)
        if (offsetDelta <= programmaticLandingTolerancePx) {
          diagLog({
            reason: "programmatic-landing",
            scrollLeft: node.scrollLeft,
            programmaticOffset: lastProgrammaticOffsetRef.current,
            offsetDelta,
          })
          return
        }
      }

      if (lastScrollAt !== 0 && performance.now() - lastScrollAt < programmaticScrollGraceMs) {
        diagLog({ reason: "grace", scrollLeft: node.scrollLeft })
        return
      }

      const physicalIndex = Math.max(
        0,
        Math.min(Math.round(node.scrollLeft / pageSize), data.length - 1),
      )
      // overrideItemLayout により1アイテム = pageSize が保証されるので、
      // 境界までの差が誤差程度なら何もしない（スナップの無限ループ防止）
      if (Math.abs(node.scrollLeft - physicalIndex * pageSize) <= deadZonePx) {
        diagLog({ reason: "deadzone", scrollLeft: node.scrollLeft, physicalIndex })
        return
      }

      // animated: false にすることで、スナップのアニメーションが次の scroll イベントを
      // 生み、再びスナップが走る連鎖（scroll → snap → scroll）を防ぐ。
      const now = performance.now()
      if (now - lastSnapAt < minSnapIntervalMs) {
        diagLog({ reason: "interval", scrollLeft: node.scrollLeft, physicalIndex })
        return
      }
      lastSnapAt = now
      diagLog(
        {
          reason: "fired",
          scrollLeft: node.scrollLeft,
          physicalIndex,
          pageSize,
          scrollWidth: node.scrollWidth,
          clientWidth: node.clientWidth,
        },
        true,
      )
      scrollToIndex(mapBookViewerIndex(physicalIndex, data.length, useReversedData), false)
    }

    const onScroll = () => {
      if (idleTimer !== undefined) {
        clearTimeout(idleTimer)
      }
      idleTimer = setTimeout(snapToNearestPage, scrollIdleMs)
    }

    node.addEventListener("scroll", onScroll, { passive: true })

    return () => {
      node.removeEventListener("scroll", onScroll)
      if (idleTimer !== undefined) {
        clearTimeout(idleTimer)
      }
    }
  }, [data.length, estimatedItemSize, isHorizontalReading, isWeb, scrollToIndex, useReversedData])

  const onListScrollSettled = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!data.length) {
      return
    }

    const pageSize = isHorizontalReading ? listViewportWidth : dimension.height
    if (pageSize <= 0) {
      return
    }

    const offset = isHorizontalReading
      ? event.nativeEvent.contentOffset.x
      : event.nativeEvent.contentOffset.y
    const rawIndex = Math.round(offset / pageSize)
    const clampedRawIndex = Math.max(0, Math.min(rawIndex, data.length - 1))
    const resolvedIndex =
      isInverted && !useTransformInvert ? data.length - 1 - clampedRawIndex : clampedRawIndex

    syncScrollIndex(resolvedIndex)
  }

  return (
    <View style={styles.viewerContainer}>
      <GradientBackground
        colors={palette.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.viewerGradient, webViewportStyle ?? {}]}
      >
        <ViewerHeader
          title={props.bookTitle}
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
            const nextIndex = getIndexForReadingStyleChange(newReadingStyle)
            if (nextIndex !== undefined) {
              scrollToIndex(nextIndex, true, newReadingStyle === "verticalScroll" ? 0.5 : undefined)
            }
            viewerHook.onSetBookReadingStyle(newReadingStyle)
          }}
          onSelectPageDirection={(pageDirection) => {
            viewerHook.onSetPageDirection(pageDirection)
          }}
          onSelectCurrentPageAsCover={
            currentCoverTargets.singlePage !== undefined
              ? () => {
                  viewerHook.onSetCoverByPage(currentCoverTargets.singlePage as number)
                }
              : undefined
          }
          onSelectLeftPageAsCover={
            currentCoverTargets.leftPage !== undefined
              ? () => {
                  viewerHook.onSetCoverByPage(currentCoverTargets.leftPage as number)
                }
              : undefined
          }
          onSelectRightPageAsCover={
            currentCoverTargets.rightPage !== undefined
              ? () => {
                  viewerHook.onSetCoverByPage(currentCoverTargets.rightPage as number)
                }
              : undefined
          }
          onAddBookmark={handleAddBookmark}
          onToggleAnnotationPanel={() => setShowAnnotationPanel((prev) => !prev)}
          supportsHighlight={false}
          onShowToc={viewerHook.toc ? handleShowToc : undefined}
          onShowReadingSettings={handleShowReadingSettings}
          bookmarksPanel={
            isWeb && showBookmarksPanel ? (
              <AnnotationPanel
                annotations={annotations.slice()}
                supportsHighlight={false}
                onAnnotationPress={(annotation) => {
                  setShowAnnotationPanel(false)
                  const targetIndex = getScrollIndexForPage(annotation.spineIndex)
                  scrollToIndex(targetIndex, true)
                }}
                onDeleteAnnotation={(uuid) => {
                  deleteAnnotation(uuid)
                }}
                onExport={async () => {
                  const markdown = exportAnnotationsAsMarkdown(props.bookTitle)
                  await Share.share({ message: markdown })
                }}
                maxHeight={420}
              />
            ) : undefined
          }
        />
        {pages && isSinglePagePdfMode ? (
          <Box style={styles.viewerRoot} alignSelf="center" width={listViewportWidth}>
            <Box style={listContainerStyle}>
              {data.length > 0
                ? renderItemContent(data[currentRenderedIndex], currentRenderedIndex)
                : null}
              {data.length > 1 ? (
                <View
                  style={styles.singlePageOverlay}
                  onStartShouldSetResponder={() => true}
                  onMoveShouldSetResponder={() => true}
                  onResponderGrant={(event) => {
                    const { locationX, locationY } = event.nativeEvent
                    singlePageTouchStartRef.current = {
                      x: locationX,
                      y: locationY,
                      longPressTriggered: false,
                    }

                    clearSinglePageLongPressTimer()
                    singlePageLongPressTimerRef.current = setTimeout(() => {
                      if (singlePageTouchStartRef.current) {
                        singlePageTouchStartRef.current.longPressTriggered = true
                      }
                      viewerHook.onManageMenu()
                    }, 350)
                  }}
                  onResponderMove={(event) => {
                    const start = singlePageTouchStartRef.current
                    if (!start) return

                    const dx = Math.abs(event.nativeEvent.locationX - start.x)
                    const dy = Math.abs(event.nativeEvent.locationY - start.y)

                    if (
                      dx > SINGLE_PAGE_TAP_MOVE_THRESHOLD ||
                      dy > SINGLE_PAGE_TAP_MOVE_THRESHOLD
                    ) {
                      clearSinglePageLongPressTimer()
                    }
                  }}
                  onResponderRelease={(event) => {
                    const start = singlePageTouchStartRef.current
                    clearSinglePageLongPressTimer()
                    singlePageTouchStartRef.current = undefined

                    if (!start || disableNavigation || start.longPressTriggered) {
                      return
                    }

                    const direction = resolveSinglePageGesture({
                      startX: start.x,
                      endX: event.nativeEvent.locationX,
                      startY: start.y,
                      endY: event.nativeEvent.locationY,
                      width: listViewportWidth,
                      pageDirection: viewerHook.pageDirection,
                      tapNavigationMode: currentSinglePageTapNavigationMode,
                    })

                    if (direction) {
                      navigateSinglePageDirection(currentRenderedIndex, direction)
                    }
                  }}
                  onResponderTerminate={() => {
                    clearSinglePageLongPressTimer()
                    singlePageTouchStartRef.current = undefined
                  }}
                />
              ) : null}
            </Box>
          </Box>
        ) : pages ? (
          <Box style={styles.viewerRoot} alignSelf="center" width={listViewportWidth}>
            <Box style={listContainerStyle}>
              <Animated.View
                style={[styles.listFade, listHidden ? styles.listHidden : { opacity: listOpacity }]}
                pointerEvents={listHidden ? "none" : "auto"}
              >
                <FlashListCompat
                  key={viewerHook.readingStyle}
                  initialScrollIndex={initialScrollIndex}
                  onLoad={handleListLoad}
                  data={displayData}
                  extraData={flashListLayoutKey}
                  renderItem={renderItem}
                  horizontal={isHorizontalReading}
                  // web で pagingEnabled を有効にすると RN-web が scroll-snap-type: x mandatory を
                  // 付与し、FlashList の仮想化と衝突してスクロール位置が 0 へ引き戻される。
                  // 代わりに上記の idle 検出によるスナップでページ合わせを行う。
                  pagingEnabled={isHorizontalReading && usePagingEnabled}
                  {...invertedProps}
                  ref={flashListInstanceRef}
                  keyExtractor={(_, index) => `${index}`}
                  onViewableItemsChanged={isHorizontalReading ? undefined : onViewableItemsChanged}
                  onMomentumScrollEnd={isHorizontalReading ? onListScrollSettled : undefined}
                  onScrollEndDrag={
                    isHorizontalReading && !isAndroidPdfMode && !isWeb
                      ? onListScrollSettled
                      : undefined
                  }
                  viewabilityConfig={{
                    itemVisiblePercentThreshold: isWeb ? 95 : 100,
                  }}
                  estimatedItemSize={estimatedItemSize}
                  estimatedListSize={{ width: listViewportWidth, height: dimension.height }}
                  drawDistance={drawDistance}
                  overrideItemLayout={
                    !useFixedItemSize
                      ? undefined
                      : (layout, _, index) => {
                          const mutableLayout = layout as {
                            span?: number
                            size?: number
                            offset?: number
                          }
                          mutableLayout.size = estimatedItemSize
                          mutableLayout.offset = estimatedItemSize * index
                        }
                  }
                  removeClippedSubviews={useFixedItemLayout}
                  windowSize={windowSize}
                  initialNumToRender={1}
                  maxToRenderPerBatch={maxToRenderPerBatch}
                />
              </Animated.View>
            </Box>
          </Box>
        ) : null}
        <PageManager
          currentPage={currentPage ?? 0}
          variant="fix"
          facingPage={
            viewerHook.readingStyle === "facingPage" ||
            viewerHook.readingStyle === "facingPageWithTitle"
          }
          facingSecondPageExists={
            pages !== undefined &&
            (pages![viewerHook.readingStyle][scrollIndex] as FacingPageType | undefined)?.page2 !==
              undefined
          }
          totalPage={props.totalPage}
          onPageChange={(page) => {
            const index = getScrollIndexForPage(page)
            scrollToIndex(index, true, isHorizontalReading ? undefined : 0.5)
          }}
          reverse={
            viewerHook.pageDirection === "left" && viewerHook.readingStyle !== "verticalScroll"
          }
          visible={viewerHook.showMenu}
          seriesInfo={props.seriesInfo}
          onPreviousSeriesBook={props.onPreviousSeriesBook}
          onNextSeriesBook={props.onNextSeriesBook}
        />
      </GradientBackground>
      {!isWeb && showBookmarksPanel ? (
        <View style={styles.annotationPanelOverlay}>
          <AnnotationPanel
            annotations={annotations.slice()}
            supportsHighlight={false}
            onAnnotationPress={(annotation) => {
              setShowAnnotationPanel(false)
              const targetIndex = getScrollIndexForPage(annotation.spineIndex)
              scrollToIndex(targetIndex, true)
            }}
            onDeleteAnnotation={(uuid) => {
              deleteAnnotation(uuid)
            }}
            onExport={async () => {
              const markdown = exportAnnotationsAsMarkdown(props.bookTitle)
              await Share.share({ message: markdown })
            }}
          />
        </View>
      ) : null}
    </View>
  )
})

const styles = StyleSheet.create({
  viewerContainer: {
    flex: 1,
  },
  viewerGradient: {
    flex: 1,
  },
  annotationPanelOverlay: {
    ...StyleSheet.absoluteFill,
    top: 50,
    backgroundColor: "rgba(255,255,255,0.97)",
    zIndex: 10,
  },
  pageRoot: {
    flex: 1,
    justifyContent: "center",
    zIndex: 0,
  },
  verticalPageRoot: {
    zIndex: 0,
  },
  viewerRoot: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  listFade: {
    flex: 1,
  },
  listHidden: {
    opacity: 0,
  },
  listInverted: {
    flex: 1,
    transform: [{ scaleX: -1 }],
  },
  singlePageOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 2,
  },
  scaleXInverted: {
    transform: [{ scaleX: -1 }],
  },
})
