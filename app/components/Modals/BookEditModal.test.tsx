import { BookModel } from "@/models/calibre"
import { act, fireEvent, render, waitFor } from "@testing-library/react"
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

const mockUseStores = vi.fn()
const mockGetDocumentAsync = vi.fn()
const mockFileToDataUrl = vi.fn()
let capturedOnUploadFormat:
  | ((params: { targetFormat?: string }) => Promise<{ success: boolean; format?: string }>)
  | undefined
let capturedImageUploaderProps: Record<string, unknown> | undefined
let capturedRootProps: Record<string, unknown> | undefined

const reactNativeMockFactory = () => ({
  ...((global as { __reactNativeMock?: Record<string, unknown> }).__reactNativeMock ?? {}),
})

vi.doMock("@/components", () => ({
  ...(global as { __componentsMock?: Record<string, unknown> }).__componentsMock,
  Button: ({
    children,
    onPress,
    testID,
    tx,
    disabled,
  }: {
    children?: ReactNode
    onPress?: () => void | Promise<void>
    testID?: string
    tx?: string
    disabled?: boolean
  }) => (
    <button
      data-testid={testID ?? tx}
      type="button"
      onClick={() => void onPress?.()}
      disabled={disabled}
    >
      {children ?? tx}
    </button>
  ),
  Heading: ({ children, tx }: { children?: ReactNode; tx?: string }) => (
    <div data-testid="modal-title">{children ?? tx}</div>
  ),
  HStack: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  FormImageUploader: (props: Record<string, unknown>) => {
    capturedImageUploaderProps = props
    return <div data-testid="form-image-uploader" />
  },
  BookEditFieldList: (props: {
    onUploadFormat?: (params: {
      targetFormat?: string
    }) => Promise<{ success: boolean; format?: string }>
  }) => {
    capturedOnUploadFormat = props.onUploadFormat
    return <div data-testid="book-edit-field-list" />
  },
}))

vi.doMock("./Body", () => ({
  Body: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}))

vi.doMock("./CloseButton", () => ({
  CloseButton: ({ onPress }: { onPress?: () => void }) => (
    <button data-testid="close-button" type="button" onClick={onPress}>
      Close
    </button>
  ),
}))

vi.doMock("./Header", () => ({
  Header: ({ children }: { children?: ReactNode }) => (
    <div data-testid="modal-header">{children}</div>
  ),
}))

vi.doMock("./ModalFooter", () => ({
  Footer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}))

vi.doMock("./Root", () => ({
  Root: ({ children, ...props }: { children?: ReactNode }) => {
    capturedRootProps = props
    return <div>{children}</div>
  },
}))

vi.doMock("@/models", () => ({
  useStores: mockUseStores,
}))

vi.doMock("mobx-react-lite", () => ({
  observer: <T,>(component: T) => component,
}))

vi.doMock("expo-document-picker", () => ({
  getDocumentAsync: mockGetDocumentAsync,
}))

vi.doMock("@/utils/fileToDataUrl", () => ({
  fileToDataUrl: mockFileToDataUrl,
}))

vi.doMock("react-native", reactNativeMockFactory)
vi.doMock(
  "/home/amka78/private/open-bookshelf/node_modules/react-native/index.js",
  reactNativeMockFactory,
)

const describe = localizeTestRegistrar(baseDescribe)
const test = localizeTestRegistrar(baseTest)

let BookEditModal: typeof import("./BookEditModal").BookEditModal
let BookEditModalTemplate: typeof import("./BookEditModal").BookEditModalTemplate

beforeAll(async () => {
  ;({ BookEditModal, BookEditModalTemplate } = await import("./BookEditModal"))
})

const createBook = () =>
  BookModel.create({
    id: 1,
    metaData: { title: "Test Book", formats: ["EPUB"] },
  })

