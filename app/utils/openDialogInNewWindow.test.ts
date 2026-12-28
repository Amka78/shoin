import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

vi.doMock("@/utils/electrobunBridge", () => ({
  openDialogWindow: vi.fn(async () => ({ ok: true, dialogId: "dialog-1" })),
  dialogPollResult: vi.fn(async () => ({ status: "open" as const })),
}))

type BridgeModule = typeof import("@/utils/electrobunBridge")
type OpenDialogModule = typeof import("@/utils/openDialogInNewWindow")

let openDialogWindowMock: ReturnType<typeof vi.fn>
let dialogPollResultMock: ReturnType<typeof vi.fn>
let openDialogInNewWindow: OpenDialogModule["openDialogInNewWindow"]

beforeAll(async () => {
  const bridge: BridgeModule = await import("@/utils/electrobunBridge")
  openDialogWindowMock = bridge.openDialogWindow as unknown as ReturnType<typeof vi.fn>
  dialogPollResultMock = bridge.dialogPollResult as unknown as ReturnType<typeof vi.fn>

  const mod: OpenDialogModule = await import("@/utils/openDialogInNewWindow")
  openDialogInNewWindow = mod.openDialogInNewWindow
})

beforeEach(() => {
  vi.useFakeTimers()
  openDialogWindowMock.mockResolvedValue({ ok: true, dialogId: "dialog-1" })
  dialogPollResultMock.mockResolvedValue({ status: "done", result: {} })
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe("openDialogInNewWindow", () => {
  test("returns closedByUser immediately when the window could not be opened", async () => {
    openDialogWindowMock.mockResolvedValue({ ok: false })

    const result = await openDialogInNewWindow({ dialogType: "BookEditModal", params: {} })

    expect(result).toEqual({ saved: false, closedByUser: true })
    expect(dialogPollResultMock).not.toHaveBeenCalled()
  })

  test("passes dialogType and params to the openDialogWindow bridge", async () => {
    const params = { libraryId: "library-1", bookId: 12 }

    await openDialogInNewWindow({ dialogType: "BookEditModal", params })

    expect(openDialogWindowMock).toHaveBeenCalledWith({
      dialogType: "BookEditModal",
      params,
    })
  })

  test("polls until done and returns saved when the dialog saves", async () => {
    dialogPollResultMock
      .mockResolvedValueOnce({ status: "open" })
      .mockResolvedValueOnce({ status: "done", result: { saved: true } })

    const promise = openDialogInNewWindow({ dialogType: "BookEditModal", params: {} })
    await vi.advanceTimersByTimeAsync(400)

    await expect(promise).resolves.toEqual({ saved: true, closedByUser: false })
    expect(dialogPollResultMock).toHaveBeenCalledWith("dialog-1")
  })

  test("returns closedByUser when the window is closed without dialogComplete", async () => {
    dialogPollResultMock.mockResolvedValue({ status: "done", result: { closedByUser: true } })

    const result = await openDialogInNewWindow({ dialogType: "BookEditModal", params: {} })

    expect(result).toEqual({ saved: false, closedByUser: true })
  })

  test("times out when the window never finishes", async () => {
    dialogPollResultMock.mockResolvedValue({ status: "open" })

    const promise = openDialogInNewWindow({ dialogType: "BookEditModal", params: {} })
    await vi.advanceTimersByTimeAsync(3 * 60 * 1000 + 1000)

    await expect(promise).resolves.toEqual({ saved: false, closedByUser: true })
  })
})
