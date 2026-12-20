import { ModalCloseButton } from "@gluestack-ui/themed"
import type { ComponentProps } from "react"
import { usePalette } from "@/theme"
import { MaterialCommunityIcon } from "../MaterialCommunityIcon/MaterialCommunityIcon"

export type CloseButtonProps = ComponentProps<typeof ModalCloseButton>

export function CloseButton(props: CloseButtonProps) {
  const palette = usePalette()
  return (
    <ModalCloseButton
      {...props}
      sx={{
        ":hover": { backgroundColor: palette.accentSoft },
        ":active": { backgroundColor: `${palette.accent}2e` },
      }}
    >
      <MaterialCommunityIcon name={"close"} />
    </ModalCloseButton>
  )
}
