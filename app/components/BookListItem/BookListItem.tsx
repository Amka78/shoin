import {
  BookDetailMenu,
  type BookDetailMenuProps,
  Box,
  Button,
  CoverImage,
  HStack,
  type ImageProps,
  MaterialCommunityIcon,
  type MaterialCommunityIconProps,
  ScrollView,
  Text,
  VStack,
} from "@/components"
import type { Book } from "@/models/calibre/BookModel"
import { usePalette } from "@/theme"
import { typography } from "@/theme/typography"
import { observer } from "mobx-react-lite"
import { memo } from "react"
import { Pressable, StyleSheet } from "react-native"

type BookListItemProps = {
  book: Book
  source: ImageProps["source"]
  readStatus?: ReadStatusValue | null
  readingProgress?: number
  isCached?: boolean
  isSelected?: boolean
  onPress?: () => void
  onLongPress?: () => void
  onSelectToggle?: () => void
  onAuthorPress?: (author: string) => void
  detailMenuProps?: BookDetailMenuProps
  showSelectionActions?: boolean
}

type ReadStatusValue = "reading" | "finished"

const STATUS_ICON: Record<
  ReadStatusValue,
  { name: NonNullable<MaterialCommunityIconProps["name"]>; color: string }
> = {
  reading: { name: "book-open-outline", color: "#F97316" },
  finished: { name: "check-circle-outline", color: "#22C55E" },
}

// React.memo: prevents re-rendering when the list's renderItem callback
// recreates closure props but the actual values are unchanged.
// observer: 行を memo 化しても、メタデータ編集（タイトル・著者など）は
// 親の再レンダーを待たずに行自身が購読して反映する。
const BookListItemBase = observer(function BookListItem({
  book,
  source,
  readStatus,
  readingProgress,
  isCached,
  isSelected,
  onPress,
  onLongPress,
  onSelectToggle,
  onAuthorPress,
  detailMenuProps,
  showSelectionActions = false,
}: BookListItemProps) {
  const palette = usePalette()
  const meta = book.metaData
  const title = meta?.title ?? ""
  const authorList: string[] = meta?.authors ? Array.from(meta.authors) : []
  const authors = authorList.join(", ")
  const formats: string[] = meta?.formats ? [...meta.formats] : []
  const progressPct =
    typeof readingProgress === "number" && readingProgress > 0
      ? `${Math.round(readingProgress * 100)}%`
      : null
  const statusIconConfig =
    readStatus && readStatus in STATUS_ICON ? STATUS_ICON[readStatus as ReadStatusValue] : null

  return (
    <VStack
      paddingHorizontal="$2"
      paddingVertical="$2"
      style={[
        styles.row,
        { borderBottomColor: palette.borderSubtle },
        isSelected && { backgroundColor: palette.accentSoft },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        onPress={onPress ?? onSelectToggle}
        onLongPress={onLongPress}
        style={styles.rowContent}
      >
        <HStack alignItems="center" space="md">
          {/* Cover image */}
          <Box style={styles.coverContainer}>
            {source ? (
              <CoverImage source={source} style={styles.cover} contentFit="fill" />
            ) : (
              <Box style={[styles.cover, { backgroundColor: palette.surfaceMuted }]} />
            )}
          </Box>

          {/* Book info */}
          <VStack flex={1} space="xs">
            <Text
              style={[
                styles.title,
                { color: palette.textPrimary, fontFamily: typography.primary.semiBold },
              ]}
              numberOfLines={2}
            >
              {title}
            </Text>
            {authorList.length > 0 && onAuthorPress ? (
              <HStack flexWrap="wrap" flex={1} alignItems="center">
                {authorList.map((author, index) => (
                  <HStack key={author} alignItems="center">
                    <Button
                      variant="link"
                      height="$5"
                      onPress={(event) => {
                        event?.stopPropagation?.()
                        event?.preventDefault?.()
                        onAuthorPress(author)
                      }}
                    >
                      {author}
                    </Button>
                    {index < authorList.length - 1 && (
                      <Text style={{ color: palette.textSecondary }}>, </Text>
                    )}
                  </HStack>
                ))}
              </HStack>
            ) : authors ? (
              <Text style={[styles.authors, { color: palette.textSecondary }]} numberOfLines={1}>
                {authors}
              </Text>
            ) : null}
            {formats.length > 0 ? (
              <HStack space="xs" flexWrap="wrap">
                {formats.map((fmt) => (
                  <Box
                    key={fmt}
                    style={[
                      styles.formatBadge,
                      { backgroundColor: palette.surfaceStrong, borderColor: palette.borderStrong },
                    ]}
                  >
                    <Text style={[styles.formatBadgeText, { color: palette.textSecondary }]}>
                      {fmt.toUpperCase()}
                    </Text>
                  </Box>
                ))}
              </HStack>
            ) : null}
          </VStack>

          {/* Right: status + progress */}
          <VStack alignItems="center" space="xs">
            {isCached ? (
              <MaterialCommunityIcon
                name="cloud-check"
                iconSize="sm-"
                color={palette.textSecondary}
              />
            ) : null}
            {statusIconConfig ? (
              <MaterialCommunityIcon
                name={statusIconConfig.name}
                iconSize="sm"
                color={statusIconConfig.color}
              />
            ) : null}
            {progressPct ? (
              <Text style={[styles.progress, { color: palette.textSecondary }]}>{progressPct}</Text>
            ) : null}
          </VStack>
        </HStack>
      </Pressable>
      {showSelectionActions && detailMenuProps ? (
        <Box style={[styles.selectionActions, { borderTopColor: palette.borderSubtle }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <BookDetailMenu
              {...detailMenuProps}
              iconOpacity={0.9}
              containerProps={{
                alignItems: "center",
                justifyContent: "center",
              }}
            />
          </ScrollView>
        </Box>
      ) : null}
      {isSelected ? (
        <Box
          pointerEvents="none"
          style={[styles.selectedOutline, { borderColor: palette.accent }]}
          testID="book-list-item-selected-outline"
        />
      ) : null}
    </VStack>
  )
})

export const BookListItem = memo(BookListItemBase)

const styles = StyleSheet.create({
  row: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    position: "relative",
  },
  rowContent: {
    flex: 1,
  },
  coverContainer: {
    width: 48,
    height: 64,
  },
  cover: {
    width: 48,
    height: 64,
    borderRadius: 2,
  },
  title: {
    fontSize: 14,
  },
  authors: {
    fontSize: 12,
  },
  authorLink: {
    fontSize: 12,
    textDecorationLine: "underline",
  },
  progress: {
    fontSize: 11,
  },
  formatBadge: {
    borderRadius: 4,
    borderWidth: 1,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  formatBadgeText: {
    fontSize: 9,
    fontWeight: "600",
  },
  selectionActions: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
    paddingTop: 8,
  },
  selectedOutline: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 5,
    borderWidth: 2,
    pointerEvents: "none",
  },
})
