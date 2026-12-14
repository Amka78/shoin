import { Box, HStack, MaterialCommunityIcon, Text } from "@/components"
import { usePalette } from "@/theme"
import { logger } from "@/utils/logger"
import { Spinner } from "@gluestack-ui/themed"
import { Children, useState } from "react"
import type { ReactNode } from "react"
import { Pressable } from "react-native"

export type LeftSideMenuItemProps = {
  name: string
  count: number
  children?: ReactNode
  mode?: "category" | "subCategory" | "node"
  depth?: number
  onLastNodePress?: () => void
  onLastNodeLongPress?: () => void
  selected?: boolean
  /** 選択中の項目の検索実行中。アイコンをスピナーに差し替えて押下地点で進行を示す。 */
  busy?: boolean
  operator?: "AND" | "OR"
  onOperatorToggle?: () => void
  calibreOperator?: string
  onCalibreOperatorToggle?: () => void
}
export function LeftSideMenuItem({ mode = "category", ...restProps }: LeftSideMenuItemProps) {
  const props = { mode, ...restProps }
  const palette = usePalette()
  const [isOpen, setIsOpen] = useState(false)
  const childCount = Children.count(props.children)

  const isParentNode = (childCount > 0 && mode === "subCategory") || mode === "category"

  const icon = (() => {
    if (isParentNode) {
      return isOpen ? "menu-down" : "menu-right"
    }
    return props.selected ? "check" : "bookshelf"
  })()

  const handlePress = () => {
    if (isParentNode) {
      setIsOpen(!isOpen)
    } else {
      logger.debug("LeftSideMenuItem leaf pressed", { name: props.name })
      props.onLastNodePress?.()
    }
  }

  const paddingLeft = (() => {
    const depthValue = props.depth ?? 0
    if (depthValue === 0) return "$0"
    return `$${depthValue * 3}` as "$0" | "$3" | "$6" | "$9"
  })()

  return (
    <>
      <Pressable
        onPress={handlePress}
        onLongPress={
          mode !== "category" && props.onLastNodeLongPress ? props.onLastNodeLongPress : undefined
        }
      >
        <HStack
          alignItems={"center"}
          marginHorizontal={"$0.5"}
          marginTop={"$0.5"}
          paddingLeft={paddingLeft}
        >
          {props.busy ? (
            <Box width={24} height={24} alignItems="center" justifyContent="center">
              <Spinner size="small" color={palette.accent} />
            </Box>
          ) : (
            <MaterialCommunityIcon name={icon} iconSize={"sm"} />
          )}
          {props.onCalibreOperatorToggle && (
            <Pressable
              onPress={props.onCalibreOperatorToggle}
              style={{
                marginRight: 4,
                paddingHorizontal: 4,
                paddingVertical: 2,
                backgroundColor: palette.surfaceStrong,
                borderRadius: 4,
              }}
            >
              <Text fontSize={"$xs"} fontWeight="$bold" color={palette.textSecondary}>
                {props.calibreOperator ?? "="}
              </Text>
            </Pressable>
          )}
          <Pressable pointerEvents="none">
            <Text fontSize={"$md"}>{props.name}</Text>
          </Pressable>
          {props.selected && props.onOperatorToggle && (
            <Pressable
              onPress={props.onOperatorToggle}
              style={{
                marginLeft: 4,
                paddingHorizontal: 4,
                paddingVertical: 2,
                backgroundColor: palette.surfaceStrong,
                borderRadius: 4,
              }}
            >
              <Text fontSize={"$xs"} fontWeight="$bold" color={palette.accent}>
                {props.operator ?? "AND"}
              </Text>
            </Pressable>
          )}
          <Box flex={1} />
          <Text fontSize={"$md"}>{props.count}</Text>
        </HStack>
      </Pressable>
      {isOpen && props.children}
    </>
  )
}
