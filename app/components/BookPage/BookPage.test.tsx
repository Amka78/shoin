import { act, render } from "@testing-library/react"
import React from "react"
import type { ReactNode } from "react"
import { describe as baseDescribe, test as baseTest, beforeAll, expect, vi } from "vitest"
import { localizeTestRegistrar } from "../../../test/test-name-i18n"

const componentsMock = {
  ...((global as { __componentsMock?: Record<string, unknown> }).__componentsMock ?? {}),
  BookDetailMenu: () => <div data-testid="book-detail-menu" />,
  Box: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Button: ({ children, onPress }: { children?: ReactNode; onPress?: () => void }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
  HStack: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Image: ({ source }: { source: unknown }) => {
    const uri =
      typeof source === "object" && source !== null && "uri" in source
        ? (source as { uri?: string }).uri
        : String(source)
    return <img src={uri} alt="page" />
  },
  IconButton: ({ children, onPress }: { children?: ReactNode; onPress?: () => void }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
  LabeledSpinner: () => <div data-testid="labeled-spinner" />,
  MaterialCommunityIcon: () => <span data-testid="material-community-icon" />,
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  VStack: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}

vi.doMock("@/components", () => componentsMock)
vi.doMock("/home/amka78/private/open-bookshelf/app/components/index.ts", () => componentsMock)

const reactNativeMock = {
  ...((global as { __reactNativeMock?: Record<string, unknown> }).__reactNativeMock ?? {}),
  useWindowDimensions: () => ({ width: 375, height: 812 }),
}

vi.doMock("react-native", () => reactNativeMock)
vi.doMock(
  "/home/amka78/private/open-bookshelf/node_modules/react-native/index.js",
  () => reactNativeMock,
)

const describe = localizeTestRegistrar(baseDescribe)
const test = localizeTestRegistrar(baseTest)

let BookPage: typeof import("./BookPage").BookPage

beforeAll(async () => {
  ;({ BookPage } = await import("./BookPage"))
})
describe("BookPage", () => {
  test("renders an image with the provided URI", () => {
    const { container } = render(
      <BookPage
        source={{ uri: "http://example.com/page1.jpg" }}
        availableWidth={375}
        availableHeight={812}
      />,
    )
    const img = container.querySelector("img")
    expect(img?.getAttribute("src")).toBe("http://example.com/page1.jpg")
  })

  test("passes the same source object to Image when re-rendered with a new object but same URI", async () => {
    const capturedSources: unknown[] = []

    const rerenderComponentsMock = {
      ...((global as { __componentsMock?: Record<string, unknown> }).__componentsMock ?? {}),
      BookDetailMenu: () => <div data-testid="book-detail-menu" />,
      Box: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
      Button: ({ children, onPress }: { children?: ReactNode; onPress?: () => void }) => (
        <button type="button" onClick={onPress}>
          {children}
        </button>
      ),
      HStack: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
      Image: ({ source }: { source: unknown }) => {
        capturedSources.push(source)
        const uri =
          typeof source === "object" && source !== null && "uri" in source
            ? (source as { uri?: string }).uri
            : String(source)
        return <img src={uri} alt="page" />
      },
      IconButton: ({ children, onPress }: { children?: ReactNode; onPress?: () => void }) => (
        <button type="button" onClick={onPress}>
          {children}
        </button>
      ),
      LabeledSpinner: () => <div data-testid="labeled-spinner" />,
      MaterialCommunityIcon: () => <span data-testid="material-community-icon" />,
      Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
      VStack: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
    }

    vi.doMock("@/components", () => rerenderComponentsMock)
    vi.doMock(
      "/home/amka78/private/open-bookshelf/app/components/index.ts",
      () => rerenderComponentsMock,
    )
    // 再 import しないと capturedSources が空のままになり、
    // expect(secondSource).toBe(firstSource) が undefined === undefined で空振りする。
    vi.resetModules()
    const { BookPage: BookPageWithCapture } = await import("./BookPage")

    function Wrapper({ headers }: { headers?: Record<string, string> }) {
      return (
        <BookPageWithCapture
          source={{ uri: "http://example.com/page2.jpg", headers }}
          availableWidth={375}
          availableHeight={812}
        />
      )
    }

    const { rerender } = render(<Wrapper headers={{ Authorization: "Basic abc" }} />)
    const firstSource = capturedSources[capturedSources.length - 1]

    // Re-render with a new headers object but same URI
    rerender(<Wrapper headers={{ Authorization: "Basic abc" }} />)
    const secondSource = capturedSources[capturedSources.length - 1]

    // The useMemo-stabilized source must be the same object reference (no re-trigger of expo-image)
    expect(secondSource).toBe(firstSource)
  })

  test("updates source when URI changes", async () => {
    const capturedSources: unknown[] = []

    const rerenderComponentsMock = {
      ...((global as { __componentsMock?: Record<string, unknown> }).__componentsMock ?? {}),
      BookDetailMenu: () => <div data-testid="book-detail-menu" />,
      Box: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
      Button: ({ children, onPress }: { children?: ReactNode; onPress?: () => void }) => (
        <button type="button" onClick={onPress}>
          {children}
        </button>
      ),
      HStack: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
      Image: ({ source }: { source: unknown }) => {
        capturedSources.push(source)
        const uri =
          typeof source === "object" && source !== null && "uri" in source
            ? (source as { uri?: string }).uri
            : String(source)
        return <img src={uri} alt="page" />
      },
      IconButton: ({ children, onPress }: { children?: ReactNode; onPress?: () => void }) => (
        <button type="button" onClick={onPress}>
          {children}
        </button>
      ),
      LabeledSpinner: () => <div data-testid="labeled-spinner" />,
      MaterialCommunityIcon: () => <span data-testid="material-community-icon" />,
      Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
      VStack: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
    }

    vi.doMock("@/components", () => rerenderComponentsMock)
    vi.doMock(
      "/home/amka78/private/open-bookshelf/app/components/index.ts",
      () => rerenderComponentsMock,
    )
    // 既に import 済みの BookPage は古い mock を保持し続けるため、再 import しないと
    // capturedSources が常に空になりアサートが空振りする。
    vi.resetModules()
    const { BookPage: BookPageWithCapture } = await import("./BookPage")

    function Wrapper({ page }: { page: number }) {
      return (
        <BookPageWithCapture
          source={{ uri: `http://example.com/page${page}.jpg` }}
          availableWidth={375}
          availableHeight={812}
        />
      )
    }

    const { rerender } = render(<Wrapper page={1} />)
    rerender(<Wrapper page={2} />)

    const lastSource = capturedSources[capturedSources.length - 1] as { uri?: string }
    expect(lastSource?.uri).toBe("http://example.com/page2.jpg")
  })

  test("remembers the measured page size so a remount keeps the aspect ratio", async () => {
    const capturedStyles: Array<{ width?: number; height?: number }> = []
    let fireLoad: ((event: { source: { width: number; height: number } }) => void) | null = null

    const dimensionComponentsMock = {
      ...componentsMock,
      Image: (props: {
        style?: { width?: number; height?: number }
        onLoad?: (event: { source: { width: number; height: number } }) => void
      }) => {
        capturedStyles.push(props.style ?? {})
        fireLoad = (event) => {
          props.onLoad?.(event)
        }
        return <img src="page" alt="page" />
      },
    }

    vi.doMock("@/components", () => dimensionComponentsMock)
    vi.doMock(
      "/home/amka78/private/open-bookshelf/app/components/index.ts",
      () => dimensionComponentsMock,
    )
    vi.resetModules()
    const { BookPage: Page, clearPageDimensionCacheForTests } = await import("./BookPage")
    clearPageDimensionCacheForTests()

    const first = render(
      <Page
        source={{ uri: "http://example.com/cached.jpg" }}
        availableWidth={400}
        availableHeight={400}
      />,
    )
    // onLoad 前はビューポート全体サイズで描画する
    expect(capturedStyles[capturedStyles.length - 1]).toEqual({ width: 400, height: 400 })

    act(() => {
      fireLoad?.({ source: { width: 800, height: 1200 } })
    })
    expect(capturedStyles[capturedStyles.length - 1]?.height).toBe(400)
    expect(capturedStyles[capturedStyles.length - 1]?.width).toBeCloseTo(266.67, 2)

    first.unmount()

    // 再マウント（向き変更など）でも onLoad を待たずに実寸比で描画される
    render(
      <Page
        source={{ uri: "http://example.com/cached.jpg" }}
        availableWidth={400}
        availableHeight={400}
      />,
    )
    expect(capturedStyles[capturedStyles.length - 1]?.height).toBe(400)
    expect(capturedStyles[capturedStyles.length - 1]?.width).toBeCloseTo(266.67, 2)
  })

  test("retries the image after a load error with backoff and stops after the cap", async () => {
    let fireError: (() => void) | null = null
    let mountedCount = 0

    const retryComponentsMock = {
      ...componentsMock,
      Image: (props: { source: unknown; onError?: (...args: unknown[]) => void }) => {
        mountedCount += 1
        fireError = () => {
          props.onError?.({})
        }
        const uri =
          typeof props.source === "object" && props.source !== null && "uri" in props.source
            ? (props.source as { uri?: string }).uri
            : String(props.source)
        return <img src={uri} alt="page" />
      },
    }

    vi.doMock("@/components", () => retryComponentsMock)
    vi.doMock(
      "/home/amka78/private/open-bookshelf/app/components/index.ts",
      () => retryComponentsMock,
    )
    vi.resetModules()
    vi.useFakeTimers()
    const { BookPage: BookPageWithRetry } = await import("./BookPage")

    render(
      <BookPageWithRetry
        source={{ uri: "http://example.com/page.jpg" }}
        availableWidth={375}
        availableHeight={812}
      />,
    )

    expect(mountedCount).toBe(1)

    // 1 回目の失敗 → 1 秒後に再マウント（再フェッチ）
    act(() => {
      fireError?.()
    })
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(mountedCount).toBe(2)

    // 2 回目の失敗 → 2 秒後
    act(() => {
      fireError?.()
    })
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(mountedCount).toBe(3)

    // 3 回目の失敗 → 4 秒後
    act(() => {
      fireError?.()
    })
    act(() => {
      vi.advanceTimersByTime(4000)
    })
    expect(mountedCount).toBe(4)

    // 上限（3 回）到達後はリトライしない
    act(() => {
      fireError?.()
    })
    act(() => {
      vi.advanceTimersByTime(60000)
    })
    expect(mountedCount).toBe(4)

    vi.useRealTimers()
  })

  test("refreshes the source with fresh headers on retry and renegotiates auth only on the first retry", async () => {
    const capturedSources: unknown[] = []
    let fireError: (() => void) | null = null
    const refreshSource = vi.fn(async (uri: string, renegotiate?: boolean) => ({
      uri,
      headers: { Authorization: renegotiate ? "Digest fresh" : "Digest next" },
    }))

    const retryComponentsMock = {
      ...componentsMock,
      Image: (props: { source: unknown; onError?: (...args: unknown[]) => void }) => {
        capturedSources.push(props.source)
        fireError = () => {
          props.onError?.({})
        }
        const uri =
          typeof props.source === "object" && props.source !== null && "uri" in props.source
            ? (props.source as { uri?: string }).uri
            : String(props.source)
        return <img src={uri} alt="page" />
      },
    }

    vi.doMock("@/components", () => retryComponentsMock)
    vi.doMock(
      "/home/amka78/private/open-bookshelf/app/components/index.ts",
      () => retryComponentsMock,
    )
    vi.resetModules()
    vi.useFakeTimers()
    const { BookPage: BookPageWithRetry } = await import("./BookPage")

    const source = {
      uri: "http://example.com/page.jpg",
      headers: { Authorization: "Digest stale" },
    }

    render(
      <BookPageWithRetry
        source={source}
        availableWidth={375}
        availableHeight={812}
        refreshSource={refreshSource}
      />,
    )

    expect(capturedSources[capturedSources.length - 1]).toBe(source)

    // 1 回目の失敗 → 初回リトライは challenge を取り直して（renegotiate=true）から再フェッチ
    act(() => {
      fireError?.()
    })
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(refreshSource).toHaveBeenCalledTimes(1)
    expect(refreshSource).toHaveBeenCalledWith("http://example.com/page.jpg", true)
    expect(capturedSources[capturedSources.length - 1]).toEqual({
      uri: "http://example.com/page.jpg",
      headers: { Authorization: "Digest fresh" },
    })

    // 2 回目の失敗 → 再交渉なし（renegotiate=false）で新しいヘッダーを取得
    act(() => {
      fireError?.()
    })
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(refreshSource).toHaveBeenCalledTimes(2)
    expect(refreshSource).toHaveBeenLastCalledWith("http://example.com/page.jpg", false)
    expect(capturedSources[capturedSources.length - 1]).toEqual({
      uri: "http://example.com/page.jpg",
      headers: { Authorization: "Digest next" },
    })

    vi.useRealTimers()
  })

  test("discards the pending retry refresh when the URI changes before the timer fires", async () => {
    let fireError: (() => void) | null = null
    const refreshSource = vi.fn(async () => ({ uri: "http://example.com/next.jpg" }))

    const retryComponentsMock = {
      ...componentsMock,
      Image: (props: { source: unknown; onError?: (...args: unknown[]) => void }) => {
        fireError = () => {
          props.onError?.({})
        }
        const uri =
          typeof props.source === "object" && props.source !== null && "uri" in props.source
            ? (props.source as { uri?: string }).uri
            : String(props.source)
        return <img src={uri} alt="page" />
      },
    }

    vi.doMock("@/components", () => retryComponentsMock)
    vi.doMock(
      "/home/amka78/private/open-bookshelf/app/components/index.ts",
      () => retryComponentsMock,
    )
    vi.resetModules()
    vi.useFakeTimers()
    const { BookPage: BookPageWithRetry } = await import("./BookPage")

    function Wrapper({ page }: { page: number }) {
      return (
        <BookPageWithRetry
          source={{ uri: `http://example.com/page${page}.jpg` }}
          availableWidth={375}
          availableHeight={812}
          refreshSource={refreshSource}
        />
      )
    }

    const { rerender } = render(<Wrapper page={1} />)

    act(() => {
      fireError?.()
    })
    rerender(<Wrapper page={2} />)
    await act(async () => {
      vi.advanceTimersByTime(60000)
    })

    // タイマーは URI 変更時に破棄されるため、取り直しは呼ばれない
    expect(refreshSource).not.toHaveBeenCalled()

    vi.useRealTimers()
  })
})
