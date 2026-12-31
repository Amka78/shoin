import { act, render } from "@testing-library/react"
import React from "react"
import {
  afterEach,
  describe as baseDescribe,
  test as baseTest,
  beforeEach,
  expect,
  vi,
} from "vitest"
import { localizeTestRegistrar } from "../../../test/test-name-i18n"
import { CoverImage } from "./CoverImage"

const mocks = vi.hoisted(() => ({
  renegotiateDigestAuth: vi.fn(async (_url: string) => {}),
  getAuthHeaders: vi.fn((_url: string) => undefined as Record<string, string> | undefined),
  capturedSources: [] as unknown[],
  fireError: null as null | (() => void),
  fireLoad: null as null | (() => void),
}))

vi.mock("@/services/api", () => ({
  api: {
    renegotiateDigestAuth: mocks.renegotiateDigestAuth,
    getAuthHeaders: mocks.getAuthHeaders,
  },
}))

vi.mock("./Image", () => ({
  Image: (props: {
    source: unknown
    onError?: (event: unknown) => void
    onLoad?: (event: unknown) => void
  }) => {
    mocks.capturedSources.push(props.source)
    mocks.fireError = () => {
      props.onError?.({})
    }
    mocks.fireLoad = () => {
      props.onLoad?.({})
    }
    return null
  },
}))

const describe = localizeTestRegistrar(baseDescribe)
const test = localizeTestRegistrar(baseTest)

const lastSource = () => mocks.capturedSources.at(-1)

describe("CoverImage", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mocks.renegotiateDigestAuth.mockClear()
    mocks.getAuthHeaders.mockReset()
    mocks.getAuthHeaders.mockReturnValue(undefined)
    mocks.capturedSources.length = 0
    mocks.fireError = null
    mocks.fireLoad = null
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test("renders the provided source as-is", () => {
    const source = {
      uri: "http://example.com/get/thumb/1/lib?sz=300x400&rev=0",
      headers: { Authorization: "Digest stale" },
    }

    render(<CoverImage source={source} />)

    expect(lastSource()).toBe(source)
    expect(mocks.renegotiateDigestAuth).not.toHaveBeenCalled()
  })

  test("refreshes the source with a fresh Digest header on the first retry", async () => {
    const source = {
      uri: "http://example.com/get/thumb/1/lib?sz=300x400&rev=0",
      headers: { Authorization: "Digest stale" },
    }
    mocks.getAuthHeaders.mockReturnValue({ Authorization: "Digest fresh" })

    render(<CoverImage source={source} />)

    await act(async () => {
      mocks.fireError?.()
    })
    expect(lastSource()).toBe(source)

    await act(async () => {
      vi.advanceTimersByTime(1000)
    })

    expect(mocks.renegotiateDigestAuth).toHaveBeenCalledTimes(1)
    expect(mocks.renegotiateDigestAuth).toHaveBeenCalledWith(source.uri)
    expect(lastSource()).toEqual({
      uri: source.uri,
      headers: { Authorization: "Digest fresh" },
    })
  })

  test("does not renegotiate again but still refreshes headers on later retries", async () => {
    const source = {
      uri: "http://example.com/get/thumb/1/lib?sz=300x400&rev=0",
      headers: { Authorization: "Digest stale" },
    }
    mocks.getAuthHeaders
      .mockReturnValueOnce({ Authorization: "Digest first" })
      .mockReturnValueOnce({ Authorization: "Digest second" })

    render(<CoverImage source={source} />)

    await act(async () => {
      mocks.fireError?.()
    })
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(lastSource()).toEqual({ uri: source.uri, headers: { Authorization: "Digest first" } })

    await act(async () => {
      mocks.fireError?.()
    })
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })

    expect(mocks.renegotiateDigestAuth).toHaveBeenCalledTimes(1)
    expect(mocks.getAuthHeaders).toHaveBeenCalledTimes(2)
    expect(lastSource()).toEqual({ uri: source.uri, headers: { Authorization: "Digest second" } })
  })

  test("stops retrying after the attempt cap", async () => {
    const source = {
      uri: "http://example.com/get/thumb/1/lib?sz=300x400&rev=0",
      headers: { Authorization: "Digest stale" },
    }
    mocks.getAuthHeaders.mockReturnValue({ Authorization: "Digest fresh" })

    render(<CoverImage source={source} />)

    for (const delay of [1000, 2000, 4000]) {
      await act(async () => {
        mocks.fireError?.()
      })
      await act(async () => {
        vi.advanceTimersByTime(delay)
      })
    }
    expect(mocks.getAuthHeaders).toHaveBeenCalledTimes(3)

    // 4 回目の失敗では再マウントしない
    const capturesBefore = mocks.capturedSources.length
    await act(async () => {
      mocks.fireError?.()
    })
    await act(async () => {
      vi.advanceTimersByTime(60000)
    })
    expect(mocks.getAuthHeaders).toHaveBeenCalledTimes(3)
    expect(mocks.capturedSources.length).toBe(capturesBefore)
  })

  test("resets the retry budget after a successful load", async () => {
    const source = {
      uri: "http://example.com/get/thumb/1/lib?sz=300x400&rev=0",
      headers: { Authorization: "Digest stale" },
    }
    mocks.getAuthHeaders.mockReturnValue({ Authorization: "Digest fresh" })

    render(<CoverImage source={source} />)

    for (const delay of [1000, 2000, 4000]) {
      await act(async () => {
        mocks.fireError?.()
      })
      await act(async () => {
        vi.advanceTimersByTime(delay)
      })
    }
    expect(mocks.getAuthHeaders).toHaveBeenCalledTimes(3)

    // 表示に成功すると失敗回数が戻り、次の失効でもリトライできる
    await act(async () => {
      mocks.fireLoad?.()
    })
    mocks.getAuthHeaders.mockClear()

    await act(async () => {
      mocks.fireError?.()
    })
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })

    expect(mocks.getAuthHeaders).toHaveBeenCalledTimes(1)
  })

  test("discards the pending retry when the URI changes before the timer fires", async () => {
    const source = {
      uri: "http://example.com/get/thumb/1/lib?sz=300x400&rev=0",
      headers: { Authorization: "Digest stale" },
    }
    mocks.getAuthHeaders.mockReturnValue({ Authorization: "Digest fresh" })

    const { rerender } = render(<CoverImage source={source} />)

    await act(async () => {
      mocks.fireError?.()
    })

    const nextSource = {
      uri: "http://example.com/get/thumb/2/lib?sz=300x400&rev=0",
      headers: { Authorization: "Digest stale" },
    }
    rerender(<CoverImage source={nextSource} />)

    await act(async () => {
      vi.advanceTimersByTime(1000)
    })

    expect(mocks.renegotiateDigestAuth).not.toHaveBeenCalled()
    expect(lastSource()).toBe(nextSource)
  })
})
