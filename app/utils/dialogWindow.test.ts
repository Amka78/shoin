import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

vi.doMock("@/utils/electrobunBridge", () => ({
  dialogComplete: vi.fn(async () => {}),
  getElectrobunWindowId: vi.fn(() => "dialog-1"),
  isElectrobun: vi.fn(() => true),
}))

// vitest-setup.ts が react-native（Platform.OS = "web"）をモックしている
import { Platform } from "react-native"

type BridgeModule = typeof import("@/utils/electrobunBridge")
type DialogWindowModule = typeof import("@/utils/dialogWindow")

let isElectrobunMock: ReturnType<typeof vi.fn>
let dialogCompleteMock: ReturnType<typeof vi.fn>
let getElectrobunWindowIdMock: ReturnType<typeof vi.fn>
let isDialogWindow: DialogWindowModule["isDialogWindow"]
let closeCurrentDialogWindow: DialogWindowModule["closeCurrentDialogWindow"]
let parseDialogWindowRequest: DialogWindowModule["parseDialogWindowRequest"]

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
  dialogCompleteMock = bridge.dialogComplete as ReturnType<typeof vi.fn>
  getElectrobunWindowIdMock = bridge.getElectrobunWindowId as ReturnType<typeof vi.fn>

  const mod: DialogWindowModule = await import("@/utils/dialogWindow")
  isDialogWindow = mod.isDialogWindow
  closeCurrentDialogWindow = mod.closeCurrentDialogWindow
  parseDialogWindowRequest = mod.parseDialogWindowRequest
})

beforeEach(() => {
  isElectrobunMock.mockReturnValue(true)
  getElectrobunWindowIdMock.mockReturnValue("dialog-1")
  dialogCompleteMock.mockClear()
})

afterEach(() => {
  setSearch("")
})

describe("isDialogWindow", () => {
  test("false on non-web platforms", () => {
    const osSpy = vi.spyOn(Platform, "OS", "get").mockReturnValue("android")
    try {
      setSearch("?dialog=BookEditModal")
      expect(isDialogWindow()).toBe(false)
    } finally {
      osSpy.mockRestore()
    }
  })

  test("false without dialog params", () => {
    setSearch("")
    expect(isDialogWindow()).toBe(false)

    setSearch("?foo=bar")
    expect(isDialogWindow()).toBe(false)
  })

  test("true with a dialog param", () => {
    setSearch("?dialog=BookEditModal")
    expect(isDialogWindow()).toBe(true)
  })
})

describe("parseDialogWindowRequest", () => {
  test("parses a full dialog request", () => {
    setSearch("?dialog=BookEditModal&windowId=dialog-1")
    expect(parseDialogWindowRequest()).toEqual({
      dialogType: "BookEditModal",
      windowId: "dialog-1",
    })
  })

  test("returns null when dialogType is missing", () => {
    setSearch("?windowId=dialog-1")
    expect(parseDialogWindowRequest()).toBeNull()
  })

  test("returns null when windowId is missing", () => {
    setSearch("?dialog=BookEditModal")
    expect(parseDialogWindowRequest()).toBeNull()
  })

  test("returns null without any params", () => {
    setSearch("")
    expect(parseDialogWindowRequest()).toBeNull()
  })
})

describe("closeCurrentDialogWindow", () => {
  test("closes the window with the injected window id in a dialog window", async () => {
    setSearch("?dialog=BookEditModal&windowId=dialog-1")
    await closeCurrentDialogWindow({ saved: true })
    expect(dialogCompleteMock).toHaveBeenCalledTimes(1)
    expect(dialogCompleteMock).toHaveBeenCalledWith("dialog-1", { saved: true })
  })

  test("no-op outside a dialog window", async () => {
    setSearch("")
    await closeCurrentDialogWindow()
    expect(dialogCompleteMock).not.toHaveBeenCalled()
  })

  test("no-op when the bridge is unavailable", async () => {
    setSearch("?dialog=BookEditModal&windowId=dialog-1")
    isElectrobunMock.mockReturnValue(false)
    await closeCurrentDialogWindow()
    expect(dialogCompleteMock).not.toHaveBeenCalled()
  })
})
