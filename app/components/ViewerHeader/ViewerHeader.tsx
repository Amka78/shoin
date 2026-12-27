import { HStack, IconButton, Text, TooltipIconButton } from "@/components"
import { usePalette } from "@/theme"
import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import { ViewerMenu, type ViewerMenuProps } from "../ViewerMenu/ViewerMenu"

export type SeriesNavigationInfo = {
  seriesName: string
  currentIndex: number
  totalCount: number
  hasPrevious: boolean
  hasNext: boolean
}

export type ViewerHeaderProps = ViewerMenuProps & {
  visible: boolean
  onLeftArrowPress?: () => void
  title: string
  autoPageTurning: boolean
  onToggleAutoPageTurning?: () => void
  /** デスクトップ(web)用: ブックマークボタンの真下に表示するブックマーク一覧（AnnotationPanel を差し込む）。 */
  bookmarksPanel?: ReactNode
}

export function ViewerHeader(props: ViewerHeaderProps) {
  const palette = usePalette()

  return props.visible ? (
    <>
      <HStack
        height={50}
        backgroundColor={palette.surfaceOverlay}
        position={"absolute"}
        top={0}
        left={0}
        right={0}
        zIndex={1}
        style={{ borderBottomWidth: 1, borderBottomColor: palette.borderSubtle }}
      >
        <HStack flex={1} justifyContent={"flex-start"} marginLeft={"$4"}>
          <IconButton name="arrow-left" onPress={props.onLeftArrowPress} iconSize="md-" />
          <Text
            testID="viewer-header-title"
            marginLeft={"$3"}
            flex={1}
            fontSize={"$lg"}
            isTruncated={true}
            color={palette.textPrimary}
          >
            {props.title}
          </Text>
        </HStack>
        <HStack justifyContent={"flex-end"} marginRight={"$4"}>
          {props.onShowToc ? (
            <TooltipIconButton
              name="table-of-contents"
              iconSize="md-"
              testID="viewer-toc-button"
              tooltipTx="toc.title"
              onPress={props.onShowToc}
            />
          ) : null}
          {props.onAddBookmark ? (
            <View style={styles.bookmarkContainer}>
              <TooltipIconButton
                name="bookmark-plus-outline"
                iconSize="md-"
                testID="viewer-bookmark-button"
                tooltipTx="viewerMenu.addBookmark"
                onPress={props.onAddBookmark}
              />
              {props.bookmarksPanel ? (
                <View
                  style={[
                    styles.bookmarksDropdown,
                    { backgroundColor: palette.surface, borderColor: palette.borderSubtle },
                  ]}
                >
                  {props.bookmarksPanel}
                </View>
              ) : null}
            </View>
          ) : null}
          <ViewerMenu
            pageDirection={props.pageDirection}
            readingStyle={props.readingStyle}
            onSelectReadingStyle={props.onSelectReadingStyle}
            onSelectPageDirection={props.onSelectPageDirection}
            onSelectCurrentPageAsCover={props.onSelectCurrentPageAsCover}
            onSelectLeftPageAsCover={props.onSelectLeftPageAsCover}
            onSelectRightPageAsCover={props.onSelectRightPageAsCover}
            autoPageTurning={props.autoPageTurning}
            onToggleAutoPageTurning={props.onToggleAutoPageTurning}
            onToggleAnnotationPanel={props.onToggleAnnotationPanel}
            supportsHighlight={props.supportsHighlight}
            onShowReadingSettings={props.onShowReadingSettings}
          />
        </HStack>
      </HStack>
    </>
  ) : null
}

const styles = StyleSheet.create({
  // ブックマークボタンの真下にドロップダウンを配置するための基準点
  bookmarkContainer: {
    position: "relative",
  },
  // 🔖 ボタンの直下にブックマーク一覧を表示するドロップダウン
  bookmarksDropdown: {
    position: "absolute",
    top: 42,
    right: -4,
    width: 320,
    borderWidth: 1,
    borderRadius: 8,
    overflow: "hidden",
    zIndex: 10,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
})
