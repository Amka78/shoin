import { HStack, MaterialCommunityIcon } from "@/components"
import { translate } from "@/i18n"
import type { SortField } from "@/models/calibre"
import { Menu, MenuItem, MenuItemLabel, MenuSeparator } from "@gluestack-ui/themed"
import type { ComponentProps } from "react"
import { Pressable } from "react-native"

export type SortMenuProps = {
  selectedSort?: string
  selectedSortOrder?: string
  field?: SortField[]
  onSortChange?: (sortId: string) => void
  /** 昇順/降順の切り替え。ソート項目の選択とは独立して呼ばれる。 */
  onSortOrderToggle?: () => void
  isLargeScreen?: boolean
} & Omit<ComponentProps<typeof Menu>, "trigger">
export function SortMenu(props: SortMenuProps) {
  // 未設定時は降順として扱う（サーバー側の既定と表示を揃える）
  const isAscending = props.selectedSortOrder === "asc"
  return (
    <Menu
      placement={props.isLargeScreen ? "bottom" : "left bottom"}
      trigger={(triggerProps) => {
        return (
          <Pressable {...triggerProps} accessibilityLabel={translate("sortMenu.sort")}>
            <MaterialCommunityIcon name="sort" iconSize="md-" variant="staggerChild" />
          </Pressable>
        )
      }}
      closeOnSelect={true}
    >
      {props.field?.map((value) => (
        <MenuItem
          key={value.id}
          textValue={value.id}
          id={value.id}
          testID={`sort-item-${value.id}`}
          onPress={() => {
            props.onSortChange!(value.id)
          }}
        >
          <HStack width="100%" alignItems="center" gap="$3">
            {value.id === props.selectedSort ? (
              <MaterialCommunityIcon
                name="check"
                iconSize="sm-"
                testID={`sort-item-check-${value.id}`}
              />
            ) : null}
            <MenuItemLabel>{value.name}</MenuItemLabel>
          </HStack>
        </MenuItem>
      ))}
      {props.field?.length ? (
        <>
          <MenuSeparator />
          <MenuItem
            textValue="sort-order-toggle"
            testID="sort-order-toggle"
            onPress={() => {
              props.onSortOrderToggle?.()
            }}
          >
            <HStack width="100%" alignItems="center" gap="$3">
              <MaterialCommunityIcon
                name={isAscending ? "sort-ascending" : "sort-descending"}
                iconSize="sm-"
              />
              <MenuItemLabel>
                {translate(isAscending ? "sortMenu.ascToggle" : "sortMenu.descToggle")}
              </MenuItemLabel>
            </HStack>
          </MenuItem>
        </>
      ) : null}
    </Menu>
  )
}
