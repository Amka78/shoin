import { usePalette } from "@/theme"
import { render } from "@testing-library/react"
import type { ReactNode } from "react"
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

let capturedModalProps: Record<string, unknown> | undefined
let capturedContentProps: Record<string, unknown> | undefined

vi.doMock("@gluestack-ui/themed", () => ({
  Modal: ({ children, ...props }: { children?: ReactNode }) => {
    capturedModalProps = props
    return <div>{children}</div>
  },
  ModalBackdrop: ({ children, ...props }: { children?: ReactNode }) => {
    capturedModalProps = { ...capturedModalProps, backdrop: props }
    return <div>{children}</div>
  },
  ModalContent: ({ children, ...props }: { children?: ReactNode }) => {
    capturedContentProps = props
    return <div>{children}</div>
  },
}))

let Root: typeof import("./Root").Root

beforeAll(async () => {
  ;({ Root } = await import("./Root"))
})

describe("Root", () => {
  beforeEach(() => {
    capturedModalProps = undefined
    capturedContentProps = undefined
    vi.mocked(usePalette).mockReturnValue({ surface: "#faf8f4" } as never)
  })

  test("fillWindow ではウィンドウ全体を埋める（角丸なし・全幅全高）", () => {
    render(
      <Root fillWindow>
        <div>content</div>
      </Root>,
    )

    expect(capturedModalProps).toMatchObject({ isOpen: true, size: "full" })
    expect(capturedContentProps).toMatchObject({
      width: "100%",
      height: "100%",
      maxWidth: "100%",
      maxHeight: "100%",
      borderRadius: 0,
    })
  })

  test("通常表示は指定サイズのまま中央寄せ（size は md）", () => {
    render(
      <Root width="94%" maxWidth={960} maxHeight="92%">
        <div>content</div>
      </Root>,
    )

    expect(capturedModalProps).toMatchObject({ size: "md" })
    expect(capturedContentProps).toMatchObject({ width: "94%", maxWidth: 960, maxHeight: "92%" })
    expect(capturedContentProps).not.toHaveProperty("fillWindow")
  })
})
