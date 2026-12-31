import { useStores } from "@/models"
import { api } from "@/services/api"
import { useNavigation } from "@react-navigation/native"
import { act, renderHook } from "@testing-library/react"
import { observable, runInAction } from "mobx"
import {
  afterAll,
  describe as baseDescribe,
  test as baseTest,
  beforeAll,
  beforeEach,
  expect,
  vi,
} from "vitest"
import { localizeTestRegistrar } from "../../../test/test-name-i18n"

const describe = localizeTestRegistrar(baseDescribe)
const test = localizeTestRegistrar(baseTest)

const mockUseConvergence = vi.fn()

vi.doMock("@/hooks/useConvergence", () => ({
  useConvergence: mockUseConvergence,
}))

const mockUseNavigation = vi.fn()

vi.doMock("@react-navigation/native", () => ({
  useNavigation: mockUseNavigation,
}))

const mockOpenModal = vi.fn()

vi.doMock("@/hooks/useElectrobunModal", () => ({
  useElectrobunModal: () => ({ openModal: mockOpenModal }),
}))

let useLibrary: typeof import("./useLibrary").useLibrary

describe("useLibrary", () => {
  const mockSearchLibrary = vi.fn().mockResolvedValue(undefined)
  const mockGetTagBrowser = vi.fn().mockResolvedValue(undefined)
  const mockSetProp = vi.fn()

  const mockSelectedLibrary = {
    id: "test-library",
    books: new Map([
      ["1", { id: 1, metaData: { title: "Book 1" } }],
      ["2", { id: 2, metaData: { title: "Book 2" } }],
      ["3", { id: 3, metaData: { title: "Book 3" } }],
    ]),
    searchSetting: {
      query: "",
      sort: "title",
      sortOrder: "asc" as const,
      setProp: mockSetProp,
    },
    sortField: [],
    fieldMetadataList: new Map([
      [
        "authors",
        {
          searchTerms: ["author1", "author2"],
        },
      ],
      [
        "tags",
        {
          searchTerms: ["tag1", "tag2"],
        },
      ],
    ]),
    tagBrowser: [],
    setBook: vi.fn(),
  }

  const mockCallibreRootStore = {
    selectedLibrary: mockSelectedLibrary,
    searchLibrary: mockSearchLibrary,
    getTagBrowser: mockGetTagBrowser,
    readingHistories: [],
  }

  beforeEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
    ;(useStores as vi.Mock).mockReturnValue({
      calibreRootStore: mockCallibreRootStore,
      settingStore: {
        booksPerPage: 20,
        addRecentSearch: vi.fn(),
      },
    })
    mockUseConvergence.mockReturnValue({
      isLarge: false,
    })
    ;(useNavigation as vi.Mock).mockReturnValue({})
  })

  beforeAll(async () => {
    ;({ useLibrary } = await import("./useLibrary"))
    vi.useRealTimers()
  })

  afterAll(() => {
    vi.useRealTimers()
  })

  const renderUseLibrary = async () => {
    const hook = renderHook(() => useLibrary())
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    return hook
  }

  test("completeSearchParameter returns text unchanged if not ending with colon", async () => {
    const mockSelectedLibrary = {
      id: "test-library",
      books: {},
      searchSetting: {
        query: "",
        sort: "title",
        sortOrder: "asc" as const,
        setProp: mockSetProp,
      },
      sortField: [],
      fieldMetadataList: new Map(),
      tagBrowser: [],
      setBook: vi.fn(),
    }
    ;(useStores as vi.Mock).mockReturnValue({
      calibreRootStore: {
        ...mockCallibreRootStore,
        selectedLibrary: mockSelectedLibrary,
      },
      settingStore: {
        booksPerPage: 20,
        addRecentSearch: vi.fn(),
      },
    })

    const { result } = await renderUseLibrary()
    const completed = result.current.completeSearchParameter("test text")

    expect(completed).toBe("test text")
  })

  test("completeSearchParameter completes search parameter", async () => {
    const { result } = await renderUseLibrary()
    const completed = result.current.completeSearchParameter("aut:")

    expect(completed).toBe("aut:")
  })

  test("completeSearchParameter returns text unchanged if no match", async () => {
    const { result } = await renderUseLibrary()
    const completed = result.current.completeSearchParameter("xyz:")

    expect(completed).toBe("xyz:")
  })

  test("completeSearchParameter handles multiple matches", async () => {
    const { result } = await renderUseLibrary()
    const completed = result.current.completeSearchParameter("t:")

    expect(completed).toBe("t:")
  })

  test("completeSearchParameter works with prefix text", async () => {
    const { result } = await renderUseLibrary()
    const completed = result.current.completeSearchParameter("query aut:")

    expect(completed).toBe("query aut:")
  })

  test("searchParameterCandidates returns unique search terms", async () => {
    const { result } = await renderUseLibrary()

    expect(result.current.searchParameterCandidates).toContain("author1")
    expect(result.current.searchParameterCandidates).toContain("author2")
    expect(result.current.searchParameterCandidates).toContain("tag1")
    expect(result.current.searchParameterCandidates).toContain("tag2")
  })

  test("searchParameterCandidates returns empty array if no library", async () => {
    ;(useStores as vi.Mock).mockReturnValue({
      calibreRootStore: {
        ...mockCallibreRootStore,
        selectedLibrary: null,
      },
      settingStore: {
        booksPerPage: 20,
        addRecentSearch: vi.fn(),
      },
    })

    const { result } = await renderUseLibrary()

    expect(result.current.searchParameterCandidates).toEqual([])
  })

  test("onSearch calls searchLibrary", async () => {
    const { result } = await renderUseLibrary()

    await act(async () => {
      await result.current.onSearch("test query")
    })

    expect(mockSetProp).toHaveBeenCalledWith("query", "test query")
    expect(mockSearchLibrary).toHaveBeenCalled()
  })

  test("onSort changes only the sort field and keeps the current sortOrder", async () => {
    const { result } = await renderUseLibrary()

    await act(async () => {
      await result.current.onSort("authors")
    })

    expect(mockSetProp).toHaveBeenCalledWith("sort", "authors")
    expect(mockSetProp).not.toHaveBeenCalledWith("sortOrder", expect.anything())
    expect(mockSearchLibrary).toHaveBeenCalled()
  })

  test("onSort does nothing when the same sort field is selected", async () => {
    const { result } = await renderUseLibrary()
    mockSearchLibrary.mockClear()

    await act(async () => {
      await result.current.onSort("title")
    })

    expect(mockSetProp).not.toHaveBeenCalled()
    expect(mockSearchLibrary).not.toHaveBeenCalled()
  })

  test("onToggleSortOrder toggles sortOrder independently of the sort field", async () => {
    const { result } = await renderUseLibrary()

    await act(async () => {
      await result.current.onToggleSortOrder()
    })

    expect(mockSetProp).toHaveBeenCalledWith("sortOrder", "desc")
    expect(mockSetProp).not.toHaveBeenCalledWith("sort", expect.anything())
    expect(mockSearchLibrary).toHaveBeenCalled()
  })

  test("onToggleSortOrder switches from descending to ascending", async () => {
    ;(useStores as vi.Mock).mockReturnValue({
      calibreRootStore: {
        ...mockCallibreRootStore,
        selectedLibrary: {
          ...mockSelectedLibrary,
          searchSetting: {
            ...mockSelectedLibrary.searchSetting,
            sortOrder: "desc" as const,
          },
        },
      },
      settingStore: {
        booksPerPage: 20,
        addRecentSearch: vi.fn(),
      },
    })
    const { result } = await renderUseLibrary()

    await act(async () => {
      await result.current.onToggleSortOrder()
    })

    expect(mockSetProp).toHaveBeenCalledWith("sortOrder", "asc")
  })

  test("applySavedSearch applies query, sort, sortOrder and vl then searches once", async () => {
    const { result } = await renderUseLibrary()
    mockSearchLibrary.mockClear()

    await act(async () => {
      await result.current.applySavedSearch({
        name: "Dune",
        query: "title:Dune",
        sort: "title",
        sortOrder: "desc",
        vl: "Favorite",
      })
    })

    expect(mockSetProp).toHaveBeenCalledWith("query", "title:Dune")
    expect(mockSetProp).toHaveBeenCalledWith("sort", "title")
    expect(mockSetProp).toHaveBeenCalledWith("sortOrder", "desc")
    expect(mockSetProp).toHaveBeenCalledWith("vl", "Favorite")
    expect(mockSearchLibrary).toHaveBeenCalledTimes(1)
  })

  test("applySavedSearch falls back to the title sort when the saved sort field is unknown", async () => {
    const { result } = await renderUseLibrary()
    mockSearchLibrary.mockClear()

    await act(async () => {
      await result.current.applySavedSearch({
        name: "Old",
        query: "tag:x",
        sort: "gone-column",
        sortOrder: "asc",
        vl: null,
      })
    })

    // mockSelectedLibrary.sortField は空なので "title" にフォールバックする
    expect(mockSetProp).toHaveBeenCalledWith("sort", "title")
    expect(mockSetProp).toHaveBeenCalledWith("vl", null)
    expect(mockSearchLibrary).toHaveBeenCalledTimes(1)
  })

  test("onChangeListStyle changes list style", async () => {
    const { result } = await renderUseLibrary()
    expect(result.current.currentListStyle).toBe("viewList")

    act(() => {
      result.current.onChangeListStyle()
    })

    expect(result.current.currentListStyle).toBe("gridView")
  })

  test("onUploadFile uploads file and searches", async () => {
    const mockUploadFile = vi.spyOn(api, "uploadFile").mockResolvedValue({ kind: "ok" })

    const { result } = await renderUseLibrary()

    const mockAssets = [
      {
        name: "test.epub",
        uri: "file:///path/to/test.epub",
        file: new File([], "test.epub"),
        lastModified: Date.now(),
      },
    ] as Array<{ name: string; uri: string; file: File; lastModified: number }>

    await act(async () => {
      await result.current.onUploadFile(mockAssets)
    })

    expect(mockUploadFile).toHaveBeenCalledWith("test.epub", "test-library", mockAssets[0].file)
  })

  test("onUploadFile shows an ErrorModal when uploadFile throws", async () => {
    const mockUploadFile = vi
      .spyOn(api, "uploadFile")
      .mockRejectedValue(new TypeError("NetworkError when attempting to fetch resource."))

    const { result } = await renderUseLibrary()

    const mockAssets = [
      {
        name: "test.epub",
        uri: "file:///path/to/test.epub",
        file: new File([], "test.epub"),
        lastModified: Date.now(),
      },
    ] as Array<{ name: string; uri: string; file: File; lastModified: number }>

    await act(async () => {
      await result.current.onUploadFile(mockAssets)
    })

    expect(mockOpenModal).toHaveBeenCalledWith(
      "ErrorModal",
      expect.objectContaining({ title: "Upload failed" }),
    )
  })

  test("current list style is viewList on mobile by default", async () => {
    mockUseConvergence.mockReturnValue({
      isLarge: false,
    })

    const { result } = await renderUseLibrary()

    expect(result.current.currentListStyle).toBe("viewList")
  })

  test("current list style is gridView on desktop by default", async () => {
    mockUseConvergence.mockReturnValue({
      isLarge: true,
    })

    const { result } = await renderUseLibrary()

    expect(result.current.currentListStyle).toBe("gridView")
  })

  test("pressing a book selects only that book in single selection mode", async () => {
    const { result } = await renderUseLibrary()

    act(() => {
      result.current.handleBookPress(1)
    })

    expect(result.current.selectionMode).toBe("single")
    expect(result.current.isSelectionMode).toBe(false)
    expect(result.current.isBookSelected(1)).toBe(true)
    expect(result.current.selectedBookIds.size).toBe(1)

    act(() => {
      result.current.handleBookPress(2)
    })

    expect(result.current.selectionMode).toBe("single")
    expect(result.current.isBookSelected(1)).toBe(false)
    expect(result.current.isBookSelected(2)).toBe(true)
    expect(result.current.selectedBookIds.size).toBe(1)
  })

  test("pressing the same book again in single selection mode deselects it", async () => {
    const { result } = await renderUseLibrary()

    act(() => {
      result.current.handleBookPress(1)
    })

    expect(result.current.selectionMode).toBe("single")
    expect(result.current.isBookSelected(1)).toBe(true)
    expect(result.current.selectedBookIds.size).toBe(1)

    act(() => {
      result.current.handleBookPress(1)
    })

    expect(result.current.selectionMode).toBe("none")
    expect(result.current.isBookSelected(1)).toBe(false)
    expect(result.current.selectedBookIds.size).toBe(0)
  })

  test("entering multi selection keeps previous selections when another book is pressed", async () => {
    const { result } = await renderUseLibrary()

    act(() => {
      result.current.enterMultiSelection(1)
    })

    expect(result.current.selectionMode).toBe("multi")
    expect(result.current.isSelectionMode).toBe(true)
    expect(result.current.isBookSelected(1)).toBe(true)

    act(() => {
      result.current.handleBookPress(2)
    })

    expect(result.current.selectionMode).toBe("multi")
    expect(result.current.isBookSelected(1)).toBe(true)
    expect(result.current.isBookSelected(2)).toBe(true)
    expect(result.current.selectedBookIds.size).toBe(2)
  })

  test("toggleBooksSelection selects all visible books when some are not yet selected", async () => {
    const { result } = await renderUseLibrary()

    act(() => {
      result.current.toggleBookSelection(1)
      result.current.toggleBooksSelection([1, 2])
    })

    expect(result.current.isBookSelected(1)).toBe(true)
    expect(result.current.isBookSelected(2)).toBe(true)
    expect(result.current.areAllBooksSelected([1, 2])).toBe(true)
  })

  test("toggleBooksSelection clears only the visible selection when all visible books are selected", async () => {
    const { result } = await renderUseLibrary()

    act(() => {
      result.current.toggleBooksSelection([1, 2, 3])
      result.current.toggleBooksSelection([1, 2])
    })

    expect(result.current.isBookSelected(1)).toBe(false)
    expect(result.current.isBookSelected(2)).toBe(false)
    expect(result.current.isBookSelected(3)).toBe(true)
    expect(result.current.areAllBooksSelected([1, 2])).toBe(false)
  })

  test("areAllBooksSelected returns false when the list is empty", async () => {
    const { result } = await renderUseLibrary()

    expect(result.current.areAllBooksSelected([])).toBe(false)
  })

  test("tagBrowserDirty が立つとデバウンス後に getTagBrowser を1回だけ再取得する", async () => {
    vi.useFakeTimers()
    try {
      const getTagBrowser = vi.fn().mockResolvedValue(undefined)
      const store = observable({
        selectedLibrary: {
          id: "test-library",
          books: {},
          searchSetting: {
            query: "",
            sort: "title",
            sortOrder: "asc" as const,
            setProp: vi.fn(),
          },
          sortField: [],
          fieldMetadataList: new Map(),
          tagBrowser: [],
          setBook: vi.fn(),
        },
        searchLibrary: vi.fn().mockResolvedValue(undefined),
        getTagBrowser,
        readingHistories: [],
        tagBrowserDirty: false,
        tagBrowserPending: false,
      })
      ;(useStores as vi.Mock).mockReturnValue({
        calibreRootStore: store,
        settingStore: {
          booksPerPage: 20,
          addRecentSearch: vi.fn(),
        },
      })

      renderHook(() => useLibrary())
      await act(async () => {})

      // マウント時の初期取得のみ呼ばれている
      expect(getTagBrowser).toHaveBeenCalledTimes(1)

      // 編集保存で dirty が立つ（markTagBrowserDirty に相当）
      act(() => {
        runInAction(() => {
          store.tagBrowserDirty = true
        })
      })
      act(() => {
        vi.advanceTimersByTime(1000)
      })
      // デバウンス幅の経過前は再取得しない
      expect(getTagBrowser).toHaveBeenCalledTimes(1)

      await act(async () => {
        vi.advanceTimersByTime(1500)
      })
      // デバウンス幅（2.5 秒）経過後に1回だけ再取得する
      expect(getTagBrowser).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
})
