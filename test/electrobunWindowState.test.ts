import { afterEach, describe, expect, test, vi } from "vitest"
import {
  DEFAULT_WINDOW_HEIGHT,
  DEFAULT_WINDOW_WIDTH,
  createWindowStateWriter,
  isUsableWindowSize,
  parseWindowSize,
  serializeWindowSize,
} from "../src-electrobun/windowState"

afterEach(() => {
  vi.useRealTimers()
})

describe("parseWindowSize", () => {
  test("保存されたサイズを読み戻す", () => {
    expect(parseWindowSize(serializeWindowSize({ width: 1000, height: 700 }))).toEqual({
      width: 1000,
      height: 700,
    })
  })

  test("位置だけを持つ古い保存値でもサイズは読める", () => {
    const raw = JSON.stringify({ x: 366, y: 167, width: 1200, height: 800 })
    expect(parseWindowSize(raw)).toEqual({ width: 1200, height: 800 })
  })

  test("null・壊れた JSON・欠損フィールドは null", () => {
    expect(parseWindowSize(null)).toBeNull()
    expect(parseWindowSize("")).toBeNull()
    expect(parseWindowSize("{")).toBeNull()
    expect(parseWindowSize(JSON.stringify({ width: 1200 }))).toBeNull()
    expect(parseWindowSize(JSON.stringify({ width: "1200", height: 800 }))).toBeNull()
  })

  test("非有限値や小さすぎる値は復元しない", () => {
    expect(parseWindowSize(JSON.stringify({ width: Number.NaN, height: 800 }))).toBeNull()
    expect(parseWindowSize(JSON.stringify({ width: 200, height: 150 }))).toBeNull()
  })

  test("既定値は 1200x800", () => {
    expect({ width: DEFAULT_WINDOW_WIDTH, height: DEFAULT_WINDOW_HEIGHT }).toEqual({
      width: 1200,
      height: 800,
    })
  })
})

describe("serializeWindowSize", () => {
  test("位置を含めず、小数は整数へ丸める", () => {
    const raw = serializeWindowSize({ width: 1200.5, height: 800.4 })
    expect(JSON.parse(raw)).toEqual({ width: 1201, height: 800 })
  })
})

describe("isUsableWindowSize", () => {
  test("起動直後の 0x0 は使わない", () => {
    expect(isUsableWindowSize({ width: 0, height: 0 })).toBe(false)
    expect(isUsableWindowSize({ width: 1200, height: 800 })).toBe(true)
  })
})

describe("createWindowStateWriter", () => {
  test("起動直後の 0x0 の resize は書き出さない", () => {
    vi.useFakeTimers()
    const writes: string[] = []
    const writer = createWindowStateWriter((raw) => writes.push(raw), 400)

    writer.remember({ width: 0, height: 0 })
    vi.advanceTimersByTime(1000)
    expect(writes).toHaveLength(0)
  })

  test("連続した更新は最後の値だけ遅延して書き出す", () => {
    vi.useFakeTimers()
    const writes: string[] = []
    const writer = createWindowStateWriter((raw) => writes.push(raw), 400)

    writer.remember({ width: 1000, height: 700 })
    writer.remember({ width: 1100, height: 750 })
    vi.advanceTimersByTime(399)
    expect(writes).toHaveLength(0)

    vi.advanceTimersByTime(1)
    expect(writes).toHaveLength(1)
    expect(JSON.parse(writes[0])).toEqual({ width: 1100, height: 750 })
  })

  test("flush は保留中の値を即座に書き出し、タイマーを止める", () => {
    vi.useFakeTimers()
    const writes: string[] = []
    const writer = createWindowStateWriter((raw) => writes.push(raw), 400)

    writer.remember({ width: 1000, height: 700 })
    writer.flush()
    expect(writes).toHaveLength(1)

    vi.advanceTimersByTime(1000)
    expect(writes).toHaveLength(1)
  })

  test("dispose は保留中の値を捨てる", () => {
    vi.useFakeTimers()
    const writes: string[] = []
    const writer = createWindowStateWriter((raw) => writes.push(raw), 400)

    writer.remember({ width: 1000, height: 700 })
    writer.dispose()
    vi.advanceTimersByTime(1000)
    expect(writes).toHaveLength(0)
  })
})
