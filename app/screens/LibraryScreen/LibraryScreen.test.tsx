import { BOOK_DETAIL_WINDOW_SIZE } from "@/components/Modals/bookDetailWindowSize"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactNode } from "react"
import {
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

const useStoresMock = vi.fn()
const useConvergenceMock = vi.fn()
const openModalMock = vi.fn()
const isElectrobunMock = vi.fn(() => false)
const openDialogInNewWindowMock = vi.fn(async () => ({ saved: false, closedByUser: true }))
const bookListItemProps: Array<Record<string, unknown>> = []
const bookImageItemProps: Array<Record<string, unknown>> = []
const libraryTableItemProps: Array<Record<string, unknown>> = []
const iconButtonProps: Array<Record<string, unknown>> = []
const selectionActionBarProps: Array<Record<string, unknown>> = []
const scrollViewProps: Array<Record<string, unknown>> = []
const navigationMock = {
  canGoBack: vi.fn(() => false),
  goBack: vi.fn(),
  navigate: vi.fn(),
  setOptions: vi.fn(),
  addListener: vi.fn(),
}
const gluestackComponent = ({
  children,
  testID,
}: {
  children?: ReactNode
  testID?: string
}) => <div data-testid={testID}>{children}</div>
const gluestackMock = {
  Box: gluestackComponent,
  Button: gluestackComponent,
  ButtonSpinner: gluestackComponent,
  ButtonText: gluestackComponent,
  Center: gluestackComponent,
  ChevronDownIcon: gluestackComponent,
  HStack: gluestackComponent,
  Heading: gluestackComponent,
  Image: gluestackComponent,
  Input: gluestackComponent,
  InputField: gluestackComponent,
  Menu: gluestackComponent,
  MenuItem: gluestackComponent,
  MenuItemLabel: gluestackComponent,
  Modal: gluestackComponent,
  ModalBody: gluestackComponent,
  ModalCloseButton: gluestackComponent,
  ModalContent: gluestackComponent,
  ModalFooter: gluestackComponent,
  ModalHeader: gluestackComponent,
  Popover: gluestackComponent,
  PopoverBackdrop: gluestackComponent,
  PopoverBody: gluestackComponent,
  PopoverContent: gluestackComponent,
  Pressable: gluestackComponent,
  ScrollView: gluestackComponent,
  Slider: gluestackComponent,
  SliderFilledTrack: gluestackComponent,
  SliderThumb: gluestackComponent,
  SliderTrack: gluestackComponent,
  Spinner: gluestackComponent,
  Switch: gluestackComponent,
  Text: gluestackComponent,
  Tooltip: gluestackComponent,
  TooltipContent: gluestackComponent,
  TooltipText: gluestackComponent,
  VStack: gluestackComponent,
  View: gluestackComponent,
  styled: (component: unknown) => component,
  useBreakpointValue: (values: { base?: boolean; lg?: boolean; xl?: boolean }) => values.base,
}
const componentsMock = {
  BookImageItem: (props: Record<string, unknown>) => {
    bookImageItemProps.push(props)
    return <div data-testid="library-grid-item" />
  },
  BookListItem: (props: Record<string, unknown>) => {
    bookListItemProps.push(props)
    return <div data-testid="library-list-item" />
  },
  SearchInputField: ({
    value,
    onChangeText,
    onSubmit,
  }: {
    value?: string
    onChangeText?: (text: string) => void
    onSubmit?: (text: string) => void
  }) => (
    <div>
      <input
        data-testid="mock-search-input"
        value={value ?? ""}
        onChange={(event) => onChangeText?.(event.target.value)}
      />
      <button
        type="button"
        data-testid="mock-search-submit"
        onClick={() => onSubmit?.(value ?? "")}
      />
    </div>
  ),
  Box: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Button: ({ children }: { children?: ReactNode }) => <button type="button">{children}</button>,
  FlatList: ({
    data,
    ListHeaderComponent,
    numColumns,
    renderItem,
  }: {
    data: Array<unknown>
    ListHeaderComponent?: ReactNode
    numColumns?: number
    renderItem: (params: { item: unknown }) => ReactNode
  }) =>
    numColumns && numColumns > 0 ? (
      <div data-num-columns={String(numColumns)} data-testid="library-flat-list">
        {ListHeaderComponent}
        {data.map((item) => (
          <div key={String(item)}>{renderItem({ item })}</div>
        ))}
      </div>
    ) : (
      <div data-num-columns={String(numColumns)} data-testid="library-flat-list-empty" />
    ),
  HStack: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Heading: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <h2 data-testid={testID}>{children}</h2>
  ),
  IconButton: (props: Record<string, unknown>) => {
    iconButtonProps.push(props)
    return (
      <button
        type="button"
        onClick={() => {
          ;(props.onPress as (() => void) | undefined)?.()
        }}
      >
        {props.children as ReactNode}
      </button>
    )
  },
  Image: () => <img alt="" />,
  LeftSideMenu: () => null,
  LeftSideMenuContent: () => null,
  LeftSideMenuScreen: () => null,
  LibraryActions: () => <div data-testid="library-actions" />,
  MaterialCommunityIcon: () => <span data-testid="mock-icon" />,
  PreparingOverlay: () => null,
  ScrollView: (props: Record<string, unknown>) => {
    scrollViewProps.push(props)
    return <div>{props.children as ReactNode}</div>
  },
  SelectionActionBar: (props: Record<string, unknown>) => {
    selectionActionBarProps.push(props)
    return <div data-testid="selection-action-bar" />
  },
  SortMenu: () => null,
  StaggerContainer: ({ children, menus }: { children?: ReactNode; menus?: ReactNode }) => (
    <div>
      {children}
      {menus}
    </div>
  ),
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  VirtualLibraryButton: () => null,
  VStack: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
}

