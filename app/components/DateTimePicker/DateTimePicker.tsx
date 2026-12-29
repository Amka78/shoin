import { HStack, IconButton, Text } from "@/components"
import { formatDate } from "@/utils/formatDate"
import { logger } from "@/utils/logger"
import Picker from "@react-native-community/datetimepicker"
import { parseISO } from "date-fns"
import { useState } from "react"

export type DateTimePickerProps = {
  value: string
  onChange: (date: string) => void
  dateFormat: string
  /** 入力欄の密度。テーブルのセルなど狭い場所では sm を使う */
  size?: "sm" | "md"
  testID?: string
}
export function DateTimePicker(props: DateTimePickerProps) {
  const [show, setShow] = useState(false)
  const size = props.size ?? "md"
  logger.debug("DateTimePicker props", { value: props.value, dateFormat: props.dateFormat })
  return (
    <>
      <HStack width="$full" alignItems="center">
        <Text
          flex={1}
          isTruncated={true}
          fontSize={size === "sm" ? "$sm" : undefined}
          testID={props.testID}
        >
          {props.value ? formatDate(parseISO(props.value), props.dateFormat) : undefined}
        </Text>
        <IconButton
          name={"calendar"}
          iconSize={size === "sm" ? "sm" : "md"}
          onPress={() => {
            setShow(true)
          }}
        />
      </HStack>
      {show && (
        <Picker
          testID="dateTimePicker"
          value={props.value ? new Date(props.value) : new Date()}
          mode={"date"}
          is24Hour={true}
          onChange={(_, selectedDate) => {
            if (props.onChange && selectedDate) {
              props.onChange(selectedDate.toISOString())
            }
          }}
        />
      )}
    </>
  )
}
