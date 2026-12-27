import { renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const useModalMock = vi.fn()

vi.doMock("@/hooks/useElectrobunModal", () => ({
  useElectrobunModal: () => useModalMock(),
}))

const makeActions = () => ({
  onNavigate: vi.fn(),
  onGoToFirstPage: vi.fn(),
  onGoToLastPage: vi.fn(),
  onToggleMenu: vi.fn(),
  onCloseMenu: vi.fn(),
  onOpenToc: vi.fn(),
  onToggleFullscreen: vi.fn(),
  onToggleAnnotationPanel: vi.fn(),
  onAddBookmark: vi.fn(),
  onToggleAutoPageTurning: vi.fn(),
})

let useViewerKeyboardShortcuts: typeof import("./useViewerKeyboardShortcuts").useViewerKeyboardShortcuts
let toggleWebFullscreen: typeof import("./useViewerKeyboardShortcuts").toggleWebFullscreen

beforeAll(async () => {
  ;({ useViewerKeyboardShortcuts, toggleWebFullscreen } = await import(
    "./useViewerKeyboardShortcuts"
  ))
})

describe("useViewerKeyboardShortcuts", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useModalMock.mockReturnValue({ currentModal: null })
    document.body.innerHTML = ""
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const pressKey = (key: string, init: KeyboardEventInit = {}) => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init }))
  }

  // ---- ページ送り（矢印キー） ----

  test("LTR (pageDirection: right): right key advances, left key goes back", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() =>
      useViewerKeyboardShortcuts(actions, { pageDirection: "right" }),
    )

    pressKey("ArrowRight")
    expect(actions.onNavigate).toHaveBeenLastCalledWith("next")

    pressKey("ArrowLeft")
    expect(actions.onNavigate).toHaveBeenLastCalledWith("previous")

    unmount()
  })

  test("RTL (pageDirection: left): left key advances, right key goes back", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    pressKey("ArrowLeft")
    expect(actions.onNavigate).toHaveBeenLastCalledWith("next")

    pressKey("ArrowRight")
    expect(actions.onNavigate).toHaveBeenLastCalledWith("previous")

    unmount()
  })

  test("defaults to RTL (pageDirection: left) when not specified", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    pressKey("ArrowLeft")
    expect(actions.onNavigate).toHaveBeenLastCalledWith("next")

    unmount()
  })

  test("Space advances to the next page", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    pressKey(" ")
    expect(actions.onNavigate).toHaveBeenCalledTimes(1)
    expect(actions.onNavigate).toHaveBeenCalledWith("next")

    unmount()
  })

  test("Home goes to the first page, End to the last page", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    pressKey("Home")
    expect(actions.onGoToFirstPage).toHaveBeenCalledTimes(1)

    pressKey("End")
    expect(actions.onGoToLastPage).toHaveBeenCalledTimes(1)

    unmount()
  })

  test("utility shortcut keys trigger their actions", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    pressKey("m")
    expect(actions.onToggleMenu).toHaveBeenCalledTimes(1)

    pressKey("Escape")
    expect(actions.onCloseMenu).toHaveBeenCalledTimes(1)

    pressKey("t")
    expect(actions.onOpenToc).toHaveBeenCalledTimes(1)

    pressKey("f")
    expect(actions.onToggleFullscreen).toHaveBeenCalledTimes(1)

    pressKey("a")
    expect(actions.onToggleAnnotationPanel).toHaveBeenCalledTimes(1)

    pressKey("b")
    expect(actions.onAddBookmark).toHaveBeenCalledTimes(1)

    pressKey("p")
    expect(actions.onToggleAutoPageTurning).toHaveBeenCalledTimes(1)

    unmount()
  })

  test("uppercase variant of letter shortcuts also works", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    pressKey("T")
    expect(actions.onOpenToc).toHaveBeenCalledTimes(1)

    unmount()
  })

  test("navigation keys are ignored when navigationEnabled is false", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() =>
      useViewerKeyboardShortcuts(actions, { navigationEnabled: false }),
    )

    pressKey("ArrowLeft")
    pressKey(" ")
    pressKey("Home")
    pressKey("End")
    expect(actions.onNavigate).not.toHaveBeenCalled()
    expect(actions.onGoToFirstPage).not.toHaveBeenCalled()
    expect(actions.onGoToLastPage).not.toHaveBeenCalled()

    // ユーティリティ系キー（m）は navigationEnabled の影響を受けない
    pressKey("m")
    expect(actions.onToggleMenu).toHaveBeenCalledTimes(1)

    unmount()
  })

  test("ignores keys that are not mapped", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    pressKey("Enter")
    pressKey("PageDown")
    pressKey("ArrowUp")
    pressKey("x")

    expect(actions.onNavigate).not.toHaveBeenCalled()
    expect(actions.onToggleMenu).not.toHaveBeenCalled()
    unmount()
  })

  test("ignores presses with OS-level modifier keys (ctrl/meta/alt)", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    pressKey("ArrowRight", { ctrlKey: true })
    pressKey("ArrowRight", { metaKey: true })
    pressKey("ArrowRight", { altKey: true })
    pressKey("m", { ctrlKey: true })

    expect(actions.onNavigate).not.toHaveBeenCalled()
    expect(actions.onToggleMenu).not.toHaveBeenCalled()
    unmount()
  })

  test("allows presses with shift (no OS-level default to swallow)", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() =>
      useViewerKeyboardShortcuts(actions, { pageDirection: "right" }),
    )

    pressKey("ArrowRight", { shiftKey: true })

    expect(actions.onNavigate).toHaveBeenCalledWith("next")
    unmount()
  })

  // ---- IME 由来のキー変質（Windows の最初の keydown で key が Unidentified 等になる） ----

  test("falls back to event.code when event.key is Unidentified", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    pressKey("Unidentified", { code: "ArrowLeft" })
    expect(actions.onNavigate).toHaveBeenLastCalledWith("next")

    pressKey("Unidentified", { code: "ArrowRight" })
    expect(actions.onNavigate).toHaveBeenLastCalledWith("previous")

    unmount()
  })

  test("falls back to event.code when event.key is Process/Dead", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() =>
      useViewerKeyboardShortcuts(actions, { pageDirection: "right" }),
    )

    pressKey("Process", { code: "ArrowRight" })
    expect(actions.onNavigate).toHaveBeenLastCalledWith("next")

    pressKey("Dead", { code: "ArrowLeft" })
    expect(actions.onNavigate).toHaveBeenLastCalledWith("previous")

    unmount()
  })

  test("falls back to event.code for Space/Home/End", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    pressKey("Unidentified", { code: "Space" })
    expect(actions.onNavigate).toHaveBeenCalledWith("next")

    pressKey("Unidentified", { code: "Home" })
    expect(actions.onGoToFirstPage).toHaveBeenCalledTimes(1)

    pressKey("Unidentified", { code: "End" })
    expect(actions.onGoToLastPage).toHaveBeenCalledTimes(1)

    unmount()
  })

  test("does not fire when code is also unmapped even if key is Unidentified", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    pressKey("Unidentified", { code: "ArrowUp" })
    pressKey("Unidentified", { code: "KeyX" })

    expect(actions.onNavigate).not.toHaveBeenCalled()
    expect(actions.onToggleMenu).not.toHaveBeenCalled()
    unmount()
  })

  // ---- ガード ----

  test("does not fire shortcuts while typing in an input field", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    const input = document.createElement("input")
    document.body.appendChild(input)
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "m", bubbles: true }))

    expect(actions.onNavigate).not.toHaveBeenCalled()
    expect(actions.onToggleMenu).not.toHaveBeenCalled()
    unmount()
  })

  test("does not fire shortcuts while a modal is open", () => {
    useModalMock.mockReturnValue({ currentModal: "TocModal" })

    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    pressKey("ArrowLeft")
    pressKey("m")
    pressKey("Escape")

    expect(actions.onNavigate).not.toHaveBeenCalled()
    expect(actions.onToggleMenu).not.toHaveBeenCalled()
    expect(actions.onCloseMenu).not.toHaveBeenCalled()
    unmount()
  })

  test("fires shortcuts after a modal was closed (modalfy sets currentModal to undefined, not null)", () => {
    // modalfy 3.7.0 の closeModal は最後のモーダルを閉じた後 currentModal を
    // undefined にする（空スタックの .slice(-1)[0]?.name = undefined）。
    // undefined は「モーダルなし」として扱わないとショートカットが復帰しない。
    useModalMock.mockReturnValue({ currentModal: undefined })

    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    pressKey("ArrowLeft")
    expect(actions.onNavigate).toHaveBeenCalledTimes(1)

    pressKey("m")
    expect(actions.onToggleMenu).toHaveBeenCalledTimes(1)

    unmount()
  })

  test("does not attach the listener when disabled", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions, { enabled: false }))

    pressKey("ArrowLeft")
    pressKey("m")
    expect(actions.onNavigate).not.toHaveBeenCalled()
    expect(actions.onToggleMenu).not.toHaveBeenCalled()
    unmount()
  })

  test("prevents default browser scrolling for handled keys", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    for (const key of ["ArrowLeft", " ", "Home"]) {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
      window.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
    }

    unmount()
  })

  test("removes the keydown listener on unmount", () => {
    const actions = makeActions()
    const { unmount } = renderHook(() => useViewerKeyboardShortcuts(actions))

    unmount()
    pressKey("ArrowLeft")
    pressKey("m")

    expect(actions.onNavigate).not.toHaveBeenCalled()
    expect(actions.onToggleMenu).not.toHaveBeenCalled()
  })

  test("uses the latest actions across re-renders", () => {
    const firstActions = makeActions()
    const secondActions = makeActions()
    const { rerender, unmount } = renderHook(
      ({ actions }: { actions: typeof firstActions }) => useViewerKeyboardShortcuts(actions),
      { initialProps: { actions: firstActions } },
    )

    pressKey("m")
    expect(firstActions.onToggleMenu).toHaveBeenCalledTimes(1)

    rerender({ actions: secondActions })
    pressKey("m")
    expect(secondActions.onToggleMenu).toHaveBeenCalledTimes(1)
    expect(firstActions.onToggleMenu).toHaveBeenCalledTimes(1)

    unmount()
  })
})

describe("toggleWebFullscreen", () => {
  beforeEach(() => {
    // jsdom は Fullscreen API を持たないため、ハンドラが参照するプロパティを先に定義する
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: null,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  test("requests fullscreen when not in fullscreen", () => {
    const requestFullscreen = vi.fn()
    ;(document.documentElement as { requestFullscreen?: unknown }).requestFullscreen =
      requestFullscreen

    toggleWebFullscreen()

    expect(requestFullscreen).toHaveBeenCalledTimes(1)
  })

  test("exits fullscreen when already in fullscreen", () => {
    const exitFullscreen = vi.fn()
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: document.documentElement,
    })
    ;(document as { exitFullscreen?: unknown }).exitFullscreen = exitFullscreen

    toggleWebFullscreen()

    expect(exitFullscreen).toHaveBeenCalledTimes(1)
  })
})
