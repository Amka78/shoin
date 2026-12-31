import { render } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe as baseDescribe, expect, test as baseTest, beforeAll, vi } from "vitest"
import { localizeTestRegistrar } from "../../../test/test-name-i18n"

const describe = localizeTestRegistrar(baseDescribe)
const test = localizeTestRegistrar(baseTest)

vi.doMock("@/i18n", () => ({
  translate: (key: string) => key,
}))

vi.doMock("@/components", () => ({
  HStack: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  MaterialCommunityIcon: ({ name, testID }: { name?: string; testID?: string }) => (
    <span data-icon-name={name} data-testid={testID} />
  ),
}))

vi.doMock("@gluestack-ui/themed", () => ({
  Menu: ({
    children,
    trigger,
  }: {
    children?: ReactNode
    trigger: (props: Record<string, unknown>) => ReactNode
  }) => (
    <div>
      {trigger({})}
      <div>{children}</div>
    </div>
  ),
  MenuItem: ({
    children,
    onPress,
    testID,
  }: {
    children?: ReactNode
    onPress?: () => void
    testID?: string
  }) => (
    <button data-testid={testID} onClick={onPress} type="button">
      {children}
    </button>
  ),
  MenuItemLabel: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  MenuSeparator: () => <hr />,
}))

let SortMenu: typeof import("./SortMenu").SortMenu

const fields = [
  { id: "title", name: "Title" },
  { id: "authors", name: "Authors" },
]

beforeAll(async () => {
  ;({ SortMenu } = await import("./SortMenu"))
})

describe("SortMenu", () => {
  test("marks the selected sort field with a check icon", () => {
    const { container, getByTestId } = render(
      <SortMenu
        field={fields}
        selectedSort="authors"
        selectedSortOrder="asc"
        onSortChange={() => {}}
        onSortOrderToggle={() => {}}
      />,
    )

    expect(getByTestId("sort-item-check-authors")).toBeTruthy()
    expect(container.querySelector('[data-testid="sort-item-check-title"]')).toBeNull()
  })

  test("selecting a sort field does not touch the sort order", () => {
    const onSortChange = vi.fn()
    const onSortOrderToggle = vi.fn()
    const { getByTestId } = render(
      <SortMenu
        field={fields}
        selectedSort="title"
        selectedSortOrder="asc"
        onSortChange={onSortChange}
        onSortOrderToggle={onSortOrderToggle}
      />,
    )

    getByTestId("sort-item-authors").click()

    expect(onSortChange).toHaveBeenCalledWith("authors")
    expect(onSortOrderToggle).not.toHaveBeenCalled()
  })

  test("shows the current order with a hint on the dedicated toggle row", () => {
    const { getByTestId, rerender } = render(
      <SortMenu
        field={fields}
        selectedSort="title"
        selectedSortOrder="asc"
        onSortChange={() => {}}
        onSortOrderToggle={() => {}}
      />,
    )

    expect(getByTestId("sort-order-toggle").textContent).toBe("sortMenu.ascToggle")

    rerender(
      <SortMenu
        field={fields}
        selectedSort="title"
        selectedSortOrder="desc"
        onSortChange={() => {}}
        onSortOrderToggle={() => {}}
      />,
    )

    expect(getByTestId("sort-order-toggle").textContent).toBe("sortMenu.descToggle")
  })

  test("pressing the toggle row toggles the order without changing the sort field", () => {
    const onSortChange = vi.fn()
    const onSortOrderToggle = vi.fn()
    const { getByTestId } = render(
      <SortMenu
        field={fields}
        selectedSort="title"
        selectedSortOrder="desc"
        onSortChange={onSortChange}
        onSortOrderToggle={onSortOrderToggle}
      />,
    )

    getByTestId("sort-order-toggle").click()

    expect(onSortOrderToggle).toHaveBeenCalledTimes(1)
    expect(onSortChange).not.toHaveBeenCalled()
  })

  test("renders no menu items when the field list is empty", () => {
    const { container } = render(
      <SortMenu field={[]} onSortChange={() => {}} onSortOrderToggle={() => {}} />,
    )

    expect(container.querySelector('[data-testid="sort-order-toggle"]')).toBeNull()
    expect(container.querySelector("hr")).toBeNull()
  })
})
