import { Box, HStack, LinkButton, type LinkInfo, Rating, Text } from "@/components"
import type { FieldMetadata } from "@/models/calibre"
import { formatDate } from "@/utils/formatDate"
import { parseISO } from "date-fns"

export type BookDetailFieldProps = {
  value: string | string[] | number | Date
  fieldMetadata: FieldMetadata
  onLinkPress?: (link: string) => void
  /** 行の寄せ。デスクトップの詳細ではボタン列と同じ左端に揃えるため "start" を渡す。 */
  alignment?: "center" | "start"
}

const onLinkPress = (
  linkName: string,
  metadata: FieldMetadata,
  postProcess: (query: string) => void,
) => {
  const link = `${metadata.searchTerms[0]}:=${linkName}`

  postProcess(link)
}
export function BookDetailField(props: BookDetailFieldProps) {
  let field: React.ReactNode
  switch (props.fieldMetadata.datatype) {
    case "rating":
      {
        if (typeof props.value === "number") {
          field = <Rating rating={props.value} />
        }
      }
      break
    case "float": {
      if (typeof props.value === "number") {
        const num = props.value / 1000000
        field = <Text>{`${num.toFixed(1)}MB`}</Text>
      }
      break
    }
    case "datetime": {
      if (typeof props.value === "string") {
        field = (
          <LinkButton
            onPress={(linkName) => {
              onLinkPress(linkName, props.fieldMetadata, props.onLinkPress!)
            }}
          >
            {{
              value: props.value.split("T")[0] ?? undefined,
              label: formatDate(parseISO(props.value), props.fieldMetadata.display!.dateFormat),
            }}
          </LinkButton>
        )
      }
      break
    }
    default:
      if (typeof props.value === "string" || Array.isArray(props.value)) {
        let linkInfo: LinkInfo | LinkInfo[]

        if (Array.isArray(props.value)) {
          linkInfo = []

          props.value.map((val) => {
            const info: LinkInfo = { value: val }
            const linkInfoArray = linkInfo as LinkInfo[]
            linkInfoArray.push(info)
          })
        } else {
          linkInfo = { value: props.value }
        }
        field = (
          <LinkButton
            onPress={(linkName) => {
              onLinkPress(linkName, props.fieldMetadata, props.onLinkPress!)
            }}
            conjunction={props.fieldMetadata.isMultiple?.listToUi ?? undefined}
          >
            {linkInfo}
          </LinkButton>
        )
      }
      break
  }
  return (
    <HStack
      key={props.fieldMetadata.label}
      alignItems="center"
      space="md"
      justifyContent={props.alignment === "start" ? "flex-start" : "center"}
    >
      <Text width={"$24"} isTruncated={true} fontWeight="bold">
        {props.fieldMetadata.name}
      </Text>
      <Box width={"$32"} alignItems="flex-start" justifyContent="center">
        {field}
      </Box>
    </HStack>
  )
}