vi.doMock("@/models", () => ({
  useStores: useStoresMock,
}))

vi.doMock("@/components", () => componentsMock)
vi.doMock("/home/amka78/private/open-bookshelf/app/components/index.ts", () => componentsMock)

vi.doMock("@/components/BookListItem", () => ({
  BookListItem: (props: Record<string, unknown>) => {
    bookListItemProps.push(props)
    return <div data-testid="library-list-item" />
  },
}))
vi.doMock("/home/amka78/private/open-bookshelf/app/components/BookListItem/index.ts", () => ({
  BookListItem: (props: Record<string, unknown>) => {
    bookListItemProps.push(props)
    return <div data-testid="library-list-item" />
  },
}))

vi.doMock("@/components/SearchInputField", () => ({
  SearchInputField: () => <div data-testid="library-search-input" />,
}))
vi.doMock("/home/amka78/private/open-bookshelf/app/components/SearchInputField/index.ts", () => ({
  SearchInputField: () => <div data-testid="library-search-input" />,
}))
vi.doMock("@/components/Box/Box", () => ({
  Box: componentsMock.Box,
}))
vi.doMock("@/components/Button/Button", () => ({
  Button: componentsMock.Button,
}))
vi.doMock("@/components/HStack/HStack", () => ({
  HStack: componentsMock.HStack,
}))
vi.doMock("@/components/IconButton/IconButton", () => ({
  IconButton: componentsMock.IconButton,
}))
vi.doMock("@/components/Image/Image", () => ({
  Image: componentsMock.Image,
}))
vi.doMock("@/components/MaterialCommunityIcon/MaterialCommunityIcon", () => ({
  MaterialCommunityIcon: componentsMock.MaterialCommunityIcon,
}))
vi.doMock("@/components/Pressable/Pressable", () => ({
  Pressable: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}))
vi.doMock("@/components/Text/Text", () => ({
  Text: componentsMock.Text,
}))
vi.doMock("@/components/VStack/VStack", () => ({
  VStack: componentsMock.VStack,
}))
vi.doMock("@/components/ScrollView/ScrollView", () => ({
  ScrollView: componentsMock.ScrollView,
}))
vi.doMock("./LibraryTableItem", () => ({
  clampColumnWidth: (width: number) => width,
  computeLibraryTableMinWidth: () => 700,
  createLibraryTableFieldLabels: () => ({
    actions: "Actions",
    authors: "Authors",
    book: "Book",
    publisher: "Publisher",
    pubdate: "Published",
    series: "Series",
    tags: "Tags",
    title: "Title",
  }),
  DEFAULT_LIBRARY_TABLE_COLUMN_WIDTHS: {
    authors: 180,
    publisher: 150,
    pubdate: 110,
    series: 150,
    tags: 180,
    title: 180,
  },
  LibraryTableHeader: () => <div data-testid="library-table-header" />,
  LibraryTableItem: (props: Record<string, unknown>) => {
    libraryTableItemProps.push(props)
    return <div data-testid="library-table-item" />
  },
  LIBRARY_TABLE_MIN_WIDTH: 700,
}))

