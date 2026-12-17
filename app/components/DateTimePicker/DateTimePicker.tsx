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
}
export function DateTimePicker(props: DateTimePickerProps) {
  const [show, setShow] = useState(false)
  logger.debug("DateTimePicker props", { value: props.value, dateFormat: props.dateFormat })
  return (
    <>
      <HStack width="$full" alignItems="center">
        <Text flex={1} isTruncated={true}>
          {props.value ? formatDate(parseISO(props.value), props.dateFormat) : undefined}
        </Text>
        <IconButton
          name={"calendar"}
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
