import { afterEach, describe, expect, test, vi } from "vitest"
import { AppWindowFocusCoordinator, type FocusableWindow } from "../src-electrobun/appWindowFocus"

class FakeWindow implements FocusableWindow {
  readonly id: number
  visible = true
  minimized = false
  hideCalls = 0
  showInactiveCalls = 0
  private readonly handlers = new Map<string, Set<(event: unknown) => void>>()

  constructor(id: number) {
    this.id = id
  }

  isVisible(): boolean {
    return this.visible
  }

  isMinimized(): boolean {
    return this.minimized
  }

  hide(): void {
    this.visible = false
    this.hideCalls += 1
  }

  showInactive(): void {
    this.visible = true
    this.showInactiveCalls += 1
  }

  on(name: string, handler: (event: unknown) => void): void {
    const set = this.handlers.get(name) ?? new Set()
    set.add(handler)
    this.handlers.set(name, set)
  }

  emit(name: string): void {
    for (const handler of this.handlers.get(name) ?? []) {
      handler(undefined)
    }
  }
}

let coordinator: AppWindowFocusCoordinator | undefined

afterEach(() => {
  coordinator?.dispose()
  coordinator = undefined
  vi.useRealTimers()
})

function setup() {
  vi.useFakeTimers()
  const main = new FakeWindow(1)
  const dialog = { win: new FakeWindow(2), closed: false, hiddenByApp: false }
  coordinator = new AppWindowFocusCoordinator(main, () => [dialog])
  // 実際の openDialogWindow と同じく、生成直後にフォーカス追跡へ加える
  coordinator.track(dialog.win)
  return { main, dialog }
}

describe("AppWindowFocusCoordinator", () => {
  test("子ダイアログへフォーカスが移っただけでは隠さない", () => {
    const { main, dialog } = setup()

    // ダイアログ生成で親が blur → ダイアログが focus（順序は前後しうる）
    dialog.win.emit("focus")
    main.emit("blur")
    vi.advanceTimersByTime(50)

    expect(dialog.win.hideCalls).toBe(0)
  })

  test("他のアプリがアクティブ（全ウィンドウ blur）なら隠し、親の再アクティブで戻す", () => {
    const { main, dialog } = setup()

    dialog.win.emit("focus")
    main.emit("blur")
    vi.advanceTimersByTime(50)

    // 他アプリへ切り替え: ダイアログ → 親の順に blur が届く
    dialog.win.emit("blur")
    main.emit("blur")
    vi.advanceTimersByTime(50)

    expect(dialog.win.hideCalls).toBe(1)
    expect(dialog.win.visible).toBe(false)
    expect(dialog.hiddenByApp).toBe(true)

    // 親ウィンドウをアクティブに戻す
    main.emit("focus")
    vi.advanceTimersByTime(50)

    expect(dialog.win.showInactiveCalls).toBe(1)
    expect(dialog.win.visible).toBe(true)
    expect(dialog.hiddenByApp).toBe(false)
  })

  test("親ウィンドウが最小化されたら隠す", () => {
    const { main, dialog } = setup()

    dialog.win.emit("focus")
    main.emit("blur")
    main.minimized = true
    vi.advanceTimersByTime(50)

    expect(dialog.win.hideCalls).toBe(1)
  })

  test("親ウィンドウが非表示なら隠す", () => {
    const { main, dialog } = setup()

    dialog.win.emit("focus")
    main.visible = false
    main.emit("blur")
    vi.advanceTimersByTime(50)

    expect(dialog.win.hideCalls).toBe(1)
  })

  test("アプリ内の別ウィンドウ（ビューア）がフォーカス中なら隠さない", () => {
    vi.useFakeTimers()
    const main = new FakeWindow(1)
    const viewer = new FakeWindow(3)
    const dialog = { win: new FakeWindow(2), closed: false, hiddenByApp: false }
    coordinator = new AppWindowFocusCoordinator(main, () => [dialog])
    coordinator.track(dialog.win)
    coordinator.track(viewer)

    viewer.emit("focus")
    main.emit("blur")
    vi.advanceTimersByTime(50)

    expect(dialog.win.hideCalls).toBe(0)
  })

  test("閉じたダイアログは再表示しない", () => {
    const { main, dialog } = setup()

    dialog.closed = true
    main.emit("blur")
    vi.advanceTimersByTime(50)
    main.emit("focus")
    vi.advanceTimersByTime(50)

    expect(dialog.win.hideCalls).toBe(0)
    expect(dialog.win.showInactiveCalls).toBe(0)
  })
})
