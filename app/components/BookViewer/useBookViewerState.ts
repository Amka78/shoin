import type { BookReadingStyleType } from "@/type/types"
import { goToNextPage } from "@/utils/pageTurnning"
import type { FlashListRef } from "@shopify/flash-list"
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react"

export type FacingPageType = { page1?: number; page2?: number }
export type PageStyles = Record<BookReadingStyleType, number[] | FacingPageType[]>
export type FlashListHandle = Pick<FlashListRef<number | FacingPageType>, "scrollToIndex">

type UseBookViewerStateParams = {
  totalPage: number
  initialPage?: number
  readingStyle: BookReadingStyleType
  onPageChange?: (page: number) => void
  onLastPage?: () => void
  initialAutoPageTurnIntervalMs: number
  flashListRef: RefObject<FlashListHandle>
}

type UseBookViewerStateResult = {
  pages?: PageStyles
  data: number[] | FacingPageType[]
  scrollIndex: number
  currentPage: number
  autoPageTurning: boolean
  setAutoPageTurning: (value: boolean | ((prev: boolean) => boolean)) => void
  autoPageTurnIntervalMs: number
  setAutoPageTurnIntervalMs: (value: number) => void
  onViewableItemsChanged: (info: {
    viewableItems: { index?: number | null; isViewable?: boolean }[]
  }) => void
  syncScrollIndex: (index: number) => void
  scrollToIndex: (index: number, animated?: boolean, viewPosition?: number) => void
  getScrollIndexForPage: (page: number) => number
  getIndexForReadingStyleChange: (newReadingStyle: BookReadingStyleType) => number | undefined
  /**
   * 直近に表示していた正確なページ番号。
   * FlashList を軸切替で作り直すときの初期位置（initialScrollIndex）に使う。
   */
  anchoredPage: number | undefined
}

const getSafeRaf = () => {
  if (typeof requestAnimationFrame === "function") {
    return requestAnimationFrame
  }
  return (callback: FrameRequestCallback) => {
    return setTimeout(callback, 0) as unknown as number
  }
}

export const createPageStyles = (totalPage: number): PageStyles => {
  const singlePage: number[] = []
  const facingPage: FacingPageType[] = []
  const facingPageWithTitle: FacingPageType[] = []
  for (let index = 0; index < totalPage; index++) {
    singlePage.push(index)

    if (index === 0) {
      facingPageWithTitle.push({ page1: index })
      facingPage.push({ page1: index, page2: index + 1 })
    } else if (index % 2 === 0) {
      if (index < totalPage) {
        facingPage.push({
          page1: index,
          page2: index + 1 < totalPage ? index + 1 : undefined,
        })
      }
    } else {
      if (index < totalPage) {
        facingPageWithTitle.push({
          page1: index,
          page2: index + 1 < totalPage ? index + 1 : undefined,
        })
      }
    }
  }

  return {
    singlePage,
    facingPage,
    facingPageWithTitle,
    verticalScroll: singlePage,
  }
}

const isFacingPageStyle = (readingStyle: BookReadingStyleType) => {
  return readingStyle === "facingPage" || readingStyle === "facingPageWithTitle"
}

/**
 * `page` を表示するリスト index を解決する。
 * 見開きスタイルは1アイテムに2ページを詰めるため、ページ番号と index が一致しない。
 */
export const getListIndexForPage = (
  pages: PageStyles,
  readingStyle: BookReadingStyleType,
  page: number,
  totalPage: number,
): number => {
  const clampedPage = Math.max(0, Math.min(page, Math.max(totalPage - 1, 0)))

  if (!isFacingPageStyle(readingStyle)) {
    return clampedPage
  }

  const pageList = pages[readingStyle] as FacingPageType[]
  const foundIndex = pageList.findIndex((value) => {
    return value.page1 === clampedPage || value.page2 === clampedPage
  })
  return foundIndex >= 0 ? foundIndex : 0
}

