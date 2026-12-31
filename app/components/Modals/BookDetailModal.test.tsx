import { fireEvent, render, waitFor } from "@testing-library/react"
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
const mockGetBookThumbnailUrl = vi.fn()
const openViewerExecuteMock = vi.fn()

vi.doMock("@/models", () => ({
  useStores: useStoresMock,
}))

vi.doMock("@/services/api", () => ({
  api: {
    getBookThumbnailUrl: mockGetBookThumbnailUrl,
  },
}))

vi.doMock("@/hooks/useOpenViewer", () => ({
  useOpenViewer: () => ({ execute: openViewerExecuteMock }),
}))

vi.doMock("@/hooks/useDeleteBook", () => ({
  useDeleteBook: () => ({ execute: vi.fn() }),
}))

vi.doMock("@/hooks/useDownloadBook", () => ({
  useDownloadBook: () => ({ execute: vi.fn() }),
}))

vi.doMock("@/components", () => ({
  ...(global as { __componentsMock?: Record<string, unknown> }).__componentsMock,
  BookDetailFieldList: ({ fillHeight }: { fillHeight?: boolean }) => (
    <div data-testid="book-detail-field-list" data-fill-height={String(Boolean(fillHeight))} />
  ),
  BookDetailMenu: ({
    onOpenBook,
    onConvertBook,
    onEditBook,
    onRunCoverOcr,
  }: {
    onOpenBook?: () => void
    onConvertBook?: () => void
    onEditBook?: () => void
    onRunCoverOcr?: () => void
  }) => (
    <div>
      <button data-testid="book-detail-open" type="button" onClick={onOpenBook}>
        OPEN
      </button>
      <button data-testid="book-detail-convert" type="button" onClick={onConvertBook}>
        CONVERT
      </button>
      <button data-testid="book-detail-edit" type="button" onClick={onEditBook}>
        EDIT
      </button>
      <button data-testid="book-detail-run-cover-ocr" type="button" onClick={onRunCoverOcr}>
        OCR
      </button>
    </div>
  ),
  BookImageItem: ({
    coverWidth,
    coverHeight,
    source,
  }: {
    coverWidth?: number
    coverHeight?: number
    source?: unknown
  }) => (
    <div
      data-testid="book-detail-image"
      data-cover={`${coverWidth}x${coverHeight}`}
      data-source-headers={
        source && typeof source === "object" && "headers" in source
          ? JSON.stringify((source as { headers?: Record<string, string> }).headers)
          : ""
      }
    />
  ),
  Box: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  HStack: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Heading: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  VStack: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}))

vi.doMock("./Body", () => ({
  Body: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}))

vi.doMock("./CloseButton", () => ({
  CloseButton: ({ onPress }: { onPress?: () => void }) => (
    <button type="button" onClick={onPress}>
      close
    </button>
  ),
}))

vi.doMock("./Header", () => ({
  Header: ({ children }: { children?: ReactNode }) => (
    <div data-testid="book-detail-header">{children}</div>
  ),
}))

vi.doMock("./Root", () => ({
  Root: ({
    children,
    embedded,
    width,
    maxWidth,
  }: {
    children?: ReactNode
    embedded?: boolean
    width?: string | number
    maxWidth?: string | number
  }) => (
    <div
      data-testid="book-detail-root"
      data-embedded={String(Boolean(embedded))}
      data-width={String(width ?? "")}
      data-max-width={String(maxWidth ?? "")}
    >
      {children}
    </div>
  ),
}))

let BookDetailModal: typeof import("./BookDetailModal").BookDetailModal
let BookDetailModalContent: typeof import("./BookDetailModal").BookDetailModalContent

beforeAll(async () => {
  ;({ BookDetailModal, BookDetailModalContent } = await import("./BookDetailModal"))
})