describe("BookEditModal", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    capturedOnUploadFormat = undefined
    capturedImageUploaderProps = undefined
    capturedRootProps = undefined
  })

  test("params.imageHeaders が FormImageUploader に渡る", () => {
    render(
      <BookEditModalTemplate
        modal={
          {
            params: {
              imageUrl: "http://calibre/get/thumb/1/lib?sz=300x400",
              imageHeaders: { Authorization: "Digest abc123" },
              selectedBook: createBook(),
              fieldMetadataList: new Map(),
              tagBrowser: [],
              onOKPress: vi.fn(),
            },
            closeModal: vi.fn(),
          } as never
        }
      />,
    )

    expect(capturedImageUploaderProps).toMatchObject({
      defaultValue: "http://calibre/get/thumb/1/lib?sz=300x400",
      headers: { Authorization: "Digest abc123" },
    })
  })

  test("通常表示ではタイトルと閉じるボタンを表示する", () => {
    const { getByTestId } = render(
      <BookEditModalTemplate
        modal={
          {
            params: {
              selectedBook: createBook(),
              fieldMetadataList: new Map(),
              tagBrowser: [],
              onOKPress: vi.fn(),
            },
            closeModal: vi.fn(),
          } as never
        }
      />,
    )

    expect(getByTestId("modal-header")).toBeDefined()
    expect(getByTestId("modal-title")).toBeDefined()
    expect(getByTestId("close-button")).toBeDefined()
    expect(capturedRootProps).toMatchObject({ width: "94%", maxWidth: 960, maxHeight: "92%" })
  })

  test("子ウィンドウ表示ではタイトルと閉じるボタンを出さずウィンドウ全体を埋める", () => {
    const { queryByTestId, getByTestId } = render(
      <BookEditModalTemplate
        presentation="window"
        modal={
          {
            params: {
              selectedBook: createBook(),
              fieldMetadataList: new Map(),
              tagBrowser: [],
              onOKPress: vi.fn(),
            },
            closeModal: vi.fn(),
          } as never
        }
      />,
    )

    expect(queryByTestId("modal-header")).toBeNull()
    expect(queryByTestId("modal-title")).toBeNull()
    expect(queryByTestId("close-button")).toBeNull()
    // 保存・キャンセルはウィンドウ内のフッターに残る
    expect(getByTestId("common.ok")).toBeDefined()
    expect(getByTestId("common.cancel")).toBeDefined()
    expect(capturedRootProps).toMatchObject({ fillWindow: true })
  })

  test("dirty もアップロード予定もなければ OK は押せない", () => {
    const { getByTestId } = render(
      <BookEditModalTemplate
        modal={
          {
            params: {
              selectedBook: createBook(),
              fieldMetadataList: new Map(),
              tagBrowser: [],
              onOKPress: vi.fn(),
            },
            closeModal: vi.fn(),
          } as never
        }
      />,
    )

    expect(getByTestId("common.ok").hasAttribute("disabled")).toBe(true)
  })

  test("アップロード予定があれば dirty がなくても OK を押せて保存が走る", async () => {
    const onOKPress = vi.fn().mockResolvedValue(true)
    const closeModal = vi.fn()

    const { getByTestId } = render(
      <BookEditModalTemplate
        hasPendingUploads
        modal={
          {
            params: {
              selectedBook: createBook(),
              fieldMetadataList: new Map(),
              tagBrowser: [],
              onOKPress,
            },
            closeModal,
          } as never
        }
      />,
    )

    const okButton = getByTestId("common.ok")
    expect(okButton.hasAttribute("disabled")).toBe(false)

    fireEvent.click(okButton)

    await waitFor(() => expect(onOKPress).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(closeModal).toHaveBeenCalledTimes(1))
  })

  test("同一拡張子の差し替え（formats が dirty にならない）後も OK が押せる", async () => {
    const book = createBook()
    mockUseStores.mockReturnValue({
      calibreRootStore: {
        selectedLibrary: {
          id: "lib",
          selectedBook: book,
          fieldMetadataList: new Map(),
          tagBrowser: [],
        },
      },
    })
    mockGetDocumentAsync.mockResolvedValue({
      canceled: false,
      assets: [
        { name: "new.epub", uri: "file:///new.epub", size: 10, mimeType: "application/epub+zip" },
      ],
    })
    mockFileToDataUrl.mockResolvedValue("data:application/epub+zip;base64,AAAA")

    const { getByTestId } = render(
      <BookEditModal modal={{ params: { imageUrl: "" }, closeModal: vi.fn() } as never} />,
    )

    expect(getByTestId("common.ok").hasAttribute("disabled")).toBe(true)
    expect(capturedOnUploadFormat).toBeDefined()

    let result: { success: boolean; format?: string } | undefined
    await act(async () => {
      result = await capturedOnUploadFormat!({ targetFormat: "EPUB" })
    })
    expect(result!.success).toBe(true)

    await waitFor(() => expect(getByTestId("common.ok").hasAttribute("disabled")).toBe(false))
  })
})
