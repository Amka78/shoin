import { Box, ScrollView } from "@/components"
import type { Book, FieldMetadataMap } from "@/models/calibre"
import type { ComponentProps } from "react"
import { BookDetailField } from "./BookDetailField"

export type BookDetailFieldListProps = {
  fieldNameList: string[]
  fieldMetadataList: FieldMetadataMap
  book: Book
  onFieldPress: (fieldValue: string) => void
  /** 高さの決まった親の中で、残りの高さを埋めてスクロールさせる */
  fillHeight?: boolean
  /** 行の寄せ。デスクトップの詳細ではボタン列と同じ左端に揃えるため "start" を渡す。 */
  alignment?: "center" | "start"
} & ComponentProps<typeof Box>

const ExcludeFields = ["title", "sort"]

export function BookDetailFieldList(props: BookDetailFieldListProps) {
  const { alignment, fillHeight, ...boxProps } = props
  const fillProps = fillHeight ? { flex: 1, minHeight: 0 } : {}
  const scrollViewProps = fillHeight ? { flex: 1 } : {}

  return (
    <Box {...boxProps} {...fillProps}>
      <ScrollView {...scrollViewProps}>
        {props.fieldNameList.map((fieldName) => {
          const fieldMetadata = props.fieldMetadataList.get(fieldName)
          const value = (props.book.metaData as unknown as Record<string, unknown>)[fieldName]
          const isNonEmpty =
            value !== null &&
            value !== undefined &&
            (typeof value === "number" ||
              value instanceof Date ||
              (typeof value === "string" && value.length !== 0) ||
              (Array.isArray(value) && value.length !== 0))

          return fieldMetadata?.name && isNonEmpty && !ExcludeFields.includes(fieldName) ? (
            <BookDetailField
              key={fieldName}
              value={value as string | string[] | number | Date}
              fieldMetadata={fieldMetadata}
              onLinkPress={props.onFieldPress}
              alignment={alignment}
            />
          ) : undefined
        })}
      </ScrollView>
    </Box>
  )
}
