import { render, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import {
  describe as baseDescribe,
  test as baseTest,
  beforeAll,
  beforeEach,
  expect,
  vi,
} from "vitest"
import { localizeTestRegistrar } from "../../test/test-name-i18n"

const describe = localizeTestRegistrar(baseDescribe)
const test = localizeTestRegistrar(baseTest)

const useStoresMock = vi.fn()
const parseDialogWindowRequestMock = vi.fn()
const closeCurrentDialogWindowMock = vi.fn()
const dialogGetParamsMock = vi.fn()
const openViewerInNewWindowMock = vi.fn()
const detailContentProps: Array<Record<string, unknown>> = []

vi.doMock("@/models", () => ({
  useStores: useStoresMock,
}))

vi.doMock("@/services/api", () => ({
  api: {
    getBookThumbnailUrl: vi.fn(() => "thumb"),
    setCredentials: vi.fn(),
    setUrl: vi.fn(),
  },
}))

vi.doMock("@/utils/dialogWindow", () => ({
  closeCurrentDialogWindow: closeCurrentDialogWindowMock,
  parseDialogWindowRequest: parseDialogWindowRequestMock,
}))

vi.doMock("@/utils/electrobunBridge", () => ({
  dialogGetParams: dialogGetParamsMock,
}))

vi.doMock("@/utils/openViewerInNewWindow", () => ({
  openViewerInNewWindow: openViewerInNewWindowMock,
}))

vi.doMock("@/utils/logger", () => ({
  logger: { warn: vi.fn() },
}))

vi.doMock("@/components/Modals/BookDetailModal", () => ({
  BookDetailModalContent: (props: Record<string, unknown>) => {
    detailContentProps.push(props)
    return (
      <div data-testid="book-detail-content" data-presentation={String(props.presentation ?? "")} />
    )
  },
}))

vi.doMock("@/components/Modals/BookEditModal", () => ({
  BookEditModal: ({ presentation }: { presentation?: string }) => (
    <div data-testid="book-edit-modal" data-presentation={String(presentation ?? "")} />
  ),
}))

vi.doMock("react-native-modalfy", () => ({
  useModal: () => ({
    closeAllModals: vi.fn(),
    closeModal: vi.fn(),
    closeModals: vi.fn(),
    currentModal: null,
    openModal: vi.fn(),
  }),
}))

vi.doMock("mobx-react-lite", () => ({
  observer: <T extends (...args: never[]) => unknown>(component: T) => component,
}))

vi.doMock("react-native", () => ({
  ActivityIndicator: () => <div data-testid="spinner" />,
  StyleSheet: {
    create: (styles: Record<string, unknown>) => styles,
  },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  useColorScheme: () => "light",
}))

let DialogWindowRoot: typeof import("./DialogWindowNavigator").DialogWindowRoot

beforeAll(async () => {
  ;({ DialogWindowRoot } = await import("./DialogWindowNavigator"))
})

function buildStores() {
  const selectedLibrary = {
    id: "lib1",
    selectedBook: {
      id: 1,
      metaData: { formats: ["EPUB"], title: "Dune" },
    },
    setBook: vi.fn(() => true),
  }
  return {
    authenticationStore: { isAuthenticated: false },
    calibreRootStore: {
      initialize: vi.fn(),
      libraryMap: new Map([["lib1", {}]]),
      searchLibrary: vi.fn(),
      selectedLibrary,
      setLibrary: vi.fn(),
    },
    settingStore: {
      api: { baseUrl: "" },
      booksPerPage: 20,
      preferredFormat: null,
    },
  }
}

beforeEach(() => {
  detailContentProps.length = 0
  vi.clearAllMocks()
  parseDialogWindowRequestMock.mockReturnValue({
    dialogType: "BookDetailModal",
    windowId: "dialog-1",
  })
  dialogGetParamsMock.mockResolvedValue({
    bookId: 1,
    imageUrl: "https://example.com/cover.jpg",
    libraryId: "lib1",
  })
  useStoresMock.mockReturnValue(buildStores())
})

describe("DialogWindowRoot", () => {
  test("renders the book detail as a window-filling dialog", async () => {
    const { getByTestId } = render(<DialogWindowRoot />)

    await waitFor(() => expect(getByTestId("book-detail-content")).toBeTruthy())
    expect(getByTestId("book-detail-content").getAttribute("data-presentation")).toBe("window")
    expect(detailContentProps[0]?.imageUrl).toBe("https://example.com/cover.jpg")
    expect(typeof detailContentProps[0]?.openBook).toBe("function")
    expect(closeCurrentDialogWindowMock).not.toHaveBeenCalled()
  })

  test("renders the book edit as a window-filling dialog", async () => {
    parseDialogWindowRequestMock.mockReturnValue({
      dialogType: "BookEditModal",
      windowId: "dialog-1",
    })

    const { getByTestId } = render(<DialogWindowRoot />)

    await waitFor(() => expect(getByTestId("book-edit-modal")).toBeTruthy())
    expect(getByTestId("book-edit-modal").getAttribute("data-presentation")).toBe("window")
  })

  test("closes itself when the dialog type is unsupported", async () => {
    parseDialogWindowRequestMock.mockReturnValue({
      dialogType: "UnknownModal",
      windowId: "dialog-1",
    })

    render(<DialogWindowRoot />)

    await waitFor(() => expect(closeCurrentDialogWindowMock).toHaveBeenCalledTimes(1))
    expect(dialogGetParamsMock).not.toHaveBeenCalled()
  })
})
