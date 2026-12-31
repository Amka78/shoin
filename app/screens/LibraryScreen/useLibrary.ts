import { useConvergence } from "@/hooks/useConvergence"
import { useElectrobunModal } from "@/hooks/useElectrobunModal"
import { useStores } from "@/models"
import type { Book, SavedSearch } from "@/models/calibre"
import { api } from "@/services/api"
import { logger } from "@/utils/logger"
import { perfLog, perfNow } from "@/utils/perf"
import type { DocumentPickerAsset } from "expo-document-picker"
import { reaction } from "mobx"
import { useCallback, useEffect, useMemo, useState } from "react"
export type LibraryViewStyle = "gridView" | "viewList"
export type LibrarySelectionMode = "none" | "single" | "multi"

// タグブラウザ（LeftSideMenu）の再取得デバウンス幅。
// 編集は blur/Enter で頻発するため、最後の編集からこの時間経過後に1回だけ全件再取得する。
const TAG_BROWSER_REFRESH_DEBOUNCE_MS = 2500

const EMPTY_STRING_ARRAY: string[] = []

/**
 * 選択したファイルを Calibre へアップロードする。fetch 層の例外
 * （ネットワーク断・SecurityError 等）も kind 付き失敗も UI 表示用の
 * メッセージに正規化して返す。try/catch を含むため React Compiler の
 * コンパイル対象（フック）を避けてモジュールスコープに置く。
 */