export function useBookViewerState({
  totalPage,
  initialPage,
  readingStyle,
  onPageChange,
  onLastPage,
  initialAutoPageTurnIntervalMs,
  flashListRef,
}: UseBookViewerStateParams): UseBookViewerStateResult {
  const [scrollIndex, setScrollIndex] = useState(0)
  const [pages, setPages] = useState<PageStyles>()
  // 見開きスタイルは 2 ページを 1 アイテムにまとめるため、index からは偶数ページ側
  // （右開きでは見開きの 2 ページ目）の情報が失われる。そのまま横→縦へ切り替えると
  // 「22 ページ → 見開き {21,22} → 21 ページ」と 1 ページ戻ってしまうため、
  // 直前に表示していた正確なページ番号を覚えておき、往復で位置がずれないようにする。
  const [anchoredPage, setAnchoredPage] = useState<number | undefined>(undefined)
  const [autoPageTurning, setAutoPageTurning] = useState(false)
  const [autoPageTurnIntervalMs, setAutoPageTurnIntervalMs] = useState(
    initialAutoPageTurnIntervalMs,
  )
  const initialPageAppliedRef = useRef(false)
  const lastPageNotifiedKeyRef = useRef<string | undefined>(undefined)
  const prevReadingStyleRef = useRef(readingStyle)
  // readingStyle 変化前の scrollIndex を stale closure なしで参照するための ref
  const scrollIndexRef = useRef(0)
  // 親から渡されるコールバックをrefで保持し、useEffectの依存配列から外すことで
  // 参照が変わるたびにエフェクトが再実行される無限ループを防ぐ。
  // 更新用の effect を参照側より先に宣言し、同じコミット内で最新値が入るようにする。
  const onPageChangeRef = useRef(onPageChange)
  useEffect(() => {
    onPageChangeRef.current = onPageChange
  }, [onPageChange])
  const onLastPageRef = useRef(onLastPage)
  useEffect(() => {
    onLastPageRef.current = onLastPage
  }, [onLastPage])

  const scrollToIndex = (index: number, animated = true, viewPosition?: number) => {
    setScrollIndex(index)
    flashListRef.current?.scrollToIndex({ index, animated, viewPosition })
  }

  const syncScrollIndex = (index: number) => {
    setScrollIndex((prev) => {
      return prev === index ? prev : index
    })
  }

  useEffect(() => {
    if (!autoPageTurning) {
      return () => {}
    }

    const intervalId = setInterval(() => {
      if (!pages) return
      const totalPages = pages[readingStyle].length
      if (totalPages <= 1) return

      setScrollIndex((prevIndex) => {
        const nextIndex = goToNextPage(prevIndex, totalPages, 1)
        flashListRef.current?.scrollToIndex({ index: nextIndex })
        return nextIndex
      })
    }, autoPageTurnIntervalMs)

    return () => {
      clearInterval(intervalId)
    }
  }, [autoPageTurning, autoPageTurnIntervalMs, pages, readingStyle, flashListRef])

  useEffect(() => {
    setPages(createPageStyles(totalPage))
  }, [totalPage])

  // scrollIndex の最新値を ref に同期する（readingStyle 変化 effect でのステール参照回避）
  useEffect(() => {
    scrollIndexRef.current = scrollIndex
  }, [scrollIndex])

  // 直近に表示していた正確なページ番号を追跡する。
  // 見開きは index から偶数ページ側の情報が落ちるため、スタイル切替時の位置合わせと
  // FlashList 再作成時の initialScrollIndex にはページ番号が必要になる。
  const prevStyleForAnchorRef = useRef(readingStyle)
  useEffect(() => {
    const prevStyle = prevStyleForAnchorRef.current
    prevStyleForAnchorRef.current = readingStyle

    // スタイル切替のコミットでは scrollIndex が旧スタイルの値のままなので、
    // 変換は下の読みスタイル変更 effect に任せる。
    if (prevStyle !== readingStyle || !pages) return

    setAnchoredPage((prev) => {
      if (isFacingPageStyle(readingStyle)) {
        const item = pages[readingStyle][scrollIndex] as FacingPageType | undefined
        // 見開き内に今のページが含まれる間は保持する（往復で 1 ページずれないように）
        if (prev !== undefined && (item?.page1 === prev || item?.page2 === prev)) {
          return prev
        }
        return item?.page1 ?? 0
      }
      return scrollIndex
    })
  }, [pages, readingStyle, scrollIndex])

  // readingStyle が変化したとき（主に向き変更）、現在ページを新スタイルの正しい
  // インデックスに変換する。
  //
  // 読書スタイルが変わるとアイテムの構造（1 ページ / 見開き）と寸法が変わるため、
  // BookViewer は FlashList を key で作り直す（horizontal のライブ切替は FlashList が
  // 許さない）。位置合わせは initialScrollIndex に任せ、ここでは状態だけ変換する。
  useLayoutEffect(() => {
    const prevStyle = prevReadingStyleRef.current
    prevReadingStyleRef.current = readingStyle

    if (prevStyle === readingStyle || !pages) return

    const prevIndex = scrollIndexRef.current

    // 旧スタイルでのページ番号を取得
    let pageNum = prevIndex
    if (isFacingPageStyle(prevStyle)) {
      const item = pages[prevStyle][prevIndex] as FacingPageType | undefined
      const anchored = anchoredPage
      // 見開きに切り替える前のページが今の見開きに含まれるなら、そのページを優先する
      pageNum =
        anchored !== undefined && (item?.page1 === anchored || item?.page2 === anchored)
          ? anchored
          : item?.page1 ?? 0
    }
    setAnchoredPage(pageNum)

    // 新スタイルでの対応インデックスを計算
    let nextIndex = pageNum
    if (isFacingPageStyle(readingStyle)) {
      const idx = (pages[readingStyle] as FacingPageType[]).findIndex((v) => {
        return v.page1 === pageNum || v.page2 === pageNum
      })
      nextIndex = idx >= 0 ? idx : 0
    }

    setScrollIndex(nextIndex)

    // 読書スタイルが変わると FlashList は key で作り直され（BookViewer）、
    // 直近のページから initialScrollIndex で開く。ここではスクロールしない。
    // ページ番号がまだ確定していない場合だけ、変換後の index へ直接合わせておく。
    if (anchoredPage === undefined) {
      flashListRef.current?.scrollToIndex({ index: nextIndex, animated: false })
    }
  }, [readingStyle, pages, flashListRef, anchoredPage])

  useEffect(() => {
    if (initialPage !== undefined) {
      initialPageAppliedRef.current = false
    }
  }, [initialPage])

  useEffect(() => {
    if (!pages || initialPage === undefined || initialPageAppliedRef.current) {
      return
    }

    const initialIndex = getListIndexForPage(pages, readingStyle, initialPage, totalPage)

    setScrollIndex(initialIndex)
    // 開いたときのページ番号を覚えておく（見開きでは index から偶数ページ側が失われるため）
    setAnchoredPage(initialPage)
    flashListRef.current?.scrollToIndex({ index: initialIndex, animated: false })
    const raf = getSafeRaf()
    raf(() => {
      flashListRef.current?.scrollToIndex({ index: initialIndex, animated: false })
    })
    initialPageAppliedRef.current = true
  }, [pages, initialPage, totalPage, readingStyle, flashListRef])

  const data = pages ? pages[readingStyle] : []

  // 子（FlashList）に渡すため参照を安定させる必要がある。
  // 依存は setScrollIndex（useState の setter で不変）だけなので、
  // React Compiler の自動メモ化で毎レンダー同じ関数が再利用される。
  const onViewableItemsChanged = (info: {
    viewableItems: { index?: number | null; isViewable?: boolean }[]
  }) => {
    const nextIndex = info.viewableItems
      .filter((item) => item.isViewable && item.index !== undefined && item.index !== null)
      .map((item) => item.index as number)
      .sort((a, b) => a - b)
      .pop()

    if (nextIndex === undefined || nextIndex === null) return
    setScrollIndex((prev) => (prev === nextIndex ? prev : nextIndex))
  }

  let currentPage = 0
  if (pages && scrollIndex !== 0) {
    if (readingStyle === "singlePage" || readingStyle === "verticalScroll") {
      currentPage = scrollIndex
    } else if (isFacingPageStyle(readingStyle)) {
      // ページ表示（PageManager のインジケータ・スライダー）は見開きの先頭ページを
      // 使う。anchoredPage はスタイル切替で位置を保つためだけに使い、ここでは使わない。
      currentPage = (pages[readingStyle][scrollIndex] as FacingPageType)?.page1 ?? 0
    }
  }

  // onPageChangeRef を使うことで onPageChange の参照変化によるエフェクト再実行を防ぐ
  useEffect(() => {
    onPageChangeRef.current?.(currentPage)
  }, [currentPage])

  // onLastPageRef を使うことで onLastPage の参照変化によるエフェクト再実行を防ぐ
  useEffect(() => {
    if (!pages) return

    const totalPageCount = pages[readingStyle].length
    if (totalPageCount <= 0) return

    if (scrollIndex >= totalPageCount - 1) {
      const lastPageKey = `${readingStyle}:${scrollIndex}:${totalPageCount}`
      if (lastPageNotifiedKeyRef.current === lastPageKey) {
        return
      }

      lastPageNotifiedKeyRef.current = lastPageKey
      onLastPageRef.current?.()
      return
    }

    lastPageNotifiedKeyRef.current = undefined
  }, [pages, scrollIndex, readingStyle])

  const getScrollIndexForPage = (page: number) => {
    if (!pages) return page

    if (isFacingPageStyle(readingStyle) && page !== 0) {
      const index = (pages[readingStyle] as FacingPageType[]).findIndex((value) => {
        return value.page1 === page || value.page2 === page
      })
      return index >= 0 ? index : 0
    }

    return page
  }

  const getIndexForReadingStyleChange = (newReadingStyle: BookReadingStyleType) => {
    if (!pages) return undefined
    if (newReadingStyle === readingStyle) return scrollIndex

    const isFacingCurrent = isFacingPageStyle(readingStyle)
    const isFacingNext = isFacingPageStyle(newReadingStyle)

    if (isFacingCurrent) {
      const currentPage = (pages[readingStyle][scrollIndex] as FacingPageType).page1 ?? 0

      if (!isFacingNext) {
        return currentPage
      }

      const nextIndex = (pages[newReadingStyle] as FacingPageType[]).findIndex((value) => {
        return value.page1 === currentPage || value.page2 === currentPage
      })
      return nextIndex >= 0 ? nextIndex : 0
    }

    if (isFacingNext) {
      const nextIndex = (pages[newReadingStyle] as FacingPageType[]).findIndex((value) => {
        return value.page1 === scrollIndex || value.page2 === scrollIndex
      })
      return nextIndex >= 0 ? nextIndex : 0
    }

    return scrollIndex
  }

  return {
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
  }
}
