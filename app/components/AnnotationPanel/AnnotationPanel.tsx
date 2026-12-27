import { Text } from "@/components"
import type { Annotation } from "@/models/calibre"
import { usePalette } from "@/theme"
import React, { useCallback, useMemo } from "react"
import { FlatList, Pressable, StyleSheet, View } from "react-native"

type Props = {
  annotations: Annotation[]
  onAnnotationPress: (annotation: Annotation) => void
  onDeleteAnnotation: (uuid: string) => void
  onExport?: () => void
  supportsHighlight?: boolean
  /** ドロップダウン表示時など、リスト部分の最大高さ（超えたら内部スクロール）。未指定なら縦いっぱい。 */
  maxHeight?: number
}

const COLOR_MAP: Record<string, string> = {
  yellow: "#FFDC00",
  green: "#64DC64",
  blue: "#64B4FF",
  pink: "#FF96B4",
  purple: "#C882FF",
}

export function AnnotationPanel({
  annotations,
  onAnnotationPress,
  onDeleteAnnotation,
  onExport,
  supportsHighlight,
  maxHeight,
}: Props) {
  const palette = usePalette()

  const header = (
    <View style={[styles.header, { borderBottomColor: palette.borderSubtle }]}>
      <Text
        tx={supportsHighlight === false ? "annotationPanel.bookmarkTitle" : "annotationPanel.title"}
        style={[styles.headerTitle, { color: palette.textPrimary }]}
      />
      {onExport != null && (
        <Pressable onPress={onExport} style={styles.exportBtn} accessibilityRole="button">
          <Text
            tx="annotationPanel.export"
            style={[styles.exportBtnText, { color: palette.textSecondary }]}
          />
        </Pressable>
      )}
    </View>
  )

  if (annotations.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        {header}
        <View style={styles.empty}>
          <Text tx="annotationPanel.empty" />
        </View>
      </View>
    )
  }

  const sortedAnnotations = useMemo(
    () => annotations.slice().sort((a, b) => a.spineIndex - b.spineIndex),
    [annotations],
  )

  const renderItem = useCallback(
    ({ item }: { item: Annotation }) => (
      <Pressable
        style={[styles.item, { borderBottomColor: palette.borderSubtle }]}
        onPress={() => onAnnotationPress(item)}
      >
        <View style={styles.itemHeader}>
          {item.type === "highlight" && (
            <View
              style={[
                styles.colorDot,
                {
                  backgroundColor: COLOR_MAP[item.styleWhich ?? "yellow"] ?? COLOR_MAP.yellow,
                },
              ]}
            />
          )}
          {item.type === "bookmark" && <Text style={styles.bookmarkIcon}>🔖</Text>}
          <Text style={[styles.pageLabel, { color: palette.textSecondary }]}>
            P.{item.spineIndex + 1}
          </Text>
          <Pressable onPress={() => onDeleteAnnotation(item.uuid)} style={styles.deleteBtn}>
            <Text style={[styles.deleteBtnText, { color: palette.textSecondary }]}>✕</Text>
          </Pressable>
        </View>
        {item.highlightedText ? (
          <Text style={[styles.highlightText, { color: palette.textPrimary }]} numberOfLines={2}>
            "{item.highlightedText}"
          </Text>
        ) : null}
        {item.title ? (
          <Text style={[styles.noteText, { color: palette.textSecondary }]} numberOfLines={1}>
            {item.title}
          </Text>
        ) : null}
        {item.notes ? (
          <Text style={[styles.noteText, { color: palette.textSecondary }]} numberOfLines={2}>
            {item.notes}
          </Text>
        ) : null}
      </Pressable>
    ),
    [onAnnotationPress, onDeleteAnnotation, palette],
  )

  const keyExtractor = useCallback((item: Annotation) => item.uuid, [])

  return (
    <View style={styles.container}>
      {header}
      <FlatList
        data={sortedAnnotations}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        style={[styles.list, maxHeight != null ? { maxHeight } : undefined]}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  emptyContainer: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  headerTitle: { fontSize: 15, fontWeight: "600" },
  exportBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  exportBtnText: { fontSize: 13 },
  list: { flex: 1 },
  empty: { padding: 16, alignItems: "center" },
  item: { padding: 12, borderBottomWidth: 1 },
  itemHeader: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
  colorDot: { width: 12, height: 12, borderRadius: 6, marginRight: 6 },
  bookmarkIcon: { fontSize: 14, marginRight: 6 },
  pageLabel: { flex: 1, fontSize: 12 },
  deleteBtn: { padding: 4 },
  deleteBtnText: { fontSize: 12 },
  highlightText: { fontStyle: "italic", fontSize: 13 },
  noteText: { fontSize: 13, marginTop: 2 },
})
