import { beforeEach, describe, expect, test, vi } from "vitest"

// openViewerWindow だけ差し替え、isElectrobun は実物（window.__ELECTROBUN__）を使う
vi.mock("@/utils/electrobunBridge", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/utils/electrobunBridge")>()
  return {
    ...actual,
    openViewerWindow: vi.fn(async () => true),
  }
})

import { openViewerWindow } from "@/utils/electrobunBridge"
import { canOpenViewerInNewWindow, openViewerInNewWindow } from "@/utils/openViewerInNewWindow"

const openViewerWindowMock = vi.mocked(openViewerWindow)

const win = window as unknown as Record<string, unknown>

function makeModal() {
  return { openModal: vi.fn() }
}

beforeEach(() => {
  openViewerWindowMock.mockClear()
  win.__ELECTROBUN__ = true
  win.__electrobunOpenViewerWindow = vi.fn(async () => ({ ok: true }))
})

describe("canOpenViewerInNewWindow", () => {
  test("false outside Electrobun or without the bridge", () => {
    win.__ELECTROBUN__ = false
    expect(canOpenViewerInNewWindow()).toBe(false)

    win.__ELECTROBUN__ = true
    win.__electrobunOpenViewerWindow = undefined
    expect(canOpenViewerInNewWindow()).toBe(false)
  })

  test("true inside Electrobun with the bridge", () => {
    expect(canOpenViewerInNewWindow()).toBe(true)
  })
})

describe("openViewerInNewWindow", () => {
  test("opens directly with the preferred format", () => {
    const modal = makeModal()
    openViewerInNewWindow({
      modal,
      libraryId: "lib-1",
      bookId: 7,
      formats: ["EPUB", "PDF"],
      preferredFormat: "PDF",
      bookTitle: "Dune",
    })

    expect(openViewerWindowMock).toHaveBeenCalledTimes(1)
    expect(openViewerWindowMock).toHaveBeenCalledWith({
      libraryId: "lib-1",
      bookId: 7,
      format: "PDF",
      bookTitle: "Dune",
    })
    expect(modal.openModal).not.toHaveBeenCalled()
  })

  test("opens directly when only one format exists", () => {
    const modal = makeModal()
    openViewerInNewWindow({ modal, libraryId: "lib-1", bookId: 8, formats: ["CBZ"] })

    expect(openViewerWindowMock).toHaveBeenCalledWith({
      libraryId: "lib-1",
      bookId: 8,
      format: "CBZ",
      bookTitle: undefined,
    })
    expect(modal.openModal).not.toHaveBeenCalled()
  })

  test("shows the format select modal for multiple formats, then opens the chosen one", () => {
    const modal = makeModal()
    openViewerInNewWindow({ modal, libraryId: "lib-1", bookId: 9, formats: ["EPUB", "CBZ"] })

    expect(openViewerWindowMock).not.toHaveBeenCalled()
    expect(modal.openModal).toHaveBeenCalledTimes(1)
    expect(modal.openModal).toHaveBeenCalledWith("FormatSelectModal", {
      formats: ["EPUB", "CBZ"],
      titleTx: "modal.formatSelectModal.title",
      onSelectFormat: expect.any(Function),
    })

    const params = modal.openModal.mock.calls[0][1] as { onSelectFormat: (f: string) => void }
    params.onSelectFormat("CBZ")
    expect(openViewerWindowMock).toHaveBeenCalledWith({
      libraryId: "lib-1",
      bookId: 9,
      format: "CBZ",
      bookTitle: undefined,
    })
  })

  test("does nothing when there are no formats", () => {
    const modal = makeModal()
    openViewerInNewWindow({ modal, libraryId: "lib-1", bookId: 10, formats: [] })

    expect(openViewerWindowMock).not.toHaveBeenCalled()
    expect(modal.openModal).not.toHaveBeenCalled()
  })
})