vi.doMock("@/hooks/useBulkDownloadBooks", () => ({
  useBulkDownloadBooks: () => ({
    execute: vi.fn(),
  }),
}))

vi.doMock("@/hooks/useConvergence", () => ({
  useConvergence: useConvergenceMock,
}))

vi.doMock("@/hooks/useDeleteBook", () => ({
  useDeleteBook: () => ({
    execute: vi.fn(),
  }),
}))

vi.doMock("@/hooks/useDownloadBook", () => ({
  useDownloadBook: () => ({
    execute: vi.fn(),
  }),
}))

vi.doMock("@/hooks/useElectrobunModal", () => ({
  useElectrobunModal: () => ({
    closeModal: vi.fn(),
    openModal: openModalMock,
  }),
}))

vi.doMock("@/hooks/useOpenViewer", () => ({
  useOpenViewer: () => ({
    execute: vi.fn(),
  }),
}))

vi.doMock("@/services/api", () => ({
  api: {
    deleteBooks: vi.fn(),
    getAuthHeaders: () => undefined,
    getAuthStateVersion: () => 0,
    getBookThumbnailUrl: (bookId: number, libraryId: string, size?: string) =>
      `thumb:${libraryId}:${bookId}:${size ?? "default"}`,
    subscribeAuthState: () => () => {},
    uploadFile: vi.fn(),
  },
}))

vi.doMock("@/utils/bookImageCache", () => ({
  deleteCachedBookImages: vi.fn(),
}))

vi.doMock("@/utils/electrobunBridge", () => ({
  closeViewerWindow: vi.fn(),
  dialogComplete: vi.fn(),
  dialogGetParams: vi.fn(),
  dialogPollResult: vi.fn(),
  getElectrobunWindowId: vi.fn(() => undefined),
  isElectrobun: () => isElectrobunMock(),
  openDialogWindow: vi.fn(),
  openViewerWindow: vi.fn(),
}))

vi.doMock("@/utils/openDialogInNewWindow", () => ({
  openDialogInNewWindow: openDialogInNewWindowMock,
}))

vi.doMock("@react-navigation/native", () => ({
  useIsFocused: () => true,
  useNavigation: () => navigationMock,
}))

vi.doMock("@gluestack-ui/themed", () => gluestackMock)
vi.doMock(
  "/home/amka78/private/open-bookshelf/node_modules/@gluestack-ui/themed/build/index.js",
  () => gluestackMock,
)

vi.doMock("mobx-react-lite", () => ({
  observer: <T extends (...args: never[]) => unknown>(component: T) => component,
}))

vi.doMock("react-native", () => ({
  Platform: { OS: "ios" },
  StyleSheet: {
    create: (styles: Record<string, unknown>) => styles,
  },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  useWindowDimensions: () => ({ fontScale: 1, height: 800, scale: 1, width: 200 }),
}))

let LibraryScreen: typeof import("./LibraryScreen").LibraryScreen

beforeAll(async () => {
  ;({ LibraryScreen } = await import("./LibraryScreen"))
})

function buildSelectedLibrary() {
  return {
    addSavedSearch: vi.fn(),
    bookIds: [1, 2],
    books: new Map([
      [
        "1",
        {
          id: 1,
          metaData: {
            authors: [],
            formats: [],
            series: null,
            tags: [],
            title: "Dune",
          },
        },
      ],
      [
        "2",
        {
          id: 2,
          metaData: {
            authors: [],
            formats: [],
            series: null,
            tags: [],
            title: "Neuromancer",
          },
        },
      ],
    ]),
    ftsEnabled: false,
    id: "test-library",
    fieldMetadataList: new Map([
      [
        "authors",
        {
          searchTerms: ["authors"],
        },
      ],
    ]),
    savedSearches: [],
    searchSetting: {
      query: "",
      setProp: vi.fn(),
      sort: "title",
      sortOrder: "asc",
      vl: null,
    },
    selectedBook: null,
    setBook: vi.fn(),
    sortField: [],
    tagBrowser: [],
    virtualLibraries: [],
  }
}

