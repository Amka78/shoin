import {
  vi,
  afterEach,
  describe as baseDescribe,
  test as baseTest,
  beforeAll,
  beforeEach,
  expect,
} from "vitest"
import { useStores } from "@/models"
import { useNavigation, useRoute } from "@react-navigation/native"
import { act, renderHook } from "@testing-library/react"
import * as DocumentPicker from "expo-document-picker"
import { localizeTestRegistrar } from "../../../test/test-name-i18n"

const describe = localizeTestRegistrar(baseDescribe)
const test = localizeTestRegistrar(baseTest)

const mockUseConvergence = vi.fn()
const mockUseDeleteBook = vi.fn()
const mockUseDownloadBook = vi.fn()
const mockUseOpenViewer = vi.fn()
const mockUseElectrobunModal = vi.fn()
const mockShareShare = vi.fn()
const mockEditBook = vi.fn()
const mockGetBookDownloadUrl = vi.fn()
const mockSendBookByEmail = vi.fn()
const reactNativeMockFactory = () => ({
  ...((global as { __reactNativeMock?: Record<string, unknown> }).__reactNativeMock ?? {}),
  Share: { share: mockShareShare },
})

vi.doMock("react-native", reactNativeMockFactory)
vi.doMock(
  "/home/amka78/private/open-bookshelf/node_modules/react-native/index.js",
  reactNativeMockFactory,
)

vi.doMock("@/services/api", () => ({
  api: {
    getBookDownloadUrl: mockGetBookDownloadUrl,
    editBook: mockEditBook,
    sendBookByEmail: mockSendBookByEmail,
  },
}))

vi.doMock("@/hooks/useConvergence", () => ({
  useConvergence: mockUseConvergence,
}))

vi.doMock("../../hooks/useDeleteBook", () => ({
  useDeleteBook: mockUseDeleteBook,
}))

vi.doMock("../../hooks/useDownloadBook", () => ({
  useDownloadBook: mockUseDownloadBook,
}))

vi.doMock("../../hooks/useOpenViewer", () => ({
  useOpenViewer: mockUseOpenViewer,
}))

vi.doMock("@/hooks/useElectrobunModal", () => ({
  useElectrobunModal: mockUseElectrobunModal,
}))

vi.doMock("@/utils/fileToDataUrl", () => ({
  fileToDataUrl: vi.fn().mockResolvedValue("data:application/epub+zip;base64,abc123"),
}))

let useBookDetail: typeof import("./useBookDetail").useBookDetail

beforeAll(async () => {
  ;({ useBookDetail } = await import("./useBookDetail"))
})

