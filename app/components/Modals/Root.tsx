import { usePalette } from "@/theme"
import { Box, Modal, ModalBackdrop, ModalContent } from "@gluestack-ui/themed"
import type React from "react"
import type { ComponentProps } from "react"

export type RootProps = ComponentProps<typeof ModalContent> & {
  children: React.ReactNode
  onBackdropPress?: () => void
  /** ダイアログの子ウィンドウ表示: 角丸・余白なしでウィンドウ全体をモーダルで埋める。 */
  fillWindow?: boolean
  /**
   * ウィンドウ自体がモーダルである子ウィンドウ向けの埋め込み表示。
   *
   * gluestack の Modal（web では zIndex 9999 の Overlay）を使わず、内容を通常フローに置く。
   * これにより、同じウィンドウ内の modalfy サブモーダル（変換・編集・確認など）を
   * 隠さずに上へ重ねられる。
   */
  embedded?: boolean
}

export function Root(props: Readonly<RootProps>) {
  const { children, onBackdropPress, fillWindow, embedded, ...contentProps } = props
  const palette = usePalette()

  if (embedded) {
    return (
      <Box flex={1} backgroundColor={palette.surface} testID="modal-root-embedded">
        {children}
      </Box>
    )
  }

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
