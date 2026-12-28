/**
 * Electrobun の子ウィンドウ（ダイアログ）を親ウィンドウの状態へ追従させる。
 *
 * Electrobun には Electron の `parent` のようなネイティブの親子ウィンドウ指定が
 * ないため、フォーカスイベントを自前で追跡して「アプリのどのウィンドウも
 * アクティブでない（他のアプリがアクティブ）」「親ウィンドウが最小化・非表示」
 * のときに子ダイアログを隠し、親がアクティブに戻ったら再表示する。
 */

export type FocusableWindow = {
  id: number
  isVisible(): boolean
  isMinimized(): boolean
  hide(): void
  showInactive(): void
  on(name: string, handler: (event: unknown) => void): void
}

export type FollowableDialog = {
  win: FocusableWindow
  /** ウィンドウが閉じられた（閉じた後は再表示しない） */
  closed: boolean
  /** アプリ非アクティブ時にこちらで隠した（親がアクティブに戻ったら再表示する） */
  hiddenByApp: boolean
}

type TrackedWindow = {
  win: FocusableWindow
  focused: boolean
}

/** フォーカスイベントの連続発火をまとめて反映するまでの待ち時間 */
const DEFAULT_DELAY_MS = 50

export class AppWindowFocusCoordinator {
  private readonly windows = new Map<number, TrackedWindow>()
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly mainWindow: FocusableWindow,
    private readonly getDialogs: () => Iterable<FollowableDialog>,
    private readonly delayMs = DEFAULT_DELAY_MS,
  ) {
    this.track(mainWindow, true)
  }

  /**
   * フォーカス追跡を開始する。ウィンドウ生成直後は focus イベントを購読する前に
   * 発火することがあるため、生成時の activate に合わせた初期値を渡す。
   */
  track(win: FocusableWindow, initiallyFocused = true): void {
    this.windows.set(win.id, { win, focused: initiallyFocused })
    win.on("focus", () => {
      this.setFocused(win.id, true)
    })
    win.on("blur", () => {
      this.setFocused(win.id, false)
    })
    win.on("close", () => {
      this.windows.delete(win.id)
    })
  }

  private setFocused(windowId: number, focused: boolean, scheduleSync = true): void {
    const tracked = this.windows.get(windowId)
    if (!tracked) return
    tracked.focused = focused
    if (scheduleSync) this.schedule()
  }

  /** アプリ内のウィンドウの focus/blur は連続して届くため、少し待ってから一括反映する。 */
  schedule(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      this.sync()
    }, this.delayMs)
  }

  sync(): void {
    const active = this.isActive()
    for (const dialog of this.getDialogs()) {
      if (dialog.closed) continue
      if (!active) {
        if (dialog.win.isVisible()) {
          dialog.hiddenByApp = true
          // hide() の blur が届かない環境でもフォーカス状態を残さない
          this.setFocused(dialog.win.id, false, false)
          dialog.win.hide()
        }
        continue
      }
      if (dialog.hiddenByApp) {
        dialog.hiddenByApp = false
        // 親をアクティブにした操作を奪わないよう、フォーカスは移さずに再表示する
        dialog.win.showInactive()
      }
    }
  }

  /**
   * 親ウィンドウが最小化・非表示なら、他にフォーカス中のウィンドウがあっても
   * 子は親に追従して隠す。それ以外はアプリ内のいずれかのウィンドウが
   * フォーカスされていればアクティブとみなす（ビューア等の別ウィンドウを含む）。
   */
  isActive(): boolean {
    if (this.mainWindow.isMinimized() || !this.mainWindow.isVisible()) return false
    for (const { win, focused } of this.windows.values()) {
      if (focused && win.isVisible() && !win.isMinimized()) return true
    }
    return false
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.windows.clear()
  }
}
