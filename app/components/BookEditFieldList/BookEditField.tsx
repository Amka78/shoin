import {
  FormDateTimePicker,
  FormFormatField,
  FormIdentifierField,
  FormInputField,
  FormMultipleInputField,
  FormRatingGroup,
  HStack,
  Input,
  Text,
  TooltipIconButton,
  VStack,
} from "@/components"
import { useBookEditAutoActions } from "@/hooks"
import type { Book, FieldMetadata, MetadataSnapshotIn } from "@/models/calibre"
import { Switch, Textarea, TextareaInput } from "@gluestack-ui/themed"
import type { ComponentProps } from "react"
import { useRef } from "react"
import { type Control, type Path, useController } from "react-hook-form"
import { View, findNodeHandle } from "react-native"

export type BookEditFieldProps = {
  book: Book
  fieldMetadata: FieldMetadata
  control: Control<MetadataSnapshotIn, unknown>
  suggestions?: string[]
  onUploadFormat?: (params: { targetFormat?: string }) => Promise<{
    success: boolean
    format?: string
  }>
  /** Override the default form field path (used for custom columns: "customColumns.#field") */
  formPath?: Path<MetadataSnapshotIn>
  /** フォーカス時にコンテナのnodeHandleを渡すコールバック */
  onTextInputFocus?: (getContainerHandle: () => number | null) => void
  /** キーボード「次へ」ナビゲーション用チェーン登録 */
  onRegisterFocusChain?: (id: string, focus: () => void) => () => void
  /** キーボード「次へ」押下時のコールバック */
  onSubmitEditing?: () => void
  containerProps?: ComponentProps<typeof VStack>
}

function BookEditBoolField({
  control,
  name,
}: {
  control: Control<MetadataSnapshotIn, unknown>
  name: Path<MetadataSnapshotIn>
}) {
  const { field } = useController({ control, name })
  return (
    <Switch
      value={field.value === true}
      onToggle={() => field.onChange(field.value === true ? null : true)}
    />
  )
}

function BookEditCommentsField({
  control,
  name,
  onInputFocus,
}: {
  control: Control<MetadataSnapshotIn, unknown>
  name: Path<MetadataSnapshotIn>
  onInputFocus?: () => void
}) {
  const { field } = useController({ control, name })
  return (
    <Textarea width="$full" height={160}>
      <TextareaInput
        value={String(field.value ?? "")}
        onChangeText={field.onChange}
        onFocus={onInputFocus}
        testID={`book-edit-comments-${String(name)}`}
      />
    </Textarea>
  )
}

export function BookEditField(props: BookEditFieldProps) {
  let field: React.ReactNode
  const containerRef = useRef<View | null>(null)
  const { onAuthorSortAuto, onTitleSortAuto, onTitleSeriesAuto } = useBookEditAutoActions(
    props.control,
  )

  const getContainerHandle = () => findNodeHandle(containerRef.current)

  const handleInputFocus = () => {
    props.onTextInputFocus?.(getContainerHandle)
  }

  const label = (props.formPath ?? props.fieldMetadata.label) as Path<MetadataSnapshotIn>

  // Special label-based cases that don't follow standard datatype routing
  if (props.fieldMetadata.label === "identifiers") {
    field = (
      <FormIdentifierField
        control={props.control}
        name={"identifiers" as Path<MetadataSnapshotIn>}
      />
    )
  } else {
    switch (props.fieldMetadata.datatype) {
      case "rating":
        field = <FormRatingGroup control={props.control} name={label} max={10} />
        break
      case "int":
      case "float":
        field = (
          <Input width="$full">
            <FormInputField
              control={props.control}
              name={label}
              inputMode="numeric"
              onInputFocus={handleInputFocus}
              onRegisterFocusChain={props.onRegisterFocusChain}
              onSubmitEditing={props.onSubmitEditing}
              returnKeyType={props.onSubmitEditing ? "next" : "default"}
            />
          </Input>
        )
        break
      case "datetime":
        field = (
          // 数値/テキストと同じ Input 枠で統一する（raw input / ネイティブ Picker の表示が裸だと他フィールドと揃わない）
          <Input width="$full">
            <FormDateTimePicker
              control={props.control}
              name={label}
              dateFormat={props.fieldMetadata.display!.dateFormat}
            />
          </Input>
        )
        break
      case "text":
        if (props.fieldMetadata.label === "formats") {
          field = (
            <FormFormatField
              control={props.control}
              name={label}
              onUploadFormat={props.onUploadFormat}
              testID={`book-edit-${String(label)}`}
            />
          )
        } else if (props.fieldMetadata.isMultiple) {
          field = (
            <FormMultipleInputField
              control={props.control}
              name={label}
              textToValue={props.fieldMetadata.isMultiple.uiToList ?? ""}
              valueToText={props.fieldMetadata.isMultiple.listToUi ?? ""}
              suggestions={props.suggestions}
              onInputFocus={handleInputFocus}
              width={"$full"}
            />
          )
        } else {
          field = (
            <Input height={"$8"} width={"$full"}>
              <FormInputField
                control={props.control}
                name={label}
                suggestions={props.suggestions}
                onInputFocus={handleInputFocus}
                onRegisterFocusChain={props.onRegisterFocusChain}
                onSubmitEditing={props.onSubmitEditing}
                returnKeyType={props.onSubmitEditing ? "next" : "default"}
                width={"$full"}
              />
            </Input>
          )
        }
        break
      case "bool":
        field = <BookEditBoolField control={props.control} name={label} />
        break
      case "comments":
        field = (
          <BookEditCommentsField
            control={props.control}
            name={label}
            onInputFocus={handleInputFocus}
          />
        )
        break
      default:
        break
    }
  }
  return (
    <View ref={containerRef}>
      <VStack alignItems="flex-start" space={"sm"} marginBottom={"$2.5"} {...props.containerProps}>
        {props.fieldMetadata.label === "authors" ? (
          <HStack alignItems="center" space={"xs"}>
            <Text isTruncated={true} fontWeight="$bold">
              {props.fieldMetadata.name}
            </Text>
            <TooltipIconButton
              name="sort-alphabetical-ascending"
              iconSize="sm"
              tooltipTx="bookEditScreen.authorSortAutoTooltip"
              onPress={onAuthorSortAuto}
            />
          </HStack>
        ) : props.fieldMetadata.label === "title" ? (
          <HStack alignItems="center" space={"xs"}>
            <Text isTruncated={true} fontWeight="$bold">
              {props.fieldMetadata.name}
            </Text>
            <TooltipIconButton
              name="sort-alphabetical-ascending"
              iconSize="sm"
              tooltipTx="bookEditScreen.titleSortAutoTooltip"
              onPress={onTitleSortAuto}
            />
            <TooltipIconButton
              name="format-list-numbered"
              iconSize="sm"
              tooltipTx="bookEditScreen.titleSeriesAutoTooltip"
              onPress={onTitleSeriesAuto}
            />
          </HStack>
        ) : (
          <Text isTruncated={true} fontWeight="$bold">
            {props.fieldMetadata.name}
          </Text>
        )}
        {field}
      </VStack>
    </View>
  )
}