describe("useBookDetail", () => {
  const mockNavigate = vi.fn()
  const mockGoBack = vi.fn()
  const mockSetOptions = vi.fn()
  const mockOnLinkPress = vi.fn()
  const mockOpenViewerExecute = vi.fn()
  const mockDeleteBookExecute = vi.fn()
  const mockDownloadBookExecute = vi.fn()
  const mockOpenModal = vi.fn()
  const mockModal = { openModal: mockOpenModal } as Record<string, unknown>

  const mockSelectedBook = {
    id: 1,
    metaData: {
      title: "Test Book",
      formats: ["EPUB", "PDF"],
      setProp: vi.fn(),
    },
  }

  const mockGetReadingStatus = vi.fn().mockReturnValue(null)

  const mockFieldMetadataList = {}
  const mockBookDisplayFields = ["title", "authors"]

  const mockSelectedLibrary = {
    id: "lib1",
    selectedBook: mockSelectedBook,
    fieldMetadataList: mockFieldMetadataList,
    bookDisplayFields: mockBookDisplayFields,
  }

  const mockCalibreRootStore = {
    selectedLibrary: mockSelectedLibrary,
    getReadingStatus: mockGetReadingStatus,
    markTagBrowserDirty: vi.fn(),
  }

  const mockRoute = {
    params: {
      imageUrl: "https://example.com/image.jpg",
      onLinkPress: mockOnLinkPress,
    },
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  beforeEach(() => {
    vi.clearAllMocks()

    // Setup mocks
    ;(useStores as vi.Mock).mockReturnValue({
      calibreRootStore: mockCalibreRootStore,
    })
    ;(useNavigation as vi.Mock).mockReturnValue({
      navigate: mockNavigate,
      goBack: mockGoBack,
      setOptions: mockSetOptions,
    })
    ;(useRoute as vi.Mock).mockReturnValue(mockRoute)
    mockUseElectrobunModal.mockReturnValue(mockModal)
    mockUseConvergence.mockReturnValue({
      isLarge: false,
    })
    mockUseOpenViewer.mockReturnValue({
      execute: mockOpenViewerExecute,
    })
    mockUseDeleteBook.mockReturnValue({
      execute: mockDeleteBookExecute,
    })
    mockUseDownloadBook.mockReturnValue({
      execute: mockDownloadBookExecute,
    })
    mockGetBookDownloadUrl.mockReturnValue("https://example.com/download/EPUB/1")
    mockEditBook.mockResolvedValue({ kind: "ok", data: {} })
    mockSendBookByEmail.mockResolvedValue({ kind: "ok" })
    mockShareShare.mockResolvedValue(undefined)
  })

  test("should return hook successfully", () => {
    const { result } = renderHook(() => useBookDetail())

    expect(result.current).toBeDefined()
  })

  test("should have book detail methods", () => {
    const { result } = renderHook(() => useBookDetail())

    expect(result.current.handleOpenBook).toBeDefined()
    expect(result.current.handleDownloadBook).toBeDefined()
    expect(result.current.handleDeleteBook).toBeDefined()
    expect(result.current.handleEditBook).toBeDefined()
    expect(result.current.handleConvertBook).toBeDefined()
    expect(result.current.handleShareLink).toBeDefined()
  })

  test("should set header title on mount", () => {
    renderHook(() => useBookDetail())

    expect(mockSetOptions).toHaveBeenCalled()
  })

  test("navigates to the edit screen when no custom edit action is provided", () => {
    const { result } = renderHook(() => useBookDetail())

    result.current.handleEditBook()

    expect(mockNavigate).toHaveBeenCalledWith("BookEdit", {
      imageUrl: "https://example.com/image.jpg",
    })
  })

  test("executes the default open viewer action when no custom open action is provided", async () => {
    const { result } = renderHook(() => useBookDetail())

    await act(async () => {
      await result.current.handleOpenBook()
    })

    expect(mockOpenViewerExecute).toHaveBeenCalledWith(mockModal)
  })

  test("executes the custom open action instead of the default viewer action when provided", async () => {
    const customOpenAction = vi.fn().mockResolvedValue(undefined)
    ;(useRoute as vi.Mock).mockReturnValue({
      params: {
        ...mockRoute.params,
        onOpenBookAction: customOpenAction,
      },
    })

    const { result } = renderHook(() => useBookDetail())

    await act(async () => {
      await result.current.handleOpenBook()
    })

    expect(customOpenAction).toHaveBeenCalledTimes(1)
    expect(mockOpenViewerExecute).not.toHaveBeenCalled()
  })

  test("executes the default download action when no custom download action is provided", async () => {
    const { result } = renderHook(() => useBookDetail())

    await act(async () => {
      await result.current.handleDownloadBook()
    })

    expect(mockDownloadBookExecute).toHaveBeenCalledWith(mockModal)
  })

  test("executes the custom download action instead of the default download flow when provided", async () => {
    const customDownloadAction = vi.fn().mockResolvedValue(undefined)
    ;(useRoute as vi.Mock).mockReturnValue({
      params: {
        ...mockRoute.params,
        onDownloadBookAction: customDownloadAction,
      },
    })

    const { result } = renderHook(() => useBookDetail())

    await act(async () => {
      await result.current.handleDownloadBook()
    })

    expect(customDownloadAction).toHaveBeenCalledTimes(1)
    expect(mockDownloadBookExecute).not.toHaveBeenCalled()
  })

  test("executes the default delete action when no custom delete action is provided", async () => {
    const { result } = renderHook(() => useBookDetail())

    await act(async () => {
      await result.current.handleDeleteBook()
    })

    expect(mockDeleteBookExecute).toHaveBeenCalledWith(mockModal)
  })

  test("executes the custom delete action instead of the default delete flow when provided", async () => {
    const customDeleteAction = vi.fn().mockResolvedValue(undefined)
    ;(useRoute as vi.Mock).mockReturnValue({
      params: {
        ...mockRoute.params,
        onDeleteBookAction: customDeleteAction,
      },
    })

    const { result } = renderHook(() => useBookDetail())

    await act(async () => {
      await result.current.handleDeleteBook()
    })

    expect(customDeleteAction).toHaveBeenCalledTimes(1)
    expect(mockDeleteBookExecute).not.toHaveBeenCalled()
  })

  test("uses the custom edit navigation callback instead of screen navigation when provided", () => {
    const customEditNavigation = vi.fn()
    ;(useRoute as vi.Mock).mockReturnValue({
      params: {
        ...mockRoute.params,
        onNavigateToBookEdit: customEditNavigation,
      },
    })

    const { result } = renderHook(() => useBookDetail())

    result.current.handleEditBook()

    expect(customEditNavigation).toHaveBeenCalledWith({
      imageUrl: "https://example.com/image.jpg",
    })
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  test("calls the field link callback and returns to the previous screen when a field is pressed", () => {
    const { result } = renderHook(() => useBookDetail())

    result.current.handleFieldPress("authors:asimov")

    expect(mockOnLinkPress).toHaveBeenCalledWith("authors:asimov")
    expect(mockGoBack).toHaveBeenCalledTimes(1)
  })

  describe("handleConvertBook", () => {
    test("On small screens (isLarge=false), navigate to the BookConvert screen", () => {
      mockUseConvergence.mockReturnValue({ isLarge: false })

      const { result } = renderHook(() => useBookDetail())

      result.current.handleConvertBook()

      expect(mockNavigate).toHaveBeenCalledWith("BookConvert", {
        imageUrl: "https://example.com/image.jpg",
      })
      expect(mockOpenModal).not.toHaveBeenCalled()
    })

    test("On small screens, use the custom convert navigation callback when provided", () => {
      const customConvertNavigation = vi.fn()
      mockUseConvergence.mockReturnValue({ isLarge: false })
      ;(useRoute as vi.Mock).mockReturnValue({
        params: {
          ...mockRoute.params,
          onNavigateToBookConvert: customConvertNavigation,
        },
      })

      const { result } = renderHook(() => useBookDetail())

      result.current.handleConvertBook()

      expect(customConvertNavigation).toHaveBeenCalledWith({
        imageUrl: "https://example.com/image.jpg",
      })
      expect(mockNavigate).not.toHaveBeenCalled()
      expect(mockOpenModal).not.toHaveBeenCalled()
    })

    test("On large screens (isLarge=true), open the BookConvertModal", () => {
      mockUseConvergence.mockReturnValue({ isLarge: true })

      const { result } = renderHook(() => useBookDetail())

      result.current.handleConvertBook()

      expect(mockOpenModal).toHaveBeenCalledWith("BookConvertModal", {
        imageUrl: "https://example.com/image.jpg",
      })
      expect(mockNavigate).not.toHaveBeenCalled()
    })
  })

  describe("handleShareLink", () => {
    test("opens format select modal when book has multiple formats", async () => {
      const { result } = renderHook(() => useBookDetail())

      await act(async () => {
        await result.current.handleShareLink()
      })

      expect(mockOpenModal).toHaveBeenCalledWith(
        "FormatSelectModal",
        expect.objectContaining({ formats: ["EPUB", "PDF"] }),
      )
    })

    test("calls Share.share directly when book has a single format", async () => {
      const singleFormatBook = {
        ...mockSelectedBook,
        metaData: { ...mockSelectedBook.metaData, formats: ["EPUB"] },
      }
      ;(useStores as vi.Mock).mockReturnValue({
        calibreRootStore: {
          selectedLibrary: {
            ...mockSelectedLibrary,
            selectedBook: singleFormatBook,
          },
          getReadingStatus: mockGetReadingStatus,
        },
      })

      const { result } = renderHook(() => useBookDetail())

      await act(async () => {
        await result.current.handleShareLink()
      })

      expect(mockGetBookDownloadUrl).toHaveBeenCalledWith("EPUB", 1, "lib1")
      expect(mockShareShare).toHaveBeenCalledWith(
        expect.objectContaining({ url: "https://example.com/download/EPUB/1" }),
      )
    })

    test("does nothing when book has no formats", async () => {
      const noFormatsBook = {
        ...mockSelectedBook,
        metaData: { ...mockSelectedBook.metaData, formats: [] },
      }
      ;(useStores as vi.Mock).mockReturnValue({
        calibreRootStore: {
          selectedLibrary: {
            ...mockSelectedLibrary,
            selectedBook: noFormatsBook,
          },
          getReadingStatus: mockGetReadingStatus,
        },
      })

      const { result } = renderHook(() => useBookDetail())

      await act(async () => {
        await result.current.handleShareLink()
      })

      expect(mockShareShare).not.toHaveBeenCalled()
      expect(mockOpenModal).not.toHaveBeenCalled()
    })
  })

  describe("handleSendByEmail", () => {
    test("opens an error modal when no formats are available", () => {
      const noFormatsBook = {
        ...mockSelectedBook,
        metaData: { ...mockSelectedBook.metaData, formats: [] },
      }
      ;(useStores as vi.Mock).mockReturnValue({
        calibreRootStore: {
          selectedLibrary: {
            ...mockSelectedLibrary,
            selectedBook: noFormatsBook,
          },
          getReadingStatus: mockGetReadingStatus,
        },
      })

      const { result } = renderHook(() => useBookDetail())

      result.current.handleSendByEmail()

      expect(mockOpenModal).toHaveBeenCalledWith("ErrorModal", {
        titleTx: "common.error",
        messageTx: "emailDelivery.noFormats",
      })
    })

    test("opens the format select modal when multiple email formats are available", () => {
      const { result } = renderHook(() => useBookDetail())

      result.current.handleSendByEmail()

      expect(mockOpenModal).toHaveBeenCalledWith(
        "FormatSelectModal",
        expect.objectContaining({
          titleTx: "emailDelivery.selectFormat",
          messageTx: "emailDelivery.selectFormatMessage",
          formats: ["EPUB", "PDF"],
        }),
      )
    })

    test("opens a send confirmation modal after selecting an email format", () => {
      const { result } = renderHook(() => useBookDetail())

      result.current.handleSendByEmail()

      const formatModalParams = mockOpenModal.mock.calls[0]?.[1] as
        | { onSelectFormat?: (format: string) => void }
        | undefined

      formatModalParams?.onSelectFormat?.("PDF")

      expect(mockOpenModal).toHaveBeenNthCalledWith(
        2,
        "ConfirmModal",
        expect.objectContaining({
          titleTx: "emailDelivery.confirmTitle",
          okTx: "emailDelivery.send",
          message: expect.any(String),
        }),
      )
    })

    test("shows a sent message after confirming email delivery", async () => {
      const { result } = renderHook(() => useBookDetail())

      result.current.handleSendByEmail()

      const formatModalParams = mockOpenModal.mock.calls[0]?.[1] as
        | { onSelectFormat?: (format: string) => void }
        | undefined
      formatModalParams?.onSelectFormat?.("PDF")

      const confirmParams = mockOpenModal.mock.calls[1]?.[1] as
        | { onOKPress?: () => Promise<void> }
        | undefined

      await act(async () => {
        await confirmParams?.onOKPress?.()
      })

      expect(mockSendBookByEmail).toHaveBeenCalledWith("lib1", 1, "PDF")
      expect(mockOpenModal).toHaveBeenNthCalledWith(3, "ErrorModal", {
        titleTx: "emailDelivery.sentTitle",
        messageTx: "emailDelivery.sentMessage",
      })
    })

    test("shows an error message when email delivery fails", async () => {
      mockSendBookByEmail.mockResolvedValueOnce({ kind: "bad-data" })
      const { result } = renderHook(() => useBookDetail())

      result.current.handleSendByEmail()

      const formatModalParams = mockOpenModal.mock.calls[0]?.[1] as
        | { onSelectFormat?: (format: string) => void }
        | undefined
      formatModalParams?.onSelectFormat?.("PDF")

      const confirmParams = mockOpenModal.mock.calls[1]?.[1] as
        | { onOKPress?: () => Promise<void> }
        | undefined

      await act(async () => {
        await confirmParams?.onOKPress?.()
      })

      expect(mockOpenModal).toHaveBeenNthCalledWith(3, "ErrorModal", {
        titleTx: "common.error",
        messageTx: "emailDelivery.errorMessage",
      })
    })
  })

  describe("format management", () => {
    test("shows a success modal after deleting a format", async () => {
      const { result } = renderHook(() => useBookDetail())

      await act(async () => {
        await result.current.handleDeleteFormat("PDF")
      })

      expect(mockEditBook).toHaveBeenCalledWith("lib1", 1, {
        changes: { removed_formats: ["PDF"] },
        loaded_book_ids: [1],
      })
      expect(mockOpenModal).toHaveBeenCalledWith("ErrorModal", {
        titleTx: "common.ok",
        messageTx: "bookFormatList.deleteSuccess",
      })
    })

    test("shows a success modal after uploading a format", async () => {
      vi.spyOn(DocumentPicker, "getDocumentAsync").mockResolvedValue({
        canceled: false,
        assets: [
          {
            name: "uploaded.epub",
            uri: "file:///tmp/uploaded.epub",
            mimeType: "application/epub+zip",
          },
        ],
      } as unknown as DocumentPicker.DocumentPickerResult)

      const { result } = renderHook(() => useBookDetail())

      await act(async () => {
        await result.current.handleUploadFormat()
      })

      expect(mockEditBook).toHaveBeenCalledWith("lib1", 1, {
        changes: {
          added_formats: [
            expect.objectContaining({
              ext: "EPUB",
              name: "uploaded.epub",
              data_url: expect.stringContaining("data:"),
            }),
          ],
        },
        loaded_book_ids: [1],
      })
      expect(mockOpenModal).toHaveBeenCalledWith("ErrorModal", {
        titleTx: "common.ok",
        messageTx: "bookFormatList.uploadSuccess",
      })
    })
  })
})