describe("BookDetailModal", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetBookThumbnailUrl.mockReturnValue("https://example.com/ocr-image.jpg")
    useStoresMock.mockReturnValue({
      calibreRootStore: {
        selectedLibrary: {
          id: "lib1",
          bookDisplayFields: [],
          fieldMetadataList: new Map(),
          selectedBook: {
            id: 1,
            metaData: {
              title: "Test Book",
            },
          },
        },
      },
    })
  })

  test("opens the OCR review modal when OCR is requested from the detail modal", () => {
    const openModal = vi.fn()

    const { getByTestId } = render(
      <BookDetailModal
        modal={
          {
            openModal,
            closeModal: vi.fn(),
            params: {
              imageUrl: "https://example.com/cover.jpg",
            },
          } as never
        }
      />,
    )

    fireEvent.click(getByTestId("book-detail-run-cover-ocr"))

    expect(mockGetBookThumbnailUrl).toHaveBeenCalledWith(1, "lib1", "1200x1600")
    expect(openModal).toHaveBeenCalledWith("BookOcrReviewModal", {
      imageUrl: "https://example.com/ocr-image.jpg",
    })
  })

  test("opens the convert modal from the detail modal", () => {
    const openModal = vi.fn()

    const { getByTestId } = render(
      <BookDetailModal
        modal={
          {
            openModal,
            closeModal: vi.fn(),
            params: { imageUrl: "https://example.com/cover.jpg" },
          } as never
        }
      />,
    )

    fireEvent.click(getByTestId("book-detail-convert"))

    expect(openModal).toHaveBeenCalledWith("BookConvertModal", {
      imageUrl: "https://example.com/cover.jpg",
    })
  })

  test("opens the edit modal with the cover image", () => {
    const openModal = vi.fn()

    const { getByTestId } = render(
      <BookDetailModal
        modal={
          {
            openModal,
            closeModal: vi.fn(),
            params: { imageUrl: "https://example.com/cover.jpg" },
          } as never
        }
      />,
    )

    fireEvent.click(getByTestId("book-detail-edit"))

    expect(openModal).toHaveBeenCalledWith("BookEditModal", {
      imageUrl: "https://example.com/cover.jpg",
      imageHeaders: undefined,
    })
  })

  test("opens the viewer and closes the detail modal", async () => {
    const closeModal = vi.fn()

    const { getByTestId } = render(
      <BookDetailModal
        modal={
          {
            openModal: vi.fn(),
            closeModal,
            params: { imageUrl: "https://example.com/cover.jpg" },
          } as never
        }
      />,
    )

    fireEvent.click(getByTestId("book-detail-open"))

    await waitFor(() => expect(closeModal).toHaveBeenCalledTimes(1))
    expect(openViewerExecuteMock).toHaveBeenCalledTimes(1)
  })

  test("lays out the cover and the fields in two columns on desktop", () => {
    const { getByTestId } = render(
      <BookDetailModal
        modal={
          {
            openModal: vi.fn(),
            closeModal: vi.fn(),
            params: { imageUrl: "https://example.com/cover.jpg" },
          } as never
        }
      />,
    )

    const root = getByTestId("book-detail-root")
    // 表示項目に合わせて幅を自動（内容サイズ）にし、画面幅いっぱいには広げない
    expect(root.getAttribute("data-width")).toBe("auto")
    expect(root.getAttribute("data-max-width")).toBe("96%")
    expect(getByTestId("book-detail-image").getAttribute("data-cover")).toBe("320x400")
    expect(getByTestId("book-detail-field-list").getAttribute("data-fill-height")).toBe("true")
  })

  test("passes the auth headers to the cover image", () => {
    const { getByTestId } = render(
      <BookDetailModal
        modal={
          {
            openModal: vi.fn(),
            closeModal: vi.fn(),
            params: {
              imageUrl: "https://example.com/cover.jpg",
              imageHeaders: { Authorization: "Digest abc" },
            },
          } as never
        }
      />,
    )

    expect(getByTestId("book-detail-image").getAttribute("data-source-headers")).toBe(
      JSON.stringify({ Authorization: "Digest abc" }),
    )
  })

  test("fills the dialog window without its own header when presentation is window", () => {
    const { getByTestId, queryByTestId } = render(
      <BookDetailModalContent
        modal={
          {
            openModal: vi.fn(),
            closeModal: vi.fn(),
          } as never
        }
        imageUrl="https://example.com/cover.jpg"
        openBook={vi.fn()}
        closeDetail={vi.fn()}
        presentation="window"
      />,
    )

    const root = getByTestId("book-detail-root")
    expect(root.getAttribute("data-embedded")).toBe("true")
    expect(root.getAttribute("data-width")).toBe("")
    // 子ウィンドウはネイティブのタイトルバー側に閉じるボタンがあるため出さない
    expect(queryByTestId("book-detail-header")).toBeNull()
  })
})
