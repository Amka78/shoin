import { HStack, IconButton, Input, Pressable, Text, VStack } from "@/components"
import { usePalette } from "@/theme"
import { useState } from "react"
import { Controller, type ControllerProps, type FieldValues } from "react-hook-form"
import { ActivityIndicator } from "react-native"

type UploadResult = {
  success: boolean
  format?: string
}

export type FormFormatFieldProps<T extends FieldValues> = Omit<ControllerProps<T>, "render"> & {
  testID?: string
  onUploadFormat?: (params: { targetFormat?: string }) => Promise<UploadResult>
}

const normalizeFormat = (value: string | undefined | null) => {
  if (!value) {
    return ""
  }

  return value.replace(/^\./u, "").trim().toUpperCase()
}

export function FormFormatField<T extends FieldValues>(props: FormFormatFieldProps<T>) {
  const { control, name, rules, shouldUnregister, defaultValue, disabled, testID, onUploadFormat } =
    props
  const palette = usePalette()
  const [uploading, setUploading] = useState(false)

  // ファイル選択〜データ URL 変換（=ユーザー視点のアップロード開始）から
  // 変換完了までをローディング状態にする。重複実行も防ぐ。
  const runUpload = async (params: { targetFormat?: string }) => {
    if (!onUploadFormat || uploading) {
      return undefined
    }
    setUploading(true)
    try {
      return await onUploadFormat(params)
    } finally {
      setUploading(false)
    }
  }

  return (
    <Controller
      control={control}
      name={name}
      rules={rules}
      shouldUnregister={shouldUnregister}
      defaultValue={defaultValue}
      disabled={disabled}
      render={(renderProps) => {
        const formats = Array.isArray(renderProps.field.value)
          ? renderProps.field.value
              .map((value: unknown) => normalizeFormat(typeof value === "string" ? value : ""))
              .filter(Boolean)
          : []

        const baseTestId = testID ?? `form-format-input-${String(name)}`

        const updateFormats = (nextFormats: string[]) => {
          const uniqueFormats: string[] = []

          nextFormats.forEach((value) => {
            const normalized = normalizeFormat(value)
            if (!normalized || uniqueFormats.includes(normalized)) {
              return
            }
            uniqueFormats.push(normalized)
          })

          renderProps.field.onChange(uniqueFormats)
        }

        const handleReplace = async (index: number) => {
          const result = await runUpload({ targetFormat: formats[index] })
          if (!result?.success) {
            return
          }

          const replacedFormat = normalizeFormat(result.format) || formats[index]
          const nextFormats = [...formats]
          nextFormats[index] = replacedFormat
          updateFormats(nextFormats)
        }

        const handleAdd = async () => {
          const result = await runUpload({})
          if (!result?.success) {
            return
          }

          const uploadedFormat = normalizeFormat(result.format)
          if (!uploadedFormat) {
            return
          }

          if (formats.includes(uploadedFormat)) {
            return
          }

          updateFormats([...formats, uploadedFormat])
        }

        const handleDelete = (index: number) => {
          if (uploading) {
            return
          }

          const targetFormat = formats[index]
          if (!targetFormat) {
            return
          }

          const nextFormats = [...formats]
          nextFormats.splice(index, 1)
          updateFormats(nextFormats)
        }

        return (
          <VStack width="$full">
            {formats.map((format: string, index: number) => (
              <HStack
                key={`${String(name)}-format-row-${format}`}
                alignItems="center"
                marginBottom={index === formats.length - 1 ? undefined : "$4"}
              >
                <Pressable
                  onPress={() => {
                    void handleReplace(index)
                  }}
                  testID={`${baseTestId}-format-${index}`}
                  disabled={uploading}
                >
                  <Input flex={1} width="$full" pointerEvents="none">
                    <Text>{format}</Text>
                  </Input>
                </Pressable>
                {uploading ? (
                  <ActivityIndicator
                    size="small"
                    color={palette.textSecondary}
                    testID={`${baseTestId}-uploading-${index}`}
                  />
                ) : (
                  <IconButton
                    name="plus"
                    iconSize="sm"
                    testID={`${baseTestId}-plus-${index}`}
                    onPress={() => {
                      void handleAdd()
                    }}
                  />
                )}
                {formats.length > 1 && !uploading ? (
                  <IconButton
                    name="minus"
                    iconSize="sm"
                    testID={`${baseTestId}-minus-${index}`}
                    onPress={() => {
                      handleDelete(index)
                    }}
                  />
                ) : null}
              </HStack>
            ))}
          </VStack>
        )
      }}
    />
  )
}
