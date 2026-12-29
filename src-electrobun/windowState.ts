/**
 * メインウィンドウの大きさを起動をまたいで維持する。
 *
 * Electrobun の WebView は localStorage の origin が起動ごとのランダムポートに
 * なるためアプリ状態を共有できない。ウィンドウの大きさはユーザーデータ領域の
 * JSON ファイルへ保存し、次回起動時にそのサイズでウィンドウを生成する。
 *
 * 位置（x/y）は保存しない。Linux の GTK では `frame` に渡した座標と
 * `getWindowFrame()` が返す座標の基準がずれ、起動のたびにウィンドウが
 * 右下へ移動してしまうため（WSLg で 1 回あたり +6, +27 を実測）。
 */

export type WindowSize = {
  width: number
  height: number
}

export const DEFAULT_WINDOW_WIDTH = 1200
export const DEFAULT_WINDOW_HEIGHT = 800

/** これより小さい保存値は破損や起動直後の 0x0 イベントとみなして使わない */
const MIN_WINDOW_WIDTH = 480
const MIN_WINDOW_HEIGHT = 360

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

export function isUsableWindowSize(size: WindowSize): boolean {
  return (
    isFiniteNumber(size.width) &&
    isFiniteNumber(size.height) &&
    size.width >= MIN_WINDOW_WIDTH &&
    size.height >= MIN_WINDOW_HEIGHT
  )
}

export function parseWindowSize(raw: string | null): WindowSize | null {
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof parsed !== "object" || parsed === null) return null
  const { width, height } = parsed as Record<string, unknown>
  if (!isFiniteNumber(width) || !isFiniteNumber(height)) return null
  const size = { width, height }
  return isUsableWindowSize(size) ? size : null
}

export function serializeWindowSize(size: WindowSize): string {
  return JSON.stringify({ width: Math.round(size.width), height: Math.round(size.height) })
}

export type WindowStateWriter = {
  /** サイズを更新する。実書き込みは delayMs 後で、連続更新は最後の値だけ書く */
  remember(size: WindowSize): void
  /** 保留中の値を今すぐ書き出す */
  flush(): void
  /** 保留中の値を破棄する */
  dispose(): void
}

/**
 * resize はドラッグ中に連続で発火する。イベントごとに書き込むとディスク I/O が
 * 増えるため、最後の値をまとめて書き出す。
 */
export function createWindowStateWriter(
  write: (raw: string) => void,
  delayMs = 400,
): WindowStateWriter {
  let pending: string | null = null
  let timer: ReturnType<typeof setTimeout> | null = null

  const cancelTimer = () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  const flush = () => {
    cancelTimer()
    if (pending === null) return
    const raw = pending
    pending = null
    write(raw)
  }

  return {
    remember(size) {
      // 起動直後の 0x0 の resize で保存値を壊さない
      if (!isUsableWindowSize(size)) return
      pending = serializeWindowSize(size)
      cancelTimer()
      timer = setTimeout(flush, delayMs)
    },
    flush,
    dispose() {
      cancelTimer()
      pending = null
    },
  }
}