async function uploadSelectedFile(
  asset: DocumentPickerAsset,
  libraryId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const result = await api.uploadFile(asset.name, libraryId, asset.file ?? asset.uri)
    if (result.kind !== "ok") {
      return { ok: false, message: `Failed to upload ${asset.name}: ${result.kind}` }
    }
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      message: `Failed to upload ${asset.name}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    }
  }
}

export function useLibrary() {
  const { calibreRootStore, settingStore } = useStores()
  const selectedLibrary = calibreRootStore.selectedLibrary
  const modal = useElectrobunModal()

  const [searching, setSearching] = useState(false)
  const [selectionState, setSelectionState] = useState<{
    mode: LibrarySelectionMode
    selectedBookIds: Set<number>
  }>({
    mode: "none",
    selectedBookIds: new Set(),
  })
  const [mobileViewStyle, setMovileViewStyle] = useState<LibraryViewStyle>("viewList")
  const [desktopViewStyle, setDesktopViewStyle] = useState<LibraryViewStyle>("gridView")
  const [headerSearchText, setHeaderSearchText] = useState(
    selectedLibrary?.searchSetting?.query ?? "",
  )

  const convergenceHook = useConvergence()
  const { mode: selectionMode, selectedBookIds } = selectionState

  const isSelectionMode = selectionMode === "multi"

  const handleBookPress = useCallback((bookId: number) => {
    setSelectionState((prev) => {
      if (prev.mode === "multi") {
        const nextIds = new Set(prev.selectedBookIds)
        if (nextIds.has(bookId)) {
          nextIds.delete(bookId)
        } else {
          nextIds.add(bookId)
        }

        return {
          mode: nextIds.size > 0 ? "multi" : "none",
          selectedBookIds: nextIds,
        }
      }

      // If single selection mode and same book is already selected, deselect it
      if (prev.selectedBookIds.has(bookId) && prev.selectedBookIds.size === 1) {
        return {
          mode: "none",
          selectedBookIds: new Set(),
        }
      }

      return {
        mode: "single",
        selectedBookIds: new Set([bookId]),
      }
    })
  }, [])

  const enterMultiSelection = useCallback((bookId: number) => {
    setSelectionState((prev) => {
      const nextIds = new Set(prev.selectedBookIds)
      nextIds.add(bookId)

      return {
        mode: "multi",
        selectedBookIds: nextIds,
      }
    })
  }, [])

  const toggleBookSelection = useCallback((bookId: number) => {
    setSelectionState((prev) => {
      const next = new Set(prev.selectedBookIds)
      if (next.has(bookId)) {
        next.delete(bookId)
      } else {
        next.add(bookId)
      }

      return {
        mode:
          next.size === 0 ? "none" : prev.mode === "single" && next.size === 1 ? "single" : "multi",
        selectedBookIds: next,
      }
    })
  }, [])

  const areAllBooksSelected = useCallback(
    (bookIds: number[]) => {
      return bookIds.length > 0 && bookIds.every((bookId) => selectedBookIds.has(bookId))
    },
    [selectedBookIds],
  )

  const toggleBooksSelection = useCallback((bookIds: number[]) => {
    if (bookIds.length === 0) {
      return
    }

    setSelectionState((prev) => {
      const next = new Set(prev.selectedBookIds)
      const allSelected = bookIds.every((bookId) => next.has(bookId))

      for (const bookId of bookIds) {
        if (allSelected) {
          next.delete(bookId)
        } else {
          next.add(bookId)
        }
      }

      return {
        mode: next.size === 0 ? "none" : "multi",
        selectedBookIds: next,
      }
    })
  }, [])

  const clearSelection = useCallback(() => {
    setSelectionState({
      mode: "none",
      selectedBookIds: new Set(),
    })
  }, [])

  const isBookSelected = useCallback(
    (bookId: number) => selectedBookIds.has(bookId),
    [selectedBookIds],
  )

  const selectedBooks = !selectedLibrary
    ? ([] as Book[])
    : (Array.from(selectedBookIds)
        .map((id) => selectedLibrary.books.get(id.toString()))
        .filter(Boolean) as Book[])

  // 補完候補はフィールド数×4 本に膨らむため、入力のたびに作り直さない。
  // fieldMetadataList は MST map を in-place で更新するので、件数の変化を依存に含める。
  const fieldMetadataCount = selectedLibrary?.fieldMetadataList.size ?? 0
  // biome-ignore lint/correctness/useExhaustiveDependencies: fieldMetadataList は MST map を in-place で更新するため、件数の変化を依存に含める必要がある
  const searchParameterCandidates = useMemo(() => {
    if (!selectedLibrary) return EMPTY_STRING_ARRAY
    return Array.from(
      new Set(
        Array.from(selectedLibrary.fieldMetadataList.values())
          .flatMap((metadata) => metadata.searchTerms.slice())
          .filter((term) => term && term !== "all"),
      ),
    )
  }, [selectedLibrary, fieldMetadataCount])

  /**
   * Returns autocomplete suggestions for the current search input.
   * Order: metadata names (without operator), boolean keywords, metadata with all operators.
   * This allows staged autocomplete:
   * 1. First shows metadata names (e.g., "title", "author")
   * 2. Then shows boolean operators (e.g., "AND", "OR", "NOT")
   * 3. Finally shows metadata with operators (e.g., "title:=", "title:~", "title:!=", "title:!~")
   */
  const searchSuggestions = useMemo(() => {
    const operators = [":=", ":~", ":!=", ":!~"]
    const fieldWithOperators = searchParameterCandidates.flatMap((f) =>
      operators.map((op) => `${f}${op}`),
    )
    return [...searchParameterCandidates, "AND", "OR", "NOT", ...fieldWithOperators]
  }, [searchParameterCandidates])

  const getSearchSuggestions = useCallback(() => searchSuggestions, [searchSuggestions])

  const completeSearchParameter = useCallback(
    (text: string) => {
      const lastSpaceIndex = text.lastIndexOf(" ")
      const prefixText = lastSpaceIndex >= 0 ? text.slice(0, lastSpaceIndex + 1) : ""
      const token = lastSpaceIndex >= 0 ? text.slice(lastSpaceIndex + 1) : text

      if (!token.endsWith(":")) {
        return text
      }

      const rawParameter = token.slice(0, -1).toLowerCase()
      if (!rawParameter) {
        return text
      }

      const matches = searchParameterCandidates.filter((candidate) => {
        return candidate.toLowerCase().startsWith(rawParameter)
      })

      if (matches.length !== 1) {
        return text
      }

      // Return the metadata name with colon only, let user choose operator from suggestions
      return `${prefixText}${matches[0]}:`
    },
    [searchParameterCandidates],
  )

  const completeOperator = useCallback((text: string) => {
    const lastSpaceIndex = text.lastIndexOf(" ")
    const prefixText = lastSpaceIndex >= 0 ? text.slice(0, lastSpaceIndex + 1) : ""
    const token = lastSpaceIndex >= 0 ? text.slice(lastSpaceIndex + 1) : text

    // Check if token ends with a colon followed by an operator prefix (e.g., "title:!", "title:~")
    const colonIndex = token.indexOf(":")
    if (colonIndex === -1) {
      return text
    }

    const metadataPart = token.slice(0, colonIndex)
    const afterColon = token.slice(colonIndex + 1)

    // If nothing after colon or just starting to type operator, don't complete
    if (afterColon.length === 0) {
      return text
    }

    const operators = ["=", "~", "!=", "!~"]
    const matches = operators.filter((op) => op.startsWith(afterColon))

    if (matches.length === 1) {
      return `${prefixText}${metadataPart}:${matches[0]}`
    }

    return text
  }, [])
  const search = useCallback(async () => {
    setSearching(true)
    await (async () => {
      await calibreRootStore.searchLibrary(settingStore.booksPerPage)
    })().finally(() => setSearching(false))
  }, [calibreRootStore, settingStore])

  useEffect(() => {
    setHeaderSearchText(selectedLibrary?.searchSetting?.query ?? "")
  }, [selectedLibrary?.searchSetting?.query])

  // 検索条件（query / vl / sort / sortOrder）の変化で選択を解除する
  const searchConditionsKey = [
    selectedLibrary?.searchSetting?.query,
    selectedLibrary?.searchSetting?.vl,
    selectedLibrary?.searchSetting?.sort,
    selectedLibrary?.searchSetting?.sortOrder,
  ].join(":")

  useEffect(() => {
    if (searchConditionsKey !== "") {
      clearSelection()
    }
  }, [clearSelection, searchConditionsKey])

  // biome-ignore lint/correctness/useExhaustiveDependencies: MST observable (selectedLibrary.id) is read to re-run after a library is selected; booksPerPage is tracked via observer()
  useEffect(() => {
    if (!selectedLibrary) return

    const initialize = async () => {
      setSearching(true)
      await (async () => {
        await calibreRootStore.searchLibrary(settingStore.booksPerPage)
      })().finally(() => setSearching(false))

      calibreRootStore.getTagBrowser()
    }

    void initialize()
  }, [calibreRootStore, selectedLibrary?.id])

  // 編集保存（book.update 成功）で tagBrowserDirty が立ったら、最後の編集から
  // TAG_BROWSER_REFRESH_DEBOUNCE_MS 後に一度だけタグブラウザを全件再取得する。
  // blur/Enter 自動保存で編集が連続しても、リクエストはデバウンスで1回にまとまる。
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    let running = false

    const runRefresh = async () => {
      // 実行中に再スケジュールされた場合は、実行中の取得完了後のチェック
      // （tagBrowserDirty / tagBrowserPending）が再スケジュールを担うため、
      // ここで何もせず戻る。
      if (running) return
      running = true
      await (async () => {
        await calibreRootStore.getTagBrowser()
      })().finally(() => {
        running = false
      })
      // 取得が多重ガードで後回しになった（tagBrowserPending）か、取得中に新しい編集が
      // 入った（tagBrowserDirty）場合はもう1回スケジュールする。失敗時は dirty が
      // 取得開始時に消費済み（false）のため再スケジュールされず、無限リトライにならない。
      if (calibreRootStore.tagBrowserPending || calibreRootStore.tagBrowserDirty) {
        scheduleRefresh()
      }
    }

    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        void runRefresh()
      }, TAG_BROWSER_REFRESH_DEBOUNCE_MS)
    }

    const disposer = reaction(
      () => calibreRootStore.tagBrowserDirty,
      (dirty) => {
        if (dirty) scheduleRefresh()
      },
    )

    return () => {
      disposer()
      if (timer) clearTimeout(timer)
    }
  }, [calibreRootStore])

  const onSelectVirtualLibrary = useCallback(
    async (vl: string | null) => {
      selectedLibrary!.searchSetting!.setProp("vl", vl)
      await search()
    },
    [search, selectedLibrary],
  )

  // 保存した検索を適用する。query / sort / sortOrder / vl をまとめて反映し、検索を1回だけ実行する。
  const applySavedSearch = useCallback(
    async (entry: SavedSearch) => {
      const library = selectedLibrary
      if (!library?.searchSetting) return

      const sortKeys = new Set((library.sortField ?? []).map((f) => f.id))
      const sort = entry.sort && sortKeys.has(entry.sort) ? entry.sort : "title"
      library.searchSetting.setProp("query", entry.query)
      library.searchSetting.setProp("sort", sort)
      library.searchSetting.setProp("sortOrder", entry.sortOrder ?? "asc")
      library.searchSetting.setProp("vl", entry.vl ?? null)
      setHeaderSearchText(entry.query)
      await search()
    },
    [search, selectedLibrary],
  )

  const onSearch = useCallback(
    async (searchCondition?: string) => {
      const start = perfNow()
      const query = searchCondition ?? ""
      perfLog("search", "onSearch.start", {
        queryLength: query.length,
        query: query.slice(0, 120),
      })
      selectedLibrary!.searchSetting!.setProp("query", query)
      if (searchCondition) {
        settingStore.addRecentSearch(searchCondition)
      }
      await search()
      perfLog("search", "onSearch.end", {
        queryLength: query.length,
        totalMs: Math.round((perfNow() - start) * 10) / 10,
      })
    },
    [search, selectedLibrary, settingStore],
  )

  // ソート項目の選択と昇順/降順の切り替えは別操作。項目を変えても現在の並び順は引き継ぐ。
  const onSort = useCallback(
    (sortKey: string) => {
      if (sortKey === selectedLibrary!.searchSetting!.sort) return
      selectedLibrary!.searchSetting!.setProp("sort", sortKey)
      search()
    },
    [search, selectedLibrary],
  )

  // 未設定時は画面表示上の既定（降順）から昇順へ切り替える。
  const onToggleSortOrder = useCallback(() => {
    selectedLibrary!.searchSetting!.setProp(
      "sortOrder",
      selectedLibrary!.searchSetting!.sortOrder === "asc" ? "desc" : "asc",
    )
    search()
  }, [search, selectedLibrary])

  const onChangeListStyle = useCallback(() => {
    setSearching(true)
    if (convergenceHook.isLarge) {
      setDesktopViewStyle(desktopViewStyle === "gridView" ? "viewList" : "gridView")
    } else {
      setMovileViewStyle(mobileViewStyle === "gridView" ? "viewList" : "gridView")
    }
    setSearching(false)
  }, [convergenceHook.isLarge, desktopViewStyle, mobileViewStyle])

  const onUploadFile = useCallback(
    async (assets: DocumentPickerAsset[]) => {
      setSearching(true)

      // assets[].file はバイナリ実体のため、ログには名前とサイズのみ記録する
      logger.debug(
        "onUploadFile",
        assets.map((asset) => ({ name: asset.name, size: asset.size })),
      )

      const upload = async () => {
        const outcome = await uploadSelectedFile(assets[0], selectedLibrary!.id)
        if (!outcome.ok) {
          logger.warn("onUploadFile failed", outcome.message)
          modal.openModal("ErrorModal", {
            title: "Upload failed",
            message: outcome.message,
          })
          return
        }
        await onSearch()
      }

      await upload().finally(() => setSearching(false))
    },
    [modal, onSearch, selectedLibrary],
  )

  const currentListStyle = convergenceHook.isLarge ? desktopViewStyle : mobileViewStyle

  return {
    applySavedSearch,
    currentListStyle,
    onChangeListStyle,
    onUploadFile,
    onSearch,
    onSelectVirtualLibrary,
    onSort,
    onToggleSortOrder,
    searching,
    mobileViewStyle,
    desktopViewStyle,
    headerSearchText,
    setHeaderSearchText,
    searchParameterCandidates,
    completeSearchParameter,
    completeOperator,
    getSearchSuggestions,
    selectionMode,
    selectedBookIds,
    isSelectionMode,
    handleBookPress,
    enterMultiSelection,
    toggleBookSelection,
    toggleBooksSelection,
    areAllBooksSelected,
    clearSelection,
    isBookSelected,
    selectedBooks,
  }
}
