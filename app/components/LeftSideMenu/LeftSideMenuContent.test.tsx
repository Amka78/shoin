import { render } from "@testing-library/react"
import type { ReactNode } from "react"
import {
  describe as baseDescribe,
  test as baseTest,
  beforeAll,
  beforeEach,
  expect,
  vi,
} from "vitest"
import { localizeTestRegistrar } from "../../../test/test-name-i18n"

const componentsMock = {
  LeftSideMenuItem: ({
    name,
    children,
    onLastNodePress,
    onLastNodeLongPress,
  }: {
    name?: string
    children?: ReactNode
    onLastNodePress?: () => unknown
    onLastNodeLongPress?: () => unknown
  }) => {
    recordedItems.set(name ?? "", { onLastNodePress, onLastNodeLongPress })
    return (
      <div data-testid={`menu-item-${name ?? ""}`}>
        {name}
        {children}
      </div>
    )
  },
}

vi.doMock("@/components", () => componentsMock)
vi.doMock("/home/amka78/private/open-bookshelf/app/components/index.ts", () => componentsMock)

vi.doMock("@gluestack-ui/themed", () => ({
  ScrollView: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}))

const describe = localizeTestRegistrar(baseDescribe)
const test = localizeTestRegistrar(baseTest)

type RecordedItem = {
  onLastNodePress?: () => unknown
  onLastNodeLongPress?: () => unknown
}

const recordedItems = new Map<string, RecordedItem>()

const mockTagBrowser = [
  {
    category: "authors",
    name: "Authors",
    count: 0,
    subCategory: [
      { name: "Tolkien", count: 1, children: [] },
      { name: "Rowling", count: 1, children: [{ name: "Harry Potter", count: 1 }] },
    ],
  },
  {
    category: "formats",
    name: "Formats",
    count: 0,
    subCategory: [{ name: "EPUB", count: 1, children: [] }],
  },
]

let LeftSideMenuContent: typeof import("./LeftSideMenuContent").LeftSideMenuContent

beforeAll(async () => {
  ;({ LeftSideMenuContent } = await import("./LeftSideMenuContent"))
})

describe("LeftSideMenuContent", () => {
  beforeEach(() => {
    recordedItems.clear()
  })

  test("clicking a leaf node calls onNodePress with the built query", async () => {
    const onNodePress = vi.fn()
    const onNodeLongPress = vi.fn()
    render(
      <LeftSideMenuContent
        tagBrowser={mockTagBrowser}
        onNodePress={onNodePress}
        onNodeLongPress={onNodeLongPress}
      />,
    )

    const tolkien = recordedItems.get("Tolkien")
    expect(tolkien).toBeDefined()
    await tolkien!.onLastNodePress?.()

    expect(onNodePress).toHaveBeenCalledWith("authors:=Tolkien")
    expect(onNodeLongPress).not.toHaveBeenCalled()
  })

  test("long-pressing a leaf node calls onNodeLongPress with the built query", () => {
    const onNodePress = vi.fn()
    const onNodeLongPress = vi.fn()
    render(
      <LeftSideMenuContent
        tagBrowser={mockTagBrowser}
        onNodePress={onNodePress}
        onNodeLongPress={onNodeLongPress}
      />,
    )

    const tolkien = recordedItems.get("Tolkien")
    tolkien!.onLastNodeLongPress?.()

    expect(onNodeLongPress).toHaveBeenCalledWith("authors:=Tolkien")
    expect(onNodePress).not.toHaveBeenCalled()
  })

  test("clicking a one-level category node calls onNodePress with the built query", async () => {
    const onNodePress = vi.fn()
    render(<LeftSideMenuContent tagBrowser={mockTagBrowser} onNodePress={onNodePress} />)

    const epub = recordedItems.get("EPUB")
    expect(epub).toBeDefined()
    await epub!.onLastNodePress?.()

    expect(onNodePress).toHaveBeenCalledWith("formats:=EPUB")
  })

  test("long-pressing a grouped subcategory calls onNodeLongPress with its query", () => {
    const onNodeLongPress = vi.fn()
    render(
      <LeftSideMenuContent
        tagBrowser={mockTagBrowser}
        onNodePress={vi.fn()}
        onNodeLongPress={onNodeLongPress}
      />,
    )

    // authors はイニシャル（T/R）でグループ化されるため、グループ「T」が
    // subCategory として描画される。
    const groupT = recordedItems.get("T")
    expect(groupT).toBeDefined()
    groupT!.onLastNodeLongPress?.()

    expect(onNodeLongPress).toHaveBeenCalledWith("authors:=T")
  })
})
