import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

vi.doMock("@/utils/electrobunBridge", () => ({
  closeViewerWindow: vi.fn(async () => {}),
  getElectrobunWindowId: vi.fn(() => "viewer-1"),
  isElectrobun: vi.fn(() => true),
}))

// vitest-setup.ts が react-native（Platform.OS = "web"）をモックしている
import { Platform } from "react-native"

type BridgeModule = typeof import("@/utils/electrobunBridge")
type ViewerWindowModule = typeof import("@/utils/viewerWindow")

let isElectrobunMock: ReturnType<typeof vi.fn>
let closeViewerWindowMock: ReturnType<typeof vi.fn>
let getElectrobunWindowIdMock: ReturnType<typeof vi.fn>
let isViewerWindow: ViewerWindowModule["isViewerWindow"]
let closeCurrentViewerWindow: ViewerWindowModule["closeCurrentViewerWindow"]
let exitViewerOrGoBack: ViewerWindowModule["exitViewerOrGoBack"]
let parseViewerWindowRequest: ViewerWindowModule["parseViewerWindowRequest"]

function setSearch(search: string) {
  // replaceState の URL 引数に "" を渡すと jsdom では現在の URL がそのまま維持され、
  // パラメータが消えない。クエリを明示的に組み立て直して置き換える。
  const url = new URL(window.location.href)
  url.search = search
  window.history.replaceState({}, "", url.toString())
}

beforeAll(async () => {
  const bridge: BridgeModule = await import("@/utils/electrobunBridge")
  isElectrobunMock = bridge.isElectrobun as ReturnType<typeof vi.fn>
  closeViewerWindowMock = bridge.closeViewerWindow as ReturnType<typeof vi.fn>
  getElectrobunWindowIdMock = bridge.getElectrobunWindowId as ReturnType<typeof vi.fn>

  const mod: ViewerWindowModule = await import("@/utils/viewerWindow")
  isViewerWindow = mod.isViewerWindow
  closeCurrentViewerWindow = mod.closeCurrentViewerWindow
  exitViewerOrGoBack = mod.exitViewerOrGoBack
  parseViewerWindowRequest = mod.parseViewerWindowRequest
})

beforeEach(() => {
  isElectrobunMock.mockReturnValue(true)
  getElectrobunWindowIdMock.mockReturnValue("viewer-1")
  closeViewerWindowMock.mockClear()
})

afterEach(() => {
  setSearch("")
})

describe("isViewerWindow", () => {
  test("false on non-web platforms", () => {
    const osSpy = vi.spyOn(Platform, "OS", "get").mockReturnValue("android")
    try {
      setSearch("?viewerTab=Viewer")
      expect(isViewerWindow()).toBe(false)
    } finally {
      osSpy.mockRestore()
    }
  })

  test("false without viewer params", () => {
    setSearch("")
    expect(isViewerWindow()).toBe(false)

    setSearch("?foo=bar")
    expect(isViewerWindow()).toBe(false)
  })

  test("true with each viewer param", () => {
    setSearch("?viewerTab=Viewer")
    expect(isViewerWindow()).toBe(true)

    setSearch("?viewerBookId=12")
    expect(isViewerWindow()).toBe(true)

    setSearch("?viewerLibraryId=library-1")
    expect(isViewerWindow()).toBe(true)

    setSearch("?viewerFormat=EPUB")
    expect(isViewerWindow()).toBe(true)
  })
})

describe("parseViewerWindowRequest", () => {
  test("parses a full viewer request", () => {
    setSearch("?viewerTab=Viewer&viewerBookId=12&viewerLibraryId=library-1&viewerFormat=EPUB")
    expect(parseViewerWindowRequest()).toEqual({
      route: "Viewer",
      request: { bookId: 12, libraryId: "library-1", format: "EPUB" },
    })
  })

  test("uses PDFViewer route for PDF format and explicit viewerTab", () => {
    setSearch("?viewerTab=PDFViewer&viewerBookId=3&viewerLibraryId=library-1&viewerFormat=PDF")
    expect(parseViewerWindowRequest()).toEqual({
      route: "PDFViewer",
      request: { bookId: 3, libraryId: "library-1", format: "PDF" },
    })
  })

  test("infers PDFViewer from the format when viewerTab is missing", () => {
    setSearch("?viewerBookId=3&viewerLibraryId=library-1&viewerFormat=PDF")
    expect(parseViewerWindowRequest()?.route).toBe("PDFViewer")
  })

  test("keeps Viewer route when viewerTab is Viewer even for PDF format", () => {
    setSearch("?viewerTab=Viewer&viewerBookId=3&viewerLibraryId=library-1&viewerFormat=PDF")
    expect(parseViewerWindowRequest()?.route).toBe("Viewer")
  })

  test("returns null when required params are missing", () => {
    setSearch("?viewerBookId=12")
    expect(parseViewerWindowRequest()).toBeNull()

    setSearch("?viewerBookId=12&viewerLibraryId=library-1")
    expect(parseViewerWindowRequest()).toBeNull()

    setSearch("?viewerTab=Viewer&viewerLibraryId=library-1&viewerFormat=EPUB")
    expect(parseViewerWindowRequest()).toBeNull()

    setSearch("")
    expect(parseViewerWindowRequest()).toBeNull()
  })

  test("returns null for a non-numeric book id", () => {
    setSearch("?viewerTab=Viewer&viewerBookId=abc&viewerLibraryId=library-1&viewerFormat=EPUB")
    expect(parseViewerWindowRequest()).toBeNull()
  })
})

describe("closeCurrentViewerWindow", () => {
  test("closes the window with the injected window id in a viewer window", async () => {
    setSearch("?viewerTab=Viewer")
    await closeCurrentViewerWindow()
    expect(closeViewerWindowMock).toHaveBeenCalledTimes(1)
    expect(closeViewerWindowMock).toHaveBeenCalledWith("viewer-1")
  })

  test("no-op outside a viewer window", async () => {
    setSearch("")
    await closeCurrentViewerWindow()
    expect(closeViewerWindowMock).not.toHaveBeenCalled()
  })

  test("no-op when the bridge is unavailable", async () => {
    setSearch("?viewerTab=Viewer")
    isElectrobunMock.mockReturnValue(false)
    await closeCurrentViewerWindow()
    expect(closeViewerWindowMock).not.toHaveBeenCalled()
  })
})

describe("exitViewerOrGoBack", () => {
  test("goes back in a normal window", async () => {
    setSearch("")
    const goBack = vi.fn()
    await exitViewerOrGoBack({ goBack })
    expect(goBack).toHaveBeenCalledTimes(1)
    expect(closeViewerWindowMock).not.toHaveBeenCalled()
  })

  test("closes the window instead of going back in a viewer window", async () => {
    setSearch("?viewerTab=Viewer")
    const goBack = vi.fn()
    await exitViewerOrGoBack({ goBack })
    expect(goBack).not.toHaveBeenCalled()
    expect(closeViewerWindowMock).toHaveBeenCalledWith("viewer-1")
  })
})
