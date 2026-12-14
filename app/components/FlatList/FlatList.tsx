import { Box, LabeledSpinner } from "@/components"
import { usePalette } from "@/theme"
import { Spinner } from "@gluestack-ui/themed"
import { type FlashListProps, type FlashListRef, FlashList as Origin } from "@shopify/flash-list"
import React, { useState } from "react"

export type FlatListProps<T> = FlashListProps<T> & {
  preparing?: boolean
}

type FlatListRef = React.ElementRef<typeof Origin>
type FlatListComponent = <T>(
  props: FlatListProps<T> & { ref?: React.Ref<FlatListRef> },
) => React.JSX.Element

/**
 * 検索中のオーバーレイ。既存リストをアンマウントすると FlashList の再マウントと
 * 全セルの再生成が走り、結果表示までの体感も悪化するため、リストは残したまま
 * 半透明の被膜とスピナーを重ねる。被膜がタッチも遮断する。
 */
export function PreparingOverlay() {
  const palette = usePalette()
  return (
    <Box
      position="absolute"
      top={0}
      left={0}
      right={0}
      bottom={0}
      backgroundColor={palette.surfaceOverlay}
      alignItems="center"
      justifyContent="center"
    >
      <LabeledSpinner labelDirection="vertical" labelTx={"libraryScreen.dataSearching"} />
    </Box>
  )
}

export const FlatList = React.forwardRef(function FlatListInner<T>(
  { preparing, ...restProps }: FlatListProps<T>,
  ref: React.ForwardedRef<FlatListRef>,
) {
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const list = (
    <Origin
      {...restProps}
      ref={ref as React.Ref<FlashListRef<T>>}
      scrollEnabled={preparing ? false : restProps.scrollEnabled}
      onMomentumScrollBegin={() => {
        setLoading(true)
      }}
      onEndReached={() => {
        setLoading(false)
        if (preparing) return
        restProps.onEndReached?.()
      }}
      onRefresh={() => {
        if (restProps.onRefresh) {
          setRefreshing(true)
          restProps.onRefresh()
        }
        setRefreshing(false)
      }}
      refreshing={refreshing}
      ListFooterComponent={loading ? <Spinner /> : null}
    />
  )

  // preparing 未指定の呼び出し元は従来のレイアウトを維持する（flex 容器を挟まない）。
  if (preparing === undefined) {
    return list
  }

  return (
    <Box flex={1}>
      {list}
      {preparing && <PreparingOverlay />}
    </Box>
  )
}) as FlatListComponent
