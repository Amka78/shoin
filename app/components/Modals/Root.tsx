import { usePalette } from "@/theme"
import { Modal, ModalBackdrop, ModalContent } from "@gluestack-ui/themed"
import type React from "react"
import type { ComponentProps } from "react"

export type RootProps = ComponentProps<typeof ModalContent> & {
  children: React.ReactNode
  onBackdropPress?: () => void
  /** ダイアログの子ウィンドウ表示: 角丸・余白なしでウィンドウ全体をモーダルで埋める。 */
  fillWindow?: boolean
}

export function Root(props: Readonly<RootProps>) {
  const { children, onBackdropPress, fillWindow, ...contentProps } = props
  const palette = usePalette()

  return (
    <Modal isOpen={true} size={fillWindow ? "full" : "md"}>
      {onBackdropPress ? (
        <ModalBackdrop bg="transparent" onPress={onBackdropPress} testID="modal-backdrop" />
      ) : null}
      <ModalContent
        backgroundColor={palette.surface}
        {...(fillWindow
          ? {
              width: "100%",
              height: "100%",
              maxWidth: "100%",
              maxHeight: "100%",
              borderRadius: 0,
            }
          : {})}
        {...contentProps}
      >
        {children}
      </ModalContent>
    </Modal>
  )
}