function renderLibraryScreen({
  viewMode = "list",
  searchQuery = "",
  isDesktop = viewMode === "table",
  isLarge = false,
  withSelectedLibrary = true,
}: {
  viewMode?: "grid" | "list" | "table"
  searchQuery?: string
  isDesktop?: boolean
  isLarge?: boolean
  withSelectedLibrary?: boolean
} = {}) {
  const selectedLibrary = withSelectedLibrary ? buildSelectedLibrary() : undefined
  if (selectedLibrary) {
    selectedLibrary.searchSetting.query = searchQuery
  }
  const searchMoreLibrary = vi.fn()
  useConvergenceMock.mockReturnValue({
    isDesktop,
    isLarge,
    orientation: "vertical",
  })
  useStoresMock.mockReturnValue({
    calibreRootStore: {
      getBookThumbnailRevision: () => 0,
      getReadingStatus: () => null,
      getTagBrowser: vi.fn(),
      isFetchingMore: false,
      libraryMap: new Map(),
      readingHistories: [],
      searchLibrary: vi.fn().mockResolvedValue(undefined),
      searchMoreLibrary,
      selectedLibrary,
    },
    settingStore: {
      addRecentSearch: vi.fn(),
      api: { baseUrl: "http://localhost:8080" },
      booksPerPage: 20,
      getLibraryTableColumnWidths: () => ({}),
      getLibraryTableColumnVisibility: () => ({}),
      getLibraryViewMode: () => viewMode,
      recentSearches: [],
      setLibraryTableColumnWidth: vi.fn(),
      setLibraryViewMode: vi.fn(),
    },
  })

  return {
    searchMoreLibrary,
    selectedLibrary: selectedLibrary as ReturnType<typeof buildSelectedLibrary>,
    ...render(<LibraryScreen />),
  }
}

function getBeforeRemoveHandler() {
  const addListenerMock = navigationMock.addListener as ReturnType<typeof vi.fn>
  const call = addListenerMock.mock.calls.find(([eventName]) => eventName === "beforeRemove")
  expect(call).toBeTruthy()
  return call?.[1] as (event: {
    data: { action: { type: string } }
    preventDefault: () => void
  }) => void
}

function getLatestHeaderLeft() {
  const setOptionsMock = navigationMock.setOptions as ReturnType<typeof vi.fn>
  const options = setOptionsMock.mock.calls.at(-1)?.[0] as Record<string, unknown> | undefined
  return options?.headerLeft as ((props: Record<string, unknown>) => ReactNode) | undefined
}

function getLatestHeaderTitle() {
  const setOptionsMock = navigationMock.setOptions as ReturnType<typeof vi.fn>
  const options = setOptionsMock.mock.calls.at(-1)?.[0] as Record<string, unknown> | undefined
  return options?.headerTitle as (() => ReactNode) | undefined
}

beforeEach(() => {
  bookImageItemProps.length = 0
  bookListItemProps.length = 0
  iconButtonProps.length = 0
  libraryTableItemProps.length = 0
  scrollViewProps.length = 0
  selectionActionBarProps.length = 0
  isElectrobunMock.mockReturnValue(false)
  vi.clearAllMocks()
})

