import { render } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe as baseDescribe, test as baseTest, beforeAll, expect, vi } from "vitest"
import { localizeTestRegistrar } from "../../../test/test-name-i18n"

const describe = localizeTestRegistrar(baseDescribe)
const test = localizeTestRegistrar(baseTest)

const rowJustifyContents: Array<string | undefined> = []

vi.doMock("@/components", () => ({
  Box: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  HStack: ({
    children,
    justifyContent,
  }: {
    children?: ReactNode
    justifyContent?: string
  }) => {
    rowJustifyContents.push(justifyContent)
    return <div data-testid="field-row">{children}</div>
  },
  LinkButton: () => <div data-testid="field-value" />,
  Rating: () => <div data-testid="field-rating" />,
  Text: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}))

vi.doMock("@/utils/formatDate", () => ({
  formatDate: () => "2026-01-01",
}))

let BookDetailField: typeof import("./BookDetailField").BookDetailField
let FieldMetadataModel: typeof import("@/models/calibre").FieldMetadataModel

beforeAll(async () => {
  ;({ BookDetailField } = await import("./BookDetailField"))
  ;({ FieldMetadataModel } = await import("@/models/calibre"))
})

function buildFieldMetadata() {
  return FieldMetadataModel.create({
    datatype: "text",
    isCategory: false,
    isCsp: false,
    isCustom: false,
    isEditable: true,
    kind: "test",
    label: "tags",
    name: "Tags",
  })
}

describe("BookDetailField", () => {
  test("centers the row by default", () => {
    rowJustifyContents.length = 0

    render(<BookDetailField value="SF" fieldMetadata={buildFieldMetadata()} />)

    expect(rowJustifyContents[0]).toBe("center")
  })

  test("aligns the row to the start so it matches the button column", () => {
    rowJustifyContents.length = 0

    render(<BookDetailField value="SF" fieldMetadata={buildFieldMetadata()} alignment="start" />)

    expect(rowJustifyContents[0]).toBe("flex-start")
  })
})
