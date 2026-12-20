import { HStack, MaterialCommunityIcon, Text } from "@/components"
import type { MessageKey } from "@/i18n"
import { usePalette } from "@/theme"
import { type ComponentProps, useTransition, useState } from "react"
import { ActivityIndicator, Pressable } from "react-native"

export type IconButtonProps = ComponentProps<typeof Pressable> & {
  iconSize?: "md" | "md-" | "sm" | "sm-"
  variant?: "common" | "staggerRoot" | "staggerChild"
  labelTx?: MessageKey
  pressable?: boolean
  rotate?: "90" | "180" | "270"
  loading?: boolean
} & Pick<ComponentProps<typeof MaterialCommunityIcon>, "name">

export const IconButton = ({
  iconSize = "md",
  variant = "common",
  pressable = true,
  loading = false,
  ...restProps
}: IconButtonProps) => {
  const palette = usePalette()
  const [isPending, startTransition] = useTransition()
  const [hovered, setHovered] = useState(false)
  const [pressed, setPressed] = useState(false)
  const props = restProps
  const icon = (
    <MaterialCommunityIcon
      name={props.name}
      iconSize={iconSize}
      variant={variant}
      rotate={props.rotate}
      color={pressed ? palette.accentInk : undefined}
      bgColor={pressed ? palette.accent : hovered ? palette.accentSoft : undefined}
      borderColor={pressed ? palette.accent : undefined}
    />
  )

  const content = props.labelTx ? (
    <HStack>
      {icon}
      <Text tx={props.labelTx} fontSize={"$md"} />
    </HStack>
  ) : (
    icon
  )
  return pressable ? (
    <Pressable
      {...props}
      onHoverIn={(event) => {
        props.onHoverIn?.(event)
        setHovered(true)
      }}
      onHoverOut={(event) => {
        props.onHoverOut?.(event)
        setHovered(false)
      }}
      onPressIn={(event) => {
        props.onPressIn?.(event)
        setPressed(true)
      }}
      onPressOut={(event) => {
        props.onPressOut?.(event)
        setPressed(false)
      }}
      onPress={(event) => {
        const onPress = props.onPress
        if (onPress) {
          if (loading) {
            startTransition(async () => {
              await onPress(event)
            })
          } else {
            onPress(event)
          }
        }
      }}
      disabled={isPending}
    >
      {isPending ? <ActivityIndicator color={palette.textSecondary} size={35} /> : content}
    </Pressable>
  ) : (
    content
  )
}