describe("LibraryScreen", () => {
  test("list items use single selection when pressed", async () => {
    renderLibraryScreen({
      viewMode: "list",
    })

    const firstItem = bookListItemProps[0]
    expect(firstItem).toBeTruthy()
    expect(firstItem.onPress).toBeInstanceOf(Function)

    await act(async () => {
      await (firstItem.onPress as () => void)()
    })

    expect(screen.queryByTestId("selection-action-bar")).toBeNull()

    const latestItems = bookListItemProps.slice(-2)
    expect(latestItems.find((item) => (item.book as { id: number }).id === 1)?.isSelected).toBe(
      true,
    )
    expect(latestItems.find((item) => (item.book as { id: number }).id === 2)?.isSelected).toBe(
      false,
    )
  })

  test("list items keep previous selections after long press enters multi selection", async () => {
    renderLibraryScreen({
      viewMode: "list",
    })

    const [firstItem, secondItem] = bookListItemProps
    expect(firstItem?.onLongPress).toBeInstanceOf(Function)
    expect(secondItem?.onPress).toBeInstanceOf(Function)

    act(() => {
      ;(firstItem.onLongPress as () => void)()
    })

    expect(screen.getByTestId("selection-action-bar")).toBeTruthy()

    await act(async () => {
      await (secondItem.onPress as () => void)()
    })

    const latestItems = bookListItemProps.slice(-2)
    expect(latestItems.find((item) => (item.book as { id: number }).id === 1)?.isSelected).toBe(
      true,
    )
    expect(latestItems.find((item) => (item.book as { id: number }).id === 2)?.isSelected).toBe(
      true,
    )
  })

  test("grid items enter multi selection on long press", () => {
    renderLibraryScreen({
      viewMode: "grid",
    })

    const firstItem = bookImageItemProps[0]
    expect(firstItem?.onLongPress).toBeInstanceOf(Function)

    act(() => {
      ;(firstItem.onLongPress as () => void)()
    })

    expect(screen.getByTestId("selection-action-bar")).toBeTruthy()
  })

  test("table items enter multi selection on long press", () => {
    renderLibraryScreen({
      viewMode: "table",
    })

    const firstItem = libraryTableItemProps[0]
    expect(firstItem?.onLongPress).toBeInstanceOf(Function)

    act(() => {
      ;(firstItem.onLongPress as () => void)()
    })

    expect(screen.getByTestId("selection-action-bar")).toBeTruthy()
  })

  test("hides table-only bulk actions in list mode", () => {
    renderLibraryScreen({
      viewMode: "list",
    })

    const firstItem = bookListItemProps[0]
    act(() => {
      ;(firstItem.onLongPress as () => void)()
    })

    const props = selectionActionBarProps.at(-1)
    expect(props).toBeTruthy()
    expect(props?.onBulkCopyAuthors).toBeUndefined()
    expect(props?.onBulkCopyTags).toBeUndefined()
    expect(props?.onBulkPasteAuthors).toBeUndefined()
    expect(props?.onBulkPasteTags).toBeUndefined()
    expect(props?.onBulkExtractSeries).toBeUndefined()
    expect(props?.onBulkDelete).toBeInstanceOf(Function)
  })

  test("shows table-only bulk actions in table mode", () => {
    renderLibraryScreen({
      viewMode: "table",
    })

    const firstItem = libraryTableItemProps[0]
    act(() => {
      ;(firstItem.onLongPress as () => void)()
    })

    const props = selectionActionBarProps.at(-1)
    expect(props).toBeTruthy()
    expect(props?.onBulkCopyAuthors).toBeInstanceOf(Function)
    expect(props?.onBulkCopyTags).toBeInstanceOf(Function)
    expect(props?.onBulkPasteAuthors).toBeInstanceOf(Function)
    expect(props?.onBulkPasteTags).toBeInstanceOf(Function)
    expect(props?.onBulkExtractSeries).toBeInstanceOf(Function)
  })

  test("grid mode still renders a book image item on narrow screens", () => {
    renderLibraryScreen({
      viewMode: "grid",
    })

    expect(screen.getByTestId("library-flat-list").getAttribute("data-num-columns")).toBe("1")
    expect(screen.getAllByTestId("library-grid-item").length).toBeGreaterThan(0)
    expect(bookImageItemProps.length).toBeGreaterThan(0)
  })

  test("table mode renders table header and items", () => {
    renderLibraryScreen({
      viewMode: "table",
    })

    expect(screen.getByTestId("library-table-header")).toBeTruthy()
    expect(screen.getAllByTestId("library-table-item").length).toBeGreaterThan(0)
    expect(libraryTableItemProps.length).toBeGreaterThan(0)
  })

  test("table mode falls back to list when the screen is not larger than a tablet", () => {
    renderLibraryScreen({
      viewMode: "table",
      isDesktop: false,
    })

    expect(screen.queryByTestId("library-table-header")).toBeNull()
    expect(screen.getByTestId("library-flat-list")).toBeTruthy()
  })

  test("table mode loads more books when scrolled to the bottom", () => {
    const { searchMoreLibrary } = renderLibraryScreen({
      viewMode: "table",
    })

    const onScroll = scrollViewProps.find((props) => typeof props.onScroll === "function")
      ?.onScroll as (event: {
      nativeEvent: {
        contentOffset: { y: number }
        contentSize: { height: number }
        layoutMeasurement: { height: number }
      }
    }) => void
    expect(onScroll).toBeInstanceOf(Function)

    act(() => {
      onScroll({
        nativeEvent: {
          contentOffset: { y: 500 },
          contentSize: { height: 600 },
          layoutMeasurement: { height: 100 },
        },
      })
    })

    expect(searchMoreLibrary).toHaveBeenCalledTimes(1)
  })

  test("table mode does not load more books when far from the bottom", () => {
    const { searchMoreLibrary } = renderLibraryScreen({
      viewMode: "table",
    })

    const onScroll = scrollViewProps.find((props) => typeof props.onScroll === "function")
      ?.onScroll as (event: {
      nativeEvent: {
        contentOffset: { y: number }
        contentSize: { height: number }
        layoutMeasurement: { height: number }
      }
    }) => void

    act(() => {
      onScroll({
        nativeEvent: {
          contentOffset: { y: 0 },
          contentSize: { height: 600 },
          layoutMeasurement: { height: 100 },
        },
      })
    })

    expect(searchMoreLibrary).not.toHaveBeenCalled()
  })

  test("hardware back clears the search instead of leaving when a query is active", async () => {
    const { selectedLibrary } = renderLibraryScreen({
      searchQuery: "tolkien",
    })

    const handler = getBeforeRemoveHandler()
    const event = { data: { action: { type: "GO_BACK" } }, preventDefault: vi.fn() }
    await act(async () => {
      handler(event)
    })

    expect(event.preventDefault).toHaveBeenCalled()
    expect(selectedLibrary.searchSetting.setProp).toHaveBeenCalledWith("query", "")
  })

  test("hardware back proceeds normally when no search query is active", async () => {
    renderLibraryScreen()

    const handler = getBeforeRemoveHandler()
    const event = { data: { action: { type: "GO_BACK" } }, preventDefault: vi.fn() }
    await act(async () => {
      handler(event)
    })

    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  test("renders the disconnected state when no library is selected", () => {
    renderLibraryScreen({
      withSelectedLibrary: false,
    })

    expect(screen.getByTestId("library-disconnected")).toBeTruthy()
  })

  test("non-back navigation (e.g. logout via navigate) is not blocked by an active search", async () => {
    const { selectedLibrary } = renderLibraryScreen({
      searchQuery: "tolkien",
    })

    const handler = getBeforeRemoveHandler()
    const event = { data: { action: { type: "NAVIGATE" } }, preventDefault: vi.fn() }
    await act(async () => {
      handler(event)
    })

    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(selectedLibrary.searchSetting.setProp).not.toHaveBeenCalled()
  })

  test("desktop header shows a library switch button that opens CalibreRootModal instead of a back button", () => {
    renderLibraryScreen({
      isLarge: true,
    })

    const headerLeft = getLatestHeaderLeft()
    expect(headerLeft).toBeTruthy()

    const { container } = render(<div>{headerLeft?.({})}</div>)
    const headerButton = within(container).getByRole("button")
    const headerProps = iconButtonProps.find((props) => props.name === "bookshelf")

    expect(headerProps).toBeTruthy()
    fireEvent.click(headerButton)
    expect(openModalMock).toHaveBeenCalledWith("CalibreRootModal", {})
  })

  test("mobile header keeps the back button and navigates to CalibreRoot without a modal", () => {
    renderLibraryScreen({
      isLarge: false,
    })

    const headerLeft = getLatestHeaderLeft()
    expect(headerLeft).toBeTruthy()

    const { container } = render(<div>{headerLeft?.({})}</div>)
    const headerButton = within(container).getByRole("button")
    const headerProps = iconButtonProps.find((props) => props.name === "arrow-left")

    expect(headerProps).toBeTruthy()
    fireEvent.click(headerButton)
    expect(openModalMock).not.toHaveBeenCalled()
    expect(navigationMock.navigate).toHaveBeenCalledWith("CalibreRoot")
  })

  test("bulk edit opens a screen on mobile", () => {
    renderLibraryScreen({
      viewMode: "list",
    })

    const firstItem = bookListItemProps[0]
    act(() => {
      ;(firstItem.onLongPress as () => void)()
    })
    act(() => {
      ;(selectionActionBarProps.at(-1)?.onBulkEdit as () => void)()
    })

    expect(navigationMock.navigate).toHaveBeenCalledWith("BulkEdit", {
      bookIds: [1],
      libraryId: "test-library",
      onComplete: expect.any(Function),
    })
    expect(openModalMock).not.toHaveBeenCalled()
  })

  test("bulk edit opens a modal on a large screen", () => {
    renderLibraryScreen({
      viewMode: "list",
      isLarge: true,
    })

    const firstItem = bookListItemProps[0]
    act(() => {
      ;(firstItem.onLongPress as () => void)()
    })
    act(() => {
      ;(selectionActionBarProps.at(-1)?.onBulkEdit as () => void)()
    })

    expect(openModalMock).toHaveBeenCalledWith(
      "BulkEditModal",
      expect.objectContaining({ libraryId: "test-library" }),
    )
    expect(navigationMock.navigate).not.toHaveBeenCalled()
  })

  test("typing in the header search field keeps the text local until submit", () => {
    const { selectedLibrary } = renderLibraryScreen()

    const headerTitle = getLatestHeaderTitle()
    expect(headerTitle).toBeTruthy()

    const { container } = render(<div>{headerTitle?.()}</div>)
    const input = within(container).getByTestId("mock-search-input") as HTMLInputElement
    const setOptionsCallsBefore = (navigationMock.setOptions as ReturnType<typeof vi.fn>).mock.calls
      .length

    fireEvent.change(input, { target: { value: "tolkien" } })

    // 入力中は画面全体の state（検索条件）を更新しない = LibraryScreen 全体を再描画させない
    expect(selectedLibrary.searchSetting.setProp).not.toHaveBeenCalled()
    expect((navigationMock.setOptions as ReturnType<typeof vi.fn>).mock.calls.length).toBe(
      setOptionsCallsBefore,
    )
    expect(input.value).toBe("tolkien")

    fireEvent.click(within(container).getByTestId("mock-search-submit"))

    expect(selectedLibrary.searchSetting.setProp).toHaveBeenCalledWith("query", "tolkien")
  })

  test("opens the book detail in a child window on Electrobun", async () => {
    isElectrobunMock.mockReturnValue(true)

    const { selectedLibrary } = renderLibraryScreen({ viewMode: "grid" })
    const library = selectedLibrary as unknown as {
      books: Map<string, unknown>
      selectedBook: unknown
      setBook: (bookId: number) => boolean
    }
    library.selectedBook = library.books.get("1")
    library.setBook = vi.fn(() => true)

    const firstItem = bookImageItemProps[0] as {
      detailMenuProps?: { onOpenBookDetail?: () => void }
    }
    expect(firstItem.detailMenuProps?.onOpenBookDetail).toBeInstanceOf(Function)

    await act(async () => {
      firstItem.detailMenuProps?.onOpenBookDetail?.()
    })

    await waitFor(() => expect(openDialogInNewWindowMock).toHaveBeenCalledTimes(1))
    const call = (openDialogInNewWindowMock.mock.calls[0] as unknown[])[0] as {
      dialogType: string
      params: Record<string, unknown>
      width?: number
      height?: number
    }
    expect(call.dialogType).toBe("BookDetailModal")
    expect(call.params).toMatchObject({
      bookId: 1,
      bookTitle: "Dune",
      libraryId: "test-library",
    })
    expect(typeof call.params.imageUrl).toBe("string")
    // 編集の 960x680 ではなく、詳細の内容サイズ（表紙＋メニュー＋項目）で開く
    expect(call.width).toBe(BOOK_DETAIL_WINDOW_SIZE.width)
    expect(call.height).toBe(BOOK_DETAIL_WINDOW_SIZE.height)
    // 子ウィンドウで開くときは、同じウィンドウ内の詳細モーダルは使わない
    expect(openModalMock).not.toHaveBeenCalledWith("BookDetailModal", expect.anything())
  })
})
